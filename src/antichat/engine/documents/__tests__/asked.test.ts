import fs from 'fs';
import path from 'path';

import {editOffice, outlineOffice, wholeText, type Format} from '../edit';
import {asAsked, asksForPages} from '../edit/asked';
import {lostFigures} from '../edit/changed';
import {formulaOf, swapOf} from '../edit/plain';
import {asksAtEnd, ordersChange} from '../intent';

const DIR = path.join(
  __dirname,
  '../../../../../tools/antichat/documents/test/fixtures/edit-inplace',
);
const load = (name: string) => {
  const bytes = new Uint8Array(fs.readFileSync(path.join(DIR, name)));
  const format = name.split('.').pop() as Format;
  const lines = outlineOffice(bytes, format);
  const asked = (said: string, edits: unknown[]) =>
    asAsked(edits, format, lines, said);
  return {
    lines,
    asked,
    run: (said: string, edits: unknown[]) =>
      editOffice(bytes, format, asked(said, edits)).changes.join('\n'),
  };
};
const sales = load('sales.xlsx');
const stock = load('holdout/inventory.xlsx');
const pitch = load('pitch.pptx');
const memo = load('memo.docx');

it('a formula wins over the figures the model typed', () => {
  const said = "Add a column E called Tax with 10% of each order's Amount.";
  const wrong = [
    {action: 'set_cell', column: 'Tax', row: '1011', value: 23.4},
    {action: 'set_cell', column: 'Tax', row: '1012', value: 234},
  ];
  for (const edits of [
    [{action: 'add_column', column: 'Tax', formula: '=D2*0.1'}, ...wrong],
    [{action: 'add_column', column: 'Tax'}, ...wrong],
    [
      {action: 'add_column', column: 'E', values: {E: '=D*0.10'}},
      {
        action: 'add_column',
        column: 'Tax',
        header: 'Tax',
        values: {E: '=D*0.10'},
      },
      {action: 'set_cell', column: 'E', row: '1001', value: '2893.11 * 0.10'},
    ],
  ]) {
    const out = sales.run(said, edits);
    expect(out).toContain('E1: (empty) → Tax');
    expect(out).toMatch(/E12: \(empty\) → =D12\*0\.10?/);
    expect(out).toMatch(/E13: \(empty\) → =D13\*0\.10?/);
    expect(out).not.toMatch(/F\d+:|23\.4|234/);
  }
});

it('asks for a formula instead of figures worked out by the model', () => {
  const said = 'add a column with the total value per item';
  const cell = (row: string, value: number) => ({
    action: 'set_cell',
    column: 'Total Value',
    row,
    value,
  });
  expect(() =>
    stock.asked(said, [
      {action: 'add_column', header: 'Total Value'},
      cell('Ledger', 360.96),
      cell('Kiln', 3845.08),
    ]),
  ).toThrow(/"formula"/);
  // Figures the user gave, and words, are fine.
  const given = [
    {action: 'add_column', header: 'Sum'},
    {...cell('Ledger', 5), column: 'Sum'},
    {...cell('Kiln', 6), column: 'Sum'},
  ];
  expect(stock.asked('add a column Sum with 5 and 6', given)).toEqual(given);
  expect(
    stock.run(said, [
      {action: 'add_column', header: 'Total Value', formula: '={B2}*{C2}'},
    ]),
  ).toContain('=B3*C3');
});

it('never changes another row for one that is not there', () => {
  const said = 'change the price of the telescope to 99';
  for (const edit of [
    {action: 'set_cell', column: 'Price', row: 'Lantern', value: 99},
    {action: 'add_row', values: {item: 'Telescope', quantity: 1, price: 99}},
  ]) {
    expect(() => stock.asked(said, [edit])).toThrow(/no "telescope"/);
  }
  const set = [
    {action: 'set_cell', column: 'Price', row: 'Lantern', value: 99},
  ];
  for (const fine of [
    'change the price of the lantern to 99',
    'set the price of lanterns to 99',
    'change the price of the last item to 99',
    'add a telescope and set the price of the telescope to 99',
  ]) {
    expect(stock.asked(fine, set)).toEqual(set);
  }
});

it('puts a total row where the model left an empty one', () => {
  const empty = {action: 'add_row', column: 'A', row: '14', sheet: 'Sales'};
  expect(
    sales.run('put the total of all amounts at the bottom', [
      {...empty, value: ''},
      {...empty, values: {order_id: '', amount: ''}},
    ]),
  ).toMatch(/SUM\(D2:D13\)/);
});

it('keeps the address the user gave for a new slide', () => {
  const said =
    'add a slide at the end called Contact with the email ana@example.com';
  expect(pitch.run(said, [{action: 'add_slide', title: 'Contact'}])).toContain(
    'ana@example.com',
  );
});

it('knows the last paragraph, and a new last one', () => {
  expect(
    memo.run('delete the last paragraph', [
      {action: 'delete_paragraph', after: 3, find: '', text: ''},
    ]),
  ).toMatch(/^removed "Harbour pewter/);
  expect(asksAtEnd('Add a final paragraph: Questions go to Ana.')).toBe(true);
  expect(asksAtEnd('Add a sentence to the last paragraph')).toBe(false);
  expect(ordersChange('make the first paragraph more formal', false)).toBe(
    true,
  );
  expect(ordersChange('make a shorter list of the main points', false)).toBe(
    false,
  );
  expect(asksForPages('give me only pages 1 and 2 of this pdf')).toBe(true);
  expect(asksForPages('summarise pages 1 and 2')).toBe(false);
});

it('a rewrite that quotes nothing real passes the checks of a whole one', () => {
  const edits = memo.asked('make it friendlier', [
    {action: 'rewrite', replace: '[the full original text]', text: 'Hi\nall'},
  ]);
  expect(wholeText(edits)).toBe('Hi\nall');
});

const road = load('holdout/roadmap.pptx');
const cv = load('../cv.docx');

it('moves a point without losing the slide it was on', () => {
  const said = 'ticketing is finished, move it to the Done slide';
  const out = road.run(said, [
    {action: 'add_bullet', slide: 2, bullets: ['Ticketing']},
  ]);
  expect(out).toContain('slide 2: added "Ticketing"');
  expect(out).toContain('slide 3: removed "Ticketing"');
  // Whatever the model made of it, the move itself is clear.
  expect(road.run(said, [{action: 'delete_slide', slide: 3}])).toBe(out);
  expect(() =>
    road.asked('ticketing is finished', [{action: 'delete_slide', slide: 3}]),
  ).toThrow(/did not ask to delete/);
  expect(
    road.run('delete slide 3', [{action: 'delete_slide', slide: 3}]),
  ).toContain('Ferry trial');
});

it('renames a slide and keeps its points', () => {
  const edit = {action: 'replace_text', slide: 3, text: 'In progress'};
  const out = road.run('rename the slide Now to In progress', [edit]);
  expect(out).toBe('slide 3 title: "Now" → "In progress"');
  expect(() => road.asked('change slide 3', [edit])).toThrow(/Ferry trial/);
});

it('puts the points the user gave on a new slide', () => {
  const slide = [{action: 'add_slide', title: 'Next'}];
  expect(
    road.asked('add a slide Next with the points A and B', slide),
  ).toMatchObject([{bullets: ['A', 'B']}]);
  expect(road.asked('add a slide with the title Next', slide)).toEqual(slide);
  expect(road.asked('add a slide called Next', slide)).toEqual(slide);
});

it('removes a section whole, its heading and its text', () => {
  const said = 'take out the part about skills';
  const all = /removed "Skills"[\s\S]*Accounting Software[\s\S]*Soft Skills/;
  for (const paragraph of [17, 18]) {
    expect(cv.run(said, [{action: 'delete_paragraph', paragraph}])).toMatch(
      all,
    );
  }
  // All of its text: the heading goes too, whatever the words were.
  expect(
    cv.asked('we do not need the mock budget', [
      {action: 'delete_paragraph', paragraph: 22},
      {action: 'delete_paragraph', paragraph: 23},
    ]),
  ).toContainEqual({action: 'delete_paragraph', paragraph: 21});
  expect(
    cv.asked('remove the soft skills line', [
      {action: 'delete_paragraph', paragraph: 20},
    ]),
  ).toEqual([{action: 'delete_paragraph', paragraph: 20}]);
});

it('adds to the section that was named, and only what is new', () => {
  const said = 'add to my skills: Fluent in Dutch';
  expect(
    cv.asked(said, [
      {
        action: 'add_bullets',
        items: [
          cv.lines.find(l => l.startsWith('20 '))!.slice(12),
          'Fluent in Dutch',
        ],
      },
    ]),
  ).toEqual([expect.objectContaining({items: ['Fluent in Dutch'], after: 20})]);
  expect(
    cv.asked('add a section Hobbies after education: I row.', [
      {action: 'add_section', heading: 'Hobbies', paragraph: 2},
      {action: 'add_paragraph', text: 'I row.'},
    ]),
  ).toEqual([
    expect.objectContaining({heading: 'Hobbies', text: 'I row.', after: 7}),
  ]);
});

it('changes no file for a question, another thing, or with a new text for one word', () => {
  const edit = [{action: 'replace_text', find: 'Summary', replace: 'Profile'}];
  expect(() => cv.asked('is my summary any good?', edit)).toThrow(/only asked/);
  expect(() =>
    cv.asked('can you change Summary to Profile?', edit),
  ).not.toThrow();
  expect(() => cv.asked('change the parking experience to 5', edit)).toThrow(
    /no "parking experience"/,
  );
  expect(() => cv.asked('change the new experience to 5', edit)).not.toThrow();
  const whole = [{action: 'rewrite', text: 'A\nB\nC'}];
  expect(() => cv.asked('Ändere Karim zu Leila', whole)).toThrow(/one change/);
  expect(() => cv.asked('make it friendlier', whole)).toThrow(/whole document/);
  const all = cv.lines.map(line => line.replace(/^\d+ /, 'So ')).join('\n');
  expect(() =>
    cv.asked('make it friendlier', [{action: 'rewrite', text: all}]),
  ).not.toThrow(/whole document/);
});

it('a shorter text keeps the name and contact line at the top', () => {
  const body = cv.lines
    .slice(2)
    .map(line =>
      line
        .replace(/^\d+ /, '')
        .replace(
          /(?:, ensuring|, identifying|, processing| and committed).*/,
          '',
        ),
    )
    .join('\n');
  const [edit] = cv.asked('make this shorter', [
    {action: 'rewrite', text: body},
  ]) as Array<{text: string}>;
  expect(edit.text).toMatch(/^## \[Name\]\n\[Address\] \| \[Phone\]/);
  // Word for word as Gemma E2B sent it: no heading, then the summary.
  const [bare] = cv.asked('Make this shorter', [
    {action: 'rewrite', text: body.replace(/^.*\n/, '')},
  ]) as Array<{text: string}>;
  expect(bare.text).toMatch(/^## \[Name\]\n\[Address\] \| \[Phone\]/);
});

it('lays out a whole document that came as one line', () => {
  const lines = [
    '1 [Heading 1] Working from home',
    '2 Everybody can work from home for two days a week.',
    '3 The company pays 25€ for your internet.',
    '4 Please ask Pilar if you have questions.',
  ];
  const said = 'Make the whole document shorter';
  const text = (one: string) =>
    (
      asAsked([{action: 'rewrite', text: one}], 'docx', lines, said) as Array<{
        text: string;
      }>
    )[0].text;
  expect(
    text(
      'Working from home: Two days a week. Costs: 25€. Questions: Ask Pilar.',
    ),
  ).toBe(
    'Working from home\nTwo days a week.\nCosts: 25€.\nQuestions: Ask Pilar.',
  );
  expect(text('Home\\nTwo days, 25€. Ask Pilar.')).toBe(
    'Home\nTwo days, 25€. Ask Pilar.',
  );
});

it('puts a new row together that came in pieces', () => {
  const lines = [
    'sheet "Sheet1": rows 1 to 2, columns A to C',
    'A1=Date  B1=Item  C1=Amount',
    'A2=2026-11-02  B2=Bread  C2=2',
  ];
  const add = (values: object) => ({action: 'add_row', values});
  const asked = (...edits: object[]) =>
    asAsked(edits, 'xlsx', lines, 'Add coffee for 4 and add tea for 3', true);
  expect(
    asked(add({Date: '2026-11-03'}), add({Item: 'coffee'}), add({Amount: 4})),
  ).toMatchObject([{values: {Date: '2026-11-03', Item: 'coffee', Amount: 4}}]);
  expect(
    asked(add({Item: 'coffee', Amount: 4}), add({Item: 'tea', Amount: 3})),
  ).toHaveLength(2);
});

it('shorter points do not come next to the old ones', () => {
  expect(() =>
    cv.asked('Make this shorter', [
      {action: 'set_paragraph', paragraph: 4, text: 'Accounting graduate.'},
      {action: 'add_bullets', after: 10, items: ['Did bank reconciliations.']},
    ]),
  ).toThrow(/next to the old/);
});

describe('what the request spells out', () => {
  const headers = ['item', 'quantity', 'price'];
  it.each([
    ['replace Jonas with Lukas', 'Jonas', 'Lukas'],
    ['Ändere Karim zu Leila', 'Karim', 'Leila'],
    ['remplace Jonas par Lukas', 'Jonas', 'Lukas'],
    ['Signage should be Signposts', 'Signage', 'Signposts'],
  ])('%s', (said, find, replace) => {
    expect(swapOf(['3 Karim and Jonas paint the Signage.'], said)).toEqual({
      find,
      replace,
    });
  });
  it('leaves everything else to the model', () => {
    for (const said of [
      'change the price of the lantern to 99',
      'replace the second paragraph with something nicer',
      'change it to Lukas',
      'replace Ana with Lukas',
      'change Jonas to a more formal name please',
    ]) {
      expect(swapOf(['3 Karim and Jonas, Lantern price'], said)).toBeNull();
    }
  });
  it.each([
    ['quantity times price', '={quantity}*{price}'],
    ['the price including 21% VAT', '={price}*1.21'],
    ['a sale price that is 20% lower than the price', '={price}*0.8'],
    ['10% of the price', '={price}*0.1'],
    ["a column Tax with 10% of each order's price", '={price}*0.1'],
    ['a column after price with 10% of the price', '={price}*0.1'],
    ['a column with notes', null],
    ['10% commission', null],
  ])('%s', (said, formula) => {
    expect(formulaOf(headers, said)).toBe(formula);
  });
});

it('never removes something else than was named', () => {
  const said = 'delete the paragraph about the swimming pool';
  const edits = [{action: 'delete_paragraph', paragraph: 17}];
  expect(() => cv.asked(said, edits)).toThrow(/mention/);
  expect(() => asAsked(edits, 'docx', cv.lines, said, true)).toThrow(/mention/);
  // Parts have names of their own.
  expect(() => cv.asked('delete the greeting', edits)).not.toThrow(
    /no.*mentions/,
  );
  expect(() =>
    stock.asked('remove the candle from the list', [
      {action: 'delete_row', row: 'Lantern'},
    ]),
  ).toThrow(/mention/);
  expect(() =>
    stock.asked('remove the lanterns', [
      {action: 'delete_row', row: 'Lantern'},
    ]),
  ).not.toThrow();
});

it('never puts a sentence in the place of a heading', () => {
  const intro = 'Thank you for your request.';
  expect(
    cv.asked(`put "${intro}" at the beginning, under my name`, [
      {action: 'set_paragraph', paragraph: 1, text: intro},
    ]),
  ).toEqual([expect.objectContaining({after: 1, text: intro})]);
  // And what that line said besides is not lost without asking.
  expect(() =>
    cv.asked('my degree is from 2024', [
      {
        action: 'set_paragraph',
        paragraph: 6,
        text: 'Bachelor of Science, finished in 2024.',
      },
    ]),
  ).toThrow('would take out "[University Name] | [City, Country] Bachelor');
});

it('a "new" paragraph that repeats a numbered line is that line changed', () => {
  const lines = [
    '1 [Heading 1] Lease',
    '2 The rent is 780 euros.',
    '3 The tenant gives two months notice in writing.',
  ];
  const ask = (text: string) =>
    asAsked(
      [{action: 'add_paragraph', text}],
      'docx',
      lines,
      'Make it three months notice',
    );
  expect(ask('3 The tenant gives three months notice in writing.')).toEqual([
    expect.objectContaining({
      paragraph: 3,
      text: 'The tenant gives three months notice in writing.',
    }),
  ]);
});

it('changes the order the message names, not the one beside it', () => {
  const said = 'Set the region of order 1010 to South.';
  const set = (more: object) => [
    {action: 'set_cell', column: 'region', value: 'South', ...more},
  ];
  for (const wrong of [
    set({row: '1009'}),
    set({row: 10}),
    [{action: 'set_cell', cell: 'C10', value: 'South'}],
  ]) {
    expect(() => sales.asked(said, wrong)).toThrow(
      'the user said "1010", and this changes "1009"',
    );
    // It stands by the wrong one: the message counts.
    expect(
      editOffice(
        new Uint8Array(fs.readFileSync(path.join(DIR, 'sales.xlsx'))),
        'xlsx',
        asAsked(wrong, 'xlsx', sales.lines, said, true),
      ).changes.join(),
    ).toMatch(/C11: .* → South/);
  }
  expect(sales.run(said, set({row: '1010'}))).toMatch(/C11: /);
  // Not a name of the row.
  for (const other of [
    'Set the region of the order before 1010 to South',
    'Set the region in row 10 to South',
    'Order 1009: region South',
  ]) {
    expect(sales.run(other, set({row: '1009'}))).toMatch(/C10: /);
  }
  expect(
    sales.run('The amount of order 1009 is 1010', [
      {action: 'set_cell', column: 'amount', row: '1009', value: 1010},
    ]),
  ).toMatch(/D10: /);
});

it('a figure written as a word is not lost', () => {
  const was = 'I paid 89 euros for 2 lamps and 15 bulbs on 4 May.';
  expect(
    lostFigures(
      was,
      'I paid eighty-nine euros for two lamps and fifteen bulbs on May 4th.',
    ),
  ).toEqual([]);
  expect(lostFigures(was, 'I paid eighty euros for tone lamps.')).toEqual([
    '89',
    '2',
    '15',
    '4',
  ]);
});

it('"in the title" is the title and nothing else', () => {
  const title = /^1 \[[^\]]*\] (.*)$/.exec(
    memo.lines.find(line => /^1 /.test(line))!,
  )![1];
  const said = 'In the title, replace the word harbour with port.';
  const swap = (find: string) => ({
    action: 'replace_text',
    find,
    replace: 'x',
  });
  const word = title.split(' ')[0];
  const text = `In the title, replace the word ${word} with Final.`;
  expect(memo.run(text, [{...swap(word), replace: 'Final'}])).toContain(title);
  expect(() => memo.asked(said, [swap('Saddle')])).toThrow(/title only/);
});

describe('what goes with a change that nobody asked to lose', () => {
  const text = (edits: unknown[], lines: string[], said: string) =>
    asAsked(edits, 'docx', lines, said);

  it('a sentence beside it, when somebody retired', () => {
    const line =
      'If the red light is on, the tank is empty. Call Ravi on 0485 33 22 11 if it does not work.';
    const lines = ['1 [Heading 1] Coffee machine', `2 ${line}`];
    const said = 'Ravi retired. call Zeynep on 0499 10 20 30';
    const put = (replace: string) => [
      {action: 'replace_text', find: line, replace},
    ];
    expect(() =>
      text(put('Call Zeynep on 0499 10 20 30.'), lines, said),
    ).toThrow(/red light/);
    const right =
      'If the red light is on, the tank is empty. Call Zeynep on 0499 10 20 30 if it does not work.';
    expect(text(put(right), lines, said)).toHaveLength(1);
  });

  it('the whole line, when one of two names goes', () => {
    const lines = ['1 [Heading 1] Party', '2 See you there, Beatriz and Milan'];
    const out = [{action: 'delete_paragraph', paragraph: 2}];
    expect(() =>
      text(out, lines, 'Milan moved away, only Beatriz signs'),
    ).toThrow(/takes out/);
    expect(text(out, lines, 'Delete the line with Milan')).toContainEqual(
      out[0],
    );
  });

  it('the name of a cell, when its column is named too', () => {
    const lines = ['A1=Dish  B1=Price', 'A2=Onion soup  B2=7'];
    expect(
      asAsked(
        [
          {
            action: 'rename_column',
            column: 'Dish',
            header: 'Dish',
            value: 'Tomato soup',
          },
        ],
        'xlsx',
        lines,
        'Rename onion soup to tomato soup',
      ),
    ).toMatchObject([{action: 'set_cell', cell: 'A2'}]);
  });

  it('a slide, when one point of it is done', () => {
    const deck = [
      'slide 1: Opening',
      'slide 2: Before',
      '  - Paint the walls',
      '  - Order 200 bags',
    ];
    const run = (said: string) =>
      asAsked([{action: 'delete_slide', slide: 2}], 'pptx', deck, said);
    expect(run('the walls are done already, take that off')).toEqual([
      {
        action: 'replace_text',
        slide: 2,
        find: 'Paint the walls',
        replace: '',
      },
    ]);
    expect(() => run('take that off')).toThrow(/whole slide "Before"/);
    expect(run('Take the last point off slide 2')).toEqual([
      {action: 'replace_text', slide: 2, find: 'Order 200 bags', replace: ''},
    ]);
    expect(() => run('Remove one of the points on slide 2')).toThrow(
      /whole slide "Before"/,
    );
    for (const said of ['Delete slide 2', 'Remove "Before"']) {
      expect(run(said)).toMatchObject([{action: 'delete_slide'}]);
    }
  });

  it('the slides a translation leaves out', () => {
    const half = pitch.lines
      .filter(line => /^slide \d/.test(line))
      .map((_, i) => ({action: 'set_text', slide: i + 1, text: 'Een'}));
    for (const sure of [false, true]) {
      expect(() =>
        asAsked(half, 'pptx', pitch.lines, 'Translate this to Dutch', sure),
      ).toThrow(/every line/);
    }
  });
});

it('a milder letter may have another subject line', () => {
  const lines = [
    '1 Subject: Urgent Repair Request - Heating Issue at [Your Address]',
    '2 Dear Mr. Costa,',
    '3 The heating has been broken since 2 December. I ask you to send Pedro this week.',
    '4 Sincerely,',
    '5 [Your Name]',
  ];
  const said = 'Milder please, and sign it as Ana Lima';
  const letter = (name: string) => [
    {
      action: 'rewrite',
      text: `Subject: Heating at [Your Address]\nDear Mr. Costa,\nThe heating has not worked since 2 December. Could you send ${name} this week?\nSincerely,\nAna Lima`,
    },
  ];
  expect(asAsked(letter('Pedro'), 'docx', lines, said)).toHaveLength(1);
  expect(() => asAsked(letter('someone'), 'docx', lines, said)).toThrow(
    /Pedro/,
  );
});

it('an order is never written into the file', () => {
  const lines = ['1 Dear Mr. Costa,', '2 The heating is broken.', '3 Ana'];
  const add = (text: string) => [{action: 'add_paragraph', text}];
  const said = 'Milder please, and sign it as Ana Lima';
  expect(() => asAsked(add(said), 'docx', lines, said, true)).toThrow(
    /what the user asks of you/,
  );
  // News may go in word for word.
  const news = 'The boiler is from 1998';
  expect(asAsked(add(news), 'docx', lines, news, true)).toHaveLength(1);
});

it('asks back when the name of a new row is missing', () => {
  const said = 'Add a row for Faro with 12 units';
  const row = (values: object) => [{action: 'add_row', values}];
  expect(() => sales.asked(said, row({amount: 12}))).toThrow(/Faro/);
  expect(() =>
    sales.asked(said, row({amount: 12, region: 'Faro'})),
  ).not.toThrow();
});
