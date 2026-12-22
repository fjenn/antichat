/** Edits in the shapes the phone models really write them. */
import fs from 'fs';
import path from 'path';

import {strFromU8, unzipSync} from 'fflate';

import {createFile} from '../create';
import {asAsked} from '../edit/asked';
import {percentOf} from '../intent';
import {slidesOf} from '../create/pptx';
import {editOffice, outlineOffice, emptyColumn, placedLast} from '../edit';
import {
  asksAtEnd,
  asksToCompute,
  languageOf,
  openOrder,
  slidesWanted,
} from '../intent';
import {asksForFile, asksQuestion, ordersFile} from '../intent';
import {formatWanted} from '../service';

const DIR = path.resolve(
  __dirname,
  '../../../../../tools/antichat/documents/test/fixtures/edit-inplace',
);
const read = (name: string) =>
  new Uint8Array(fs.readFileSync(path.join(DIR, name)));
const changed = (name: string, edits: unknown) =>
  editOffice(read(name), name.split('.').pop() as 'xlsx', edits as never)
    .changes;

describe('spreadsheet', () => {
  const region = [expect.stringMatching(/C6: East → West/)];
  it.each([
    {action: 'set_cell', column: 'region', row: '1005', value: 'West'},
    {op: 'set_cell', match: {order_id: 1005}, column: 'region', value: 'West'},
    {
      op: 'set_cell',
      match: {Column: 'order_id', Value: 1005},
      Column: 'region',
      Value: 'West',
    },
    {op: 'set_cell', match: {row: 6}, column: 'C', value: 'West'},
    {action: 'set_cell', row: 'order 1005', column: 'region', value: 'West'},
    {action: 'set_cell', row: 'A6', column: 'region', value: 'West'},
    {action: 'set_cell', row: 6, values: {column: 'region', value: 'West'}},
    {column: 'C6', value: 'West'},
  ])('finds the cell in %j', edit => {
    expect(changed('sales.xlsx', [edit])).toEqual(region);
    expect(changed('sales.xlsx', [{edits: [edit]}])).toEqual(region);
  });

  it('fills a column and a row it has just added', () => {
    expect(
      changed('sales.xlsx', [
        {action: 'add_column', header: 'Tax', row: 'Sales', values: {}},
        {action: 'set_cell', column: 'Tax', row: 'A2', value: '=amount*0.1'},
      ]).join(),
    ).toMatch(/E1.*Tax.*E2.*=D2\*0\.1/);
    expect(
      changed('sales.xlsx', [
        {action: 'add_row', row: {region: 'North'}, values: {order_id: 1013}},
        {action: 'set_cell', column: 'amount', row: '1013', value: '750'},
      ]).join(),
    ).toMatch(/A14.*1013.*C14.*North.*D14.*750/);
  });

  it('reads column names in a formula and totals what can be totalled', () => {
    expect(
      changed('sales.xlsx', {
        action: 'add_column',
        header: 'Tax',
        formula: '=Amount*0.1',
      }).join(),
    ).toMatch(/E13: .*=D13\*0\.1/);
    for (const edit of [
      {action: 'add_total_row', sheet: 'Sales'},
      {action: 'append_row', values: {Amount: 'SUM(amount)'}},
    ]) {
      const text = changed('sales.xlsx', edit).join();
      expect(text).toMatch(/D14: .*=SUM\(D2:D13\)/);
      expect(text).not.toMatch(/B14|C14/);
    }
  });

  it('says so when a row is not there', () => {
    expect(() =>
      changed('sales.xlsx', {
        action: 'set_cell',
        column: 'amount',
        row: 'Telescope',
        value: 1,
      }),
    ).toThrow(/change nothing else/);
  });
});

describe('Word', () => {
  const lines = (edits: unknown) =>
    outlineOffice(
      editOffice(read('memo.docx'), 'docx', edits as never).bytes,
      'docx',
    );

  it('keeps a heading and its bullets together wherever they go', () => {
    for (const [a, b] of [
      [7, 8],
      [7, 7],
      [undefined, undefined],
      [7, undefined],
    ]) {
      const out = lines([
        {action: 'add_heading', after: a, text: 'Next steps'},
        {action: 'add_bullets', after: b, items: ['One', 'Two']},
      ]);
      expect(out.slice(-3).map(l => l.replace(/^\d+ (\[.*?\] )?/, ''))).toEqual(
        ['Next steps', 'One', 'Two'],
      );
    }
    const middle = lines([
      {action: 'add_heading', after: 2, text: 'New'},
      {action: 'add_paragraph', after: 3, text: 'Under it'},
    ]);
    expect(middle[2]).toContain('New');
    expect(middle[3]).toContain('Under it');
  });

  it('never takes one line for the whole document', () => {
    expect(() => lines({action: 'rewrite', text: 'Schedule'})).toThrow(
      /whole new text/,
    );
  });
});

it('knows orders from questions', () => {
  for (const text of [
    'what is this letter about?',
    'Summarize this in two sentences',
    'worum geht es in dem Brief?',
    'Was steht im Vertrag?',
  ]) {
    expect([text, asksQuestion(text)]).toEqual([text, true]);
  }
  for (const text of [
    'can you change the title to Final?',
    'How about you add a heading Parking',
    'delete the last paragraph',
    'kannst du das Datum ändern?',
  ]) {
    expect([text, asksQuestion(text)]).toEqual([text, false]);
  }
  expect(asksForFile('I need a one page report in word about tea')).toBe(true);
  expect(asksForFile('In a word of advice, be kind')).toBe(false);
});

it('lets the format the user named win', () => {
  expect(
    formatWanted('a thank-you note as a Word document', 'note.md'),
  ).toEqual({format: 'docx', force: true});
  expect(formatWanted('make it shorter', 'note.pdf')).toEqual({
    format: 'pdf',
    force: false,
  });
});

it('requires a call only for a plain order', () => {
  for (const text of [
    'Make a PDF of a packing list for a week of camping',
    'Write a letter to my landlord as a Word document',
    'give me a csv with the 5 largest countries',
    'I need a one page report in word about remote work',
    'Hazme un PDF con una receta de tortilla',
    'Schreib mir eine Kündigung als Word-Dokument',
    'اكتب لي رسالة شكر لمعلمي في ملف PDF',
    '帮我写一份PDF报告',
    'create pdf of this',
  ]) {
    expect([text, ordersFile(text)]).toEqual([text, true]);
  }
  for (const text of [
    'I want to learn Excel',
    'I need to get better at Excel',
    'How do I make a pivot table in Excel?',
    'make me a list of Excel tips',
    'I need a PDF reader for my phone',
    'what does this PDF say?',
    'write a poem about the sea',
    'create a file system in Rust',
    'Summarize this PDF',
  ]) {
    expect([text, ordersFile(text)]).toEqual([text, false]);
  }
});

it('makes a new slide and its points one slide', () => {
  for (const edits of [
    [
      {action: 'add_slide', title: 'Contact'},
      {action: 'add_bullet', slide: 4, text: 'ana@example.com'},
    ],
    [{action: 'add_slide', bullets: ['Contact\nana@example.com'], slide: 4}],
  ]) {
    expect(changed('pitch.pptx', edits).join()).toMatch(
      /slide 4.*Contact.*slide 4.*ana@example\.com/,
    );
  }
});

it('adds a section in one step, a first point to an empty slide, a column from one formula', () => {
  const bytes = editOffice(read('memo.docx'), 'docx', [
    {
      action: 'add_section',
      heading: 'Parking',
      text: 'Guests can park behind the house.',
      items: ['Two places'],
    },
  ] as never).bytes;
  expect(outlineOffice(bytes, 'docx').slice(-3).join()).toMatch(
    /\[heading \d\] Parking.*Guests can park behind the house\..*\[bullet\].*Two places/,
  );
  const one = editOffice(read('memo.docx'), 'docx', [
    {action: 'add_section', text: 'Parking\nGuests can park.'},
  ] as never).bytes;
  expect(outlineOffice(one, 'docx').slice(-2).join()).toMatch(
    /Parking.*Guests can park\./,
  );
  const deck = editOffice(read('pitch.pptx'), 'pptx', [
    {action: 'add_slide', title: 'Contact', bullets: []},
  ] as never).bytes;
  expect(
    editOffice(deck, 'pptx', [
      {action: 'add_bullet', slide: 4, bullets: ['ana@example.com']},
    ] as never).changes.join(),
  ).toContain('ana@example.com');
  expect(
    changed('sales.xlsx', [
      {action: 'add_column', header: 'Tax'},
      {action: 'set_cell', column: 'Tax', row: 'A2', value: '=D2*0.1'},
    ]).join(),
  ).toMatch(/E13: .*=D13\*0\.1/);
});

it('refuses call syntax that leaked into a value', () => {
  expect(() =>
    changed('sales.xlsx', {
      action: 'set_cell',
      column: 'amount',
      row: '1005',
      value: ']}</parameter> <file>sales.xlsx</file>',
    }),
  ).toThrow(/only those/);
  expect(
    changed('sales.xlsx', {
      action: 'set_cell',
      column: 'amount',
      row: '1005',
      value: '}21.50',
    }).join(),
  ).toContain('21.5');
});

it('finds the slides at any heading level', () => {
  const titles = (text: string) => slidesOf(text).map(slide => slide.title);
  expect(
    titles('### Slide 1: Bees\n\n* a\n\n### Slide 2: Food\n\n* b'),
  ).toEqual(['Bees', 'Food']);
  expect(titles('# Deck\n\n### One\n* a\n\n### Two\n* b')).toEqual([
    'Deck',
    'One',
    'Two',
  ]);
  expect(titles('# One\n* a\n\n# Two\n* b')).toEqual(['One', 'Two']);
});

it('notices a new column that stays empty', () => {
  const add = {action: 'add_column', header: 'VAT 21%'};
  const total = {action: 'add_total_row'};
  expect(emptyColumn([add, total], 'xlsx')).toBe('VAT 21%');
  expect(emptyColumn([{...add, formula: '={amount}*0.21'}], 'xlsx')).toBeNull();
  expect(
    emptyColumn(
      [add, {action: 'set_cell', column: 'VAT 21%', row: 2, value: 4}],
      'xlsx',
    ),
  ).toBeNull();
  expect(asksToCompute('Add a column with 21% VAT')).toBe(true);
  expect(asksToCompute('Add an empty column called Notes')).toBe(false);
});

it('totals a column that was added in the same go', () => {
  const lines = changed('sales.xlsx', [
    {action: 'add_column', header: 'VAT (21%)', formula: '=D2*0.21'},
    {action: 'add_total_row'},
  ]).join('\n');
  expect(lines).toContain('=SUM(D2:D13)');
  expect(lines).toContain('=SUM(E2:E13)');
});

it('keeps headings and styles when a whole text is rewritten', () => {
  const before = outlineOffice(read('memo.docx'), 'docx');
  const text = before.map(line =>
    line.replace(/^\s*\d+\s+(?:\[[^\]]*\]\s*)?/, ''),
  );
  const look = (lines: string[]) =>
    lines.map(line => /\[([^\]]*)\]/.exec(line)?.[1] ?? '');
  const after = outlineOffice(
    editOffice(read('memo.docx'), 'docx', [
      {
        action: 'rewrite',
        text: [
          text[0].replace('memo', 'Memo'),
          ...text.slice(1),
          'Parking',
          'Guests can park behind the old ferry house every day.',
        ].join('\n\n'),
      },
    ] as never).bytes,
    'docx',
  );
  expect(look(after).slice(0, before.length)).toEqual(look(before));
  expect(after.slice(-2).join()).toMatch(/\[heading 1\] Parking/i);
});

it('puts new text last when that was asked', () => {
  expect(asksAtEnd('Fix typos and add a paragraph at the end')).toBe(true);
  expect(asksAtEnd('Add a line at the end of the document')).toBe(true);
  expect(asksAtEnd('Add a line at the end of the skills section')).toBe(false);
  expect(asksAtEnd('Füge am Ende einen Absatz hinzu')).toBe(true);
  expect(asksAtEnd('Add a line under Skills')).toBe(false);
  expect(
    placedLast([
      {action: 'add_paragraph', after: 5, text: 'x'},
      {action: 'add_paragraph', paragraph: 1, text: 'z'},
      {action: 'set_paragraph', paragraph: 2, text: 'y'},
    ]),
  ).toEqual([
    {action: 'add_paragraph', text: 'x'},
    {action: 'add_paragraph', text: 'z'},
    {action: 'set_paragraph', paragraph: 2, text: 'y'},
  ]);
});

it('reads the language and the number of slides of a request', () => {
  expect(
    languageOf('Make a 5 slide PowerPoint about why cities need more trees'),
  ).toBe('English');
  expect(languageOf('Maak een Excel budget voor mijn reis naar Rome')).toBe(
    'Dutch',
  );
  expect(languageOf('Haz un PDF con la receta de mi abuela')).toBe('Spanish');
  expect(languageOf('Erstelle mir eine Excel-Tabelle für die Miete')).toBe(
    'German',
  );
  expect(languageOf('Write a letter to my landlord in Spanish')).toBeNull();
  expect(languageOf('budget.xlsx')).toBeNull();
  expect(slidesWanted('Make a 5 slide PowerPoint')).toBe(5);
  expect(slidesWanted('ten slides about bees')).toBe(10);
  expect(slidesWanted('a 2 page letter')).toBeNull();
  expect(slidesWanted('add a slide after slide 3')).toBeNull();
});

it('goes on with a file that was ordered and never came', () => {
  const order = 'Write a 3 page report about Lisbon as a Word document';
  expect(openOrder(order, 'Write it again, but only one page')).toContain(
    'Word',
  );
  expect(openOrder(order, 'continue')).toContain('Word');
  expect(openOrder(order, 'Thanks')).toBeNull();
  expect(openOrder(order, 'What is the capital of Portugal?')).toBeNull();
  expect(openOrder('Tell me about Lisbon', 'again please')).toBeNull();
});

it('tells an order for a file from talk about files', () => {
  for (const text of [
    'Make a PDF that explains how to learn guitar',
    'Make a PDF guide on how to bake bread',
    'I need a PDF about bees',
    'I want this as an Excel file',
    'Give me a Word document with my shopping list',
    'Write a good cover letter as a Word document',
  ]) {
    expect([text, asksForFile(text)]).toEqual([text, true]);
  }
  for (const text of [
    'I want to learn PowerPoint, where do I start?',
    'I need help with an Excel formula that adds up a column',
    'My PDF is too large, how do I make it smaller?',
    'Explain what a PDF is',
    'Teach me how to make a PowerPoint',
    'I want to learn to make an Excel sheet',
  ]) {
    expect([text, asksForFile(text)]).toEqual([text, false]);
  }
});

it('reads the commission column as the smallest model writes it', () => {
  const column = {
    action: 'add_column',
    column: 'Commission',
    header: 'Commission',
    row: '',
    values: {Commission: '=D*0.10'},
  };
  const lines = changed('sales.xlsx', [
    column,
    column,
    {...column, values: {Commission: '0.10 * D'}},
    {action: 'add_row', column: 'order_id', values: {order_id: '1001'}},
  ]).join('\n');
  expect(lines).toContain('=D2*0.10');
  expect(lines).toContain('=D13*0.10');
  expect(lines).not.toContain('F1');
  expect(lines).not.toContain('A14');
  expect(() =>
    changed('sales.xlsx', {action: 'add_row', values: {order_id: '1001'}}),
  ).toThrow(/already has/);
});

it('takes the whole new text of a document once', () => {
  expect(() =>
    changed('memo.docx', [
      {action: 'rewrite', text: 'One\n\nTwo'},
      {action: 'rewrite', text: 'Three\n\nFour'},
    ]),
  ).toThrow(/alone and once/);
});

it('works out a percentage nobody wrote a formula for', () => {
  expect(percentOf('Add a column with 10% commission', 'commission')).toBe(0.1);
  expect(percentOf('Füge eine Spalte mit 7,5 % Rabatt hinzu', 'Rabatt')).toBe(
    0.075,
  );
  expect(percentOf('Add the price including 21% VAT', 'Price')).toBeNull();
  expect(percentOf('Add 10% and 20%', 'x')).toBeNull();
  const wrong = {
    action: 'add_column',
    column: 'commission',
    row: '',
    value: 0.1,
    values: {commission: 10.0},
  };
  const lines = changed(
    'sales.xlsx',
    asAsked([wrong, wrong], 'xlsx', [], 'Add a column with 10% commission'),
  ).join('\n');
  expect(lines).toContain('=D2*0.1');
  expect(lines).toContain('=D13*0.1');
  expect(lines).not.toContain('F1');
});

it('reads "rewrite after 4" as the paragraph under that heading', () => {
  const cv = new Uint8Array(fs.readFileSync(path.join(DIR, '../cv.docx')));
  const old = outlineOffice(cv, 'docx')
    .find(line => line.startsWith('5 '))!
    .slice(2);
  for (const edit of [
    {action: 'rewrite', after: 4, text: 'Confident accountant.'},
    {
      action: 'rewrite',
      replace: `[Heading 3] Summary\n${old}`,
      text: 'Confident accountant.',
    },
    {
      action: 'rewrite',
      find: 'Summary',
      replace: 'Summary',
      text: 'Summary\nConfident accountant.',
    },
    {
      action: 'set_paragraph',
      after: 5,
      paragraph: 5,
      text: 'Confident accountant.',
    },
  ]) {
    const {changes} = editOffice(cv, 'docx', [edit]);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatch(/Highly organized.*→.*Confident accountant/);
  }
  // What wiped the whole file: one paragraph, and a "rewrite" beside it.
  for (const edits of [
    [
      {action: 'set_paragraph', paragraph: 5, text: 'Confident.'},
      {action: 'rewrite', text: '[Heading 3] Skills\n- Excel\n- Tax'},
    ],
    // Not a heading of this document, so it could only replace everything.
    [{action: 'rewrite', text: 'My strengths\n- Excel\n- Tax'}],
  ]) {
    expect(() => editOffice(cv, 'docx', edits)).toThrow(/whole document/);
  }
});

it('a rewritten section leaves the rest of the document alone', () => {
  const cv = new Uint8Array(fs.readFileSync(path.join(DIR, '../cv.docx')));
  const texts = (bytes: Uint8Array) =>
    outlineOffice(bytes, 'docx').map(line => line.replace(/^\d+ /, ''));
  const was = texts(cv);
  const from = was.indexOf('[Heading 3] Experience');
  const skills = was.indexOf('[Heading 3] Skills');
  expect(from).toBeGreaterThan(0);

  // As the phone model wrote it: the outline, with its numbers and marks.
  const copied = outlineOffice(cv, 'docx')
    .slice(from)
    .map(line => line.replace('Assisted senior', 'Supported senior'))
    .join('\n')
    .replace(/^\d+ /, '');
  const all = texts(
    editOffice(cv, 'docx', [{action: 'rewrite', after: 8, text: copied}]).bytes,
  );
  expect(all).toEqual(
    was.map(line => line.replace('Assisted senior', 'Supported senior')),
  );

  const one = texts(
    editOffice(cv, 'docx', [
      {action: 'rewrite', text: '### Experience\n- Closed the books monthly.'},
    ]).bytes,
  );
  expect(one).toEqual([
    ...was.slice(0, from + 1),
    '[bullet] Closed the books monthly.',
    ...was.slice(skills),
  ]);
});

it('a letter rewritten from its greeting on keeps the address above it', async () => {
  const long = 'The heating has been broken since Monday and it is cold. ';
  const letter = await createFile(
    `1 May 2026\n\nMr Peeters\n\nDear Mr Peeters,\n\n${long.repeat(3)}\n\n${long.repeat(2)}\n\nKind regards,\n\nAna`,
    {
      format: 'docx',
      title: 'letter',
      paper: 'A4',
      printPdf: async () => new Uint8Array(),
    },
  );
  const {bytes} = editOffice(letter, 'docx', [
    {
      action: 'rewrite',
      text: `Dear Mr Peeters,\n${long.repeat(2)}\nKind regards,\nAna`,
    },
  ]);
  expect(
    outlineOffice(bytes, 'docx').map(line => line.replace(/^\d+ /, '').trim()),
  ).toEqual([
    '1 May 2026',
    'Mr Peeters',
    'Dear Mr Peeters,',
    long.repeat(2).trim(),
    'Kind regards,',
    'Ana',
  ]);
});

it('keeps text in brackets that only looks like a mark', () => {
  const cv = new Uint8Array(fs.readFileSync(path.join(DIR, '../cv.docx')));
  // The outline without its numbers, as Gemma E4B sent it back.
  const copied = outlineOffice(cv, 'docx')
    .map(line => line.replace(/^\d+ /, '').replace(/^\[bullet\]/, '*'))
    .join('\n')
    .replace('Assisted senior', 'Supported senior');
  expect(copied).toMatch(/^\[Address\] \|/m);
  const {bytes} = editOffice(cv, 'docx', [{action: 'rewrite', text: copied}]);
  expect(outlineOffice(bytes, 'docx')).toEqual(
    outlineOffice(cv, 'docx').map(line =>
      line.replace('Assisted senior', 'Supported senior'),
    ),
  );
});

it('a line break stays where it was', async () => {
  const letter = await createFile(
    '# Note\n\nThe key is with Ada.\n\nGreetings,\nOlga Petrova',
    {
      format: 'docx',
      title: 'note',
      paper: 'A4',
      printPdf: async () => new Uint8Array(),
    },
  );
  const lines = outlineOffice(letter, 'docx');
  const at = lines.findIndex(line => line.includes(' / ')) + 1;
  expect(at).toBeGreaterThan(0);
  const {bytes} = editOffice(letter, 'docx', [
    {action: 'set_paragraph', paragraph: at, text: 'Groeten, / Olga Petrova'},
  ] as never);
  const xml = strFromU8(unzipSync(bytes)['word/document.xml']);
  expect(xml).toMatch(/Groeten,<\/w:t>.*?<w:br\/>.*?Olga Petrova/);
  expect(xml).not.toContain(' / ');
});

it('reads new words from the wrong field', async () => {
  const note = await createFile(
    '# Pool\n\nWe open at 8:00 and close at 20:00.',
    {
      format: 'docx',
      title: 'pool',
      paper: 'A4',
      printPdf: async () => new Uint8Array(),
    },
  );
  const at = outlineOffice(note, 'docx').findIndex(line => /8:00/.test(line));
  const now = 'We open at 9:00 and close at 20:00.';
  for (const edit of [
    {action: 'set_paragraph', paragraph: at + 1, replace: now},
    {action: 'replace_text', paragraph: at + 1, replace: '9:00', text: now},
  ]) {
    const {bytes} = editOffice(note, 'docx', [edit] as never);
    expect(outlineOffice(bytes, 'docx').join('\n')).toContain(now);
  }
});

it('leaves the outline number and the unit out of it', async () => {
  const note = await createFile('# Pool\n\nA ticket is 8 euros.', {
    format: 'docx',
    title: 'pool',
    paper: 'A4',
    printPdf: async () => new Uint8Array(),
  });
  for (const edit of [
    {
      action: 'replace_text',
      find: '2 A ticket is 8 euros.',
      replace: '2 A ticket is 9 euros.',
    },
    {action: 'replace_text', find: '8 euros', replace: '9'},
  ]) {
    const {bytes} = editOffice(note, 'docx', [edit] as never);
    expect(outlineOffice(bytes, 'docx')[1]).toBe('2 A ticket is 9 euros.');
  }
});

it('a translation keeps headings, bullets and the signature', async () => {
  const letter = await createFile(
    '# The job\n\nDear Ms Lee,\n\nI would like to work for you.\n\n## Experience\n\n- Shop, 2019 to 2025\n- School, 2017\n\n## Languages\n\nI speak Dutch.\n\nYours sincerely,\nAnna Nowak',
    {
      format: 'docx',
      title: 'letter',
      paper: 'A4',
      printPdf: async () => new Uint8Array(),
    },
  );
  const read = (text: string) =>
    outlineOffice(
      editOffice(letter, 'docx', [{action: 'rewrite', text}]).bytes,
      'docx',
    );
  const german =
    'Die Stelle\n\nSehr geehrte Frau Lee,\n\nIch möchte gern bei Ihnen arbeiten.\n\nErfahrung\n- Laden, 2019 bis 2025\n- Schule, 2017\n\nSprachen\nIch spreche Niederländisch.\n\nMit freundlichen Grüßen,\nAnna Nowak';
  const wanted = [
    '1 [Heading 1] Die Stelle',
    '2 Sehr geehrte Frau Lee,',
    '3 Ich möchte gern bei Ihnen arbeiten.',
    '4 [Heading 2] Erfahrung',
    '5 [bullet] Laden, 2019 bis 2025',
    '6 [bullet] Schule, 2017',
    '7 [Heading 2] Sprachen',
    '8 Ich spreche Niederländisch.',
    '9 Mit freundlichen Grüßen, / Anna Nowak',
  ];
  expect(read(german)).toEqual(wanted);
  // With a line more, the headings stay headings and the name stays whole.
  const longer = read(
    german.replace('\n\nMit', '\n\nIch freue mich auf Ihre Antwort.\n\nMit'),
  );
  expect(longer).toContain('4 [Heading 2] Erfahrung');
  expect(longer).toContain('7 [Heading 2] Sprachen');
  expect(longer.join('\n')).toMatch(/Anna Nowak$/);
});
