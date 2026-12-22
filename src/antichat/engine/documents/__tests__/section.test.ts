import fs from 'fs';
import path from 'path';

import {editOffice, outlineOffice} from '../edit';
import {onlySection, sectionHint, sectionNamed} from '../edit/section';

const cv = new Uint8Array(
  fs.readFileSync(
    path.join(
      __dirname,
      '../../../../../tools/antichat/documents/test/fixtures/cv.docx',
    ),
  ),
);
const lines = outlineOffice(cv, 'docx');
const texts = (bytes: Uint8Array) =>
  outlineOffice(bytes, 'docx').map(line => line.replace(/^\d+ /, ''));
const run = (said: string, edits: unknown[]) =>
  texts(editOffice(cv, 'docx', onlySection(edits, lines, said)).bytes);

it('finds the one section a request names', () => {
  expect(sectionNamed(lines, 'Make my summary shorter')).toMatchObject({
    title: 'Summary',
    heading: 4,
    from: 5,
    to: 5,
  });
  expect(sectionNamed(lines, 'Remove the projects section')?.heading).toBe(21);
  for (const wider of [
    'Make everything shorter except the summary',
    'Make the summary and the skills shorter',
    'Make my CV shorter',
    'Make my summary shorter and remove my address',
    'Shorten the summary and translate the rest',
    'Add a hobbies section after skills',
    'Translate it but keep the summary in English',
  ]) {
    expect(sectionNamed(lines, wider)).toBeNull();
  }
  expect(sectionHint(lines, 'Make my summary shorter')).toContain(
    '"paragraph":5',
  );
  expect(sectionHint(lines, 'What is in the skills part?')).toBeNull();
});

it('leaves out edits that land outside that section', () => {
  const out = run('Make my summary shorter and more confident', [
    {action: 'rewrite', after: 4, text: 'Confident accounting graduate.'},
    {action: 'rewrite', after: 5, text: 'User wants concise summaries.'},
    {action: 'rewrite', after: 6, text: 'University Name | Bachelor'},
  ]);
  expect(out).toEqual(
    texts(cv).map((line, i) =>
      i === 3 ? 'Confident accounting graduate.' : line,
    ),
  );
});

it('asks again when "shorter" is not shorter, or all of it is elsewhere', () => {
  const same = lines.find(l => l.startsWith('5 '))!.slice(2);
  const said = 'Make my summary shorter';
  expect(() =>
    run(said, [{action: 'set_paragraph', paragraph: 5, text: same}]),
  ).toThrow(/at most \d+ words/);
  expect(() =>
    run(said, [{action: 'set_paragraph', paragraph: 7, text: 'x'}]),
  ).toThrow(/only about "Summary"/);
});

it('rewrites the section the model names by its heading', () => {
  const was = texts(cv);
  const out = run('Rewrite my experience section so it sounds better', [
    {action: 'rewrite', after: 8, heading: 'Experience', text: '- Led audits.'},
    {action: 'rewrite', after: 3, heading: 'Summary', text: 'Other.'},
    {action: 'rewrite', after: 5, heading: 'Education', text: 'Other.'},
  ]);
  const at = was.indexOf('[Heading 3] Experience');
  expect(out).toEqual([
    ...was.slice(0, at + 1),
    '[bullet] Led audits.',
    ...was.slice(was.indexOf('[Heading 3] Skills')),
  ]);
  expect(() =>
    editOffice(cv, 'docx', [
      {action: 'rewrite', heading: 'Hobbies', text: 'Chess'},
    ]),
  ).toThrow(/no heading "Hobbies"/);
});

it('removes a whole section, and only when that is all that was asked', () => {
  const was = texts(cv);
  const wrong = [{action: 'delete_paragraph', after: 21, paragraph: 0}];
  expect(run('Remove the projects section', wrong)).toEqual(
    was.slice(0, was.indexOf('[Heading 3] Projects (Optional)')),
  );
  expect(() =>
    onlySection(wrong, lines, 'Remove the GPA from my education section'),
  ).toThrow(/only about "Education".*"paragraph":7/);
});

it('never puts the new text in the place of the heading', () => {
  const out = run('Make my summary shorter and more confident', [
    {action: 'rewrite', after: 5, find: 'Summary', text: 'Confident graduate.'},
  ]);
  expect(out).toEqual(
    texts(cv).map((line, i) => (i === 3 ? 'Confident graduate.' : line)),
  );
});

it('reads a rewritten section given as a list', () => {
  const out = run('Rewrite my experience section', [
    {action: 'rewrite', heading: 'Experience', items: ['- Led audits.']},
  ]);
  expect(out).toContain('[bullet] Led audits.');
  expect(out).toContain('[Heading 3] Skills');
});

it('never trades a long quoted text for a few words', () => {
  expect(() =>
    run('Translate this into Dutch', [
      {action: 'rewrite', replace: lines.join('\n'), text: 'p. 1'},
    ]),
  ).toThrow(/would be lost/);
});
