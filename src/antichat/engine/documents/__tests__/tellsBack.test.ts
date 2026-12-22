import {asAsked} from '../edit/asked';
import {aboutTools} from '../tidy';

const tools = [{function: {name: 'edit_file'}}];

it('a promise in place of a change is asked again', () => {
  const said = 'i also speak a little french';
  const test = aboutTools(tools, said)!;
  expect(test('I can add that to your languages section.', true)).toBe(true);
  expect(test('I can add that to your languages section.')).toBe(false);
  expect(test('French is spoken in many countries.', true)).toBe(false);
  for (const other of [
    'can you speak french?',
    'thanks, that is all for now',
    'write me a short email about this',
    'what should I change here',
  ]) {
    expect(aboutTools(tools, other)!('I can do that.', true)).toBe(false);
  }
  expect(aboutTools([{function: {name: 'web_search'}}], said)).toBeUndefined();
});

const HOURS = [
  'A1=Day  B1=Client  C1=Rate',
  'A2=3 March  B2=Lund  C2=55',
  'A3=4 March  B3=Museum  C3=60',
  'A4=5 March  B4=Lund  C4=55',
];
const RULES = [
  '1 [Title] Rules',
  '2 [Heading 1] Boats',
  '3 Every boat is washed after use.',
  '4 [Heading 1] Fees',
  '5 Members pay 120 euros a year.',
];

it('changes every row of that name when all are meant', () => {
  const edit = {action: 'set_cell', row: 'Lund', column: 'Rate', value: 58};
  expect(
    asAsked([edit], 'xlsx', HOURS, 'Lund pays 58 now, change it everywhere'),
  ).toEqual([
    expect.objectContaining({row: 2, value: 58}),
    expect.objectContaining({row: 4, value: 58}),
  ]);
  expect(asAsked([edit], 'xlsx', HOURS, 'Lund paid 58 on 3 march')).toEqual([
    edit,
  ]);
});

it('what is added does not take the place of something else', () => {
  expect(() =>
    asAsked(
      [
        {
          action: 'replace_text',
          find: 'Every boat is washed after use.',
          replace: 'No boat goes out in a storm.',
        },
      ],
      'docx',
      RULES,
      'no boat goes out in a storm, add that',
    ),
  ).toThrow(/would replace/);
});

it('finds the line that is meant when its number is wrong', () => {
  const text = 'Every boat is washed after use. No boat goes out in a storm.';
  expect(
    asAsked(
      [{action: 'set_paragraph', paragraph: 5, text}],
      'docx',
      RULES,
      'new rule under boats: no boat goes out in a storm',
    ),
  ).toEqual([expect.objectContaining({paragraph: 3, text})]);
});

it('a point without its slide is told which slides there are', () => {
  expect(() =>
    asAsked(
      [{action: 'add_bullet', text: 'Water'}],
      'pptx',
      ['slide 1: Trip', 'slide 2: Bring along', '  - Raincoat'],
      'they should also bring water',
    ),
  ).toThrow(/2 "Bring along"/);
});

it('"I have changed it" without a call is asked again', () => {
  const test = aboutTools(tools, 'the shop opens at nine now')!;
  expect(test('The opening time has been updated to 9:00.', true)).toBe(true);
  expect(test('I have not changed the file.', true)).toBe(false);
  expect(
    aboutTools([{function: {name: 'sql_query'}}], 'who is late?')!(
      "SELECT name FROM sheet1 WHERE late = 'yes'",
    ),
  ).toBe(true);
});
