import {lostFigures} from '../edit/changed';
import {normalizeOperation} from '../edit/normalize';
import {asAsked} from '../edit/asked';
import {formulaOf, swapOf} from '../edit/plain';
import {
  asksForFile,
  pointsAtSomething,
  onlyAsksBack,
  ordersFile,
  asksQuestion,
  asksToDelete,
  ordersChange,
  speaksOf,
  stepOf,
  tells,
} from '../intent';

const STOCK = [
  'Sheet "Stock"',
  'A1=item  B1=quantity  C1=price',
  'A2=Ledger  B2=30  C2=12.08',
  'A3=Kiln  B3=57  C3=70.66',
];
const BUDGET = [
  'A1=Month  B1=Category  C1=Planned',
  'A2=Jan  B2=Rent  C2=100',
  'A3=Feb  B3=Food  C3=200',
  'A4=Total  C4==SUM(C2:C3)',
];
const DECK = [
  'slide 1: Roadmap',
  '  - Spring review',
  'slide 2: Done',
  '  - Dredging',
  '  - Signage',
  'slide 3: Now',
  '  - Ferry trial',
];
const LETTER = [
  '1 [Title] Complaint',
  '2 [Heading 1] How to apply',
  '3 Send your CV to us.',
  '4 [Heading 1] Contact',
  '5 Miriam Okafor',
  '6 Lindenstraat 14, Ghent',
];

it('renames the one cell that is meant, not its column', () => {
  const wrong = [
    {action: 'rename_column', column: 'item', header: 'Small kiln'},
  ];
  expect(asAsked(wrong, 'xlsx', STOCK, 'rename kiln to Small kiln')).toEqual([
    expect.objectContaining({
      action: 'set_cell',
      cell: 'A3',
      value: 'Small kiln',
    }),
  ]);
  expect(asAsked(wrong, 'xlsx', STOCK, 'rename quantity to Stock')).toEqual([
    expect.objectContaining({action: 'rename_column', column: 'quantity'}),
  ]);
});

it('asks once for what every other row has', () => {
  const add = (values: object, sure = false) =>
    asAsked(
      [{action: 'add_row', values}],
      'xlsx',
      BUDGET,
      'add december: food, planned 1500',
      sure,
    );
  expect(() => add({Category: 'Food', Planned: 1500})).toThrow('"Month"');
  expect(add({Category: 'Food', Planned: 1500}, true)).toHaveLength(1);
  expect(add({Month: 'Dec', Category: 'Food', Planned: 1500})).toHaveLength(1);
});

it('moves a point to another slide', () => {
  const none = [{action: 'set_text', slide: 2, text: 'x'}];
  for (const said of [
    'dredging is not done yet, move it to Now',
    'move dredging from Done to Now',
    'move Dredging to slide 3',
  ]) {
    expect(asAsked(none, 'pptx', DECK, said)).toEqual([
      {action: 'replace_text', slide: 2, find: 'Dredging', replace: ''},
      {action: 'add_bullet', slide: 3, text: 'Dredging'},
    ]);
  }
  expect(asAsked(none, 'pptx', DECK, 'move the dates to slide 3')).toEqual(
    none,
  );
});

it('a new section never splits another', () => {
  expect(
    asAsked(
      [{action: 'add_section', heading: 'About us', text: 'Hi', after: 2}],
      'docx',
      LETTER,
      'add a section About us saying Hi',
    ),
  ).toEqual([expect.objectContaining({after: 3})]);
});

it('asks before a line goes for a new one, and for a number left out', () => {
  const said = 'put my phone number 0470 11 22 33 under my address';
  const run = (edit: object, sure = false) =>
    asAsked([edit], 'docx', LETTER, said, sure);
  expect(() =>
    run({action: 'set_paragraph', paragraph: 5, text: 'Phone: 0470112233'}),
  ).toThrow('would replace "Miriam Okafor"');
  expect(() =>
    run({action: 'add_paragraph', after: 6, text: 'Phone number'}),
  ).toThrow('0470 11 22 33');
  expect(
    run({action: 'add_paragraph', after: 6, text: '0470 11 22 33'}),
  ).toHaveLength(1);
  expect(
    asAsked(
      [{action: 'set_paragraph', paragraph: 3, text: 'Email us.'}],
      'docx',
      LETTER,
      'make the text about the CV shorter',
    ),
  ).toHaveLength(1);
});

it.each([
  [
    'its a summer review, not spring',
    ['2 Spring review'],
    'Spring review',
    'Summer review',
  ],
  ['5 days not 4', ['1 We stay 4 days, room 4'], '4 days', '5 days'],
  ["it's Lukas, not Jonas", ['1 Jonas came'], 'Jonas', 'Lukas'],
  [
    'Nadia teaches pottery, not drawing',
    ['2 Nadia, drawing'],
    'drawing',
    'pottery',
  ],
  [
    'the lunch is on Friday, not Thursday',
    ['2 Lunch: Thursday'],
    'Thursday',
    'Friday',
  ],
])('%s', (said, lines, find, replace) => {
  expect(swapOf(lines, said)).toEqual({find, replace});
});
it.each([
  'make it formal, not friendly',
  'I would rather have it in a friendly tone and not so cold',
  'this is not good',
])('no swap: %s', said => {
  expect(swapOf(['1 a friendly good cold formal note'], said)).toBeNull();
});

it('half and double of a column', () => {
  const heads = ['item', 'price'];
  expect(formulaOf(heads, 'add a column with half of the price')).toBe(
    '={price}*0.5',
  );
  expect(formulaOf(heads, 'add a column with double the price')).toBe(
    '={price}*2',
  );
  expect(formulaOf(heads, 'add a column with the price in dollars')).toBeNull();
});

it('orders said as statements', () => {
  expect(asksToDelete("we don't sell ledgers anymore")).toBe(true);
  expect(ordersChange('one more task: water the plants', false)).toBe(true);
  expect(ordersChange('we sold 5 trellises', false)).toBe(true);
  expect(ordersChange('thanks, that is all', false)).toBe(false);
  expect(ordersChange('what did we sell?', false)).toBe(false);
});

const CHOIR = [
  'slide 1: Choir tour',
  'slide 2: Where',
  '  - Porto',
  'slide 3: Costs',
  '  - Bus',
];
it.each([
  ['call the second slide Our stops', 2, 'Our stops'],
  ['rename slide 3 to "What it costs"', 3, 'What it costs'],
  ['title the last slide Budget', 3, 'Budget'],
])('%s', (said, slide, text) => {
  expect(
    asAsked([{action: 'add_slide', title: 'x'}], 'pptx', CHOIR, said),
  ).toEqual([{action: 'set_title', slide, text}]);
});
it('leaves the headers alone when a small model miscounts', () => {
  const sheet = ['A1=Plant  B1=Price', 'A2=Fern  B2=4', 'A3=Ivy  B3=6'];
  const run = (edit: object, said: string) =>
    asAsked([edit], 'xlsx', sheet, said);
  expect(() =>
    run(
      {action: 'set_cell', column: 'B', row: 'A1', value: 5},
      'the fern costs 5 now',
    ),
  ).toThrow('row 1 has the headers');
  expect(
    run(
      {action: 'set_cell', cell: 'B1', value: 'Cost'},
      'the second column is the cost',
    ),
  ).toHaveLength(1);
});
it('asks once about something the file has no word for', () => {
  const run = (sure: boolean) =>
    asAsked(
      [{action: 'replace_text', find: '30', replace: '20'}],
      'docx',
      ['1 A ticket is 30 euros.'],
      'change the entry price to 20 euros',
      sure,
    );
  expect(() => run(false)).toThrow('does not mention "entry price"');
  expect(run(true)).toHaveLength(1);
});

describe('what the file says decides, not a list of words', () => {
  const TEAM = [
    'A1=Player  B1=Goals  C1=Paid',
    'A2=Ada  B2=3  C2=no',
    'A3=Bram  B3=1  C3=yes',
  ];
  const seen = TEAM.join('\n');
  it.each([
    ['Ada has paid', true],
    ['bram scored again yesterday', true],
    ['my dog ate breakfast', false],
  ])('speaks of the file: %s', (said, about) => {
    expect(tells(said) && speaksOf(said, seen)).toBe(about);
  });
  it.each([
    'who has paid?',
    'thanks, that is great',
    'write Ada a message about it',
    "I can't tell whether Ada paid",
    'this is the list of Ada',
  ])('no news: %s', said => {
    expect(tells(said)).toBe(false);
  });
  it('takes a row out that the message names', () => {
    const edit = {action: 'delete_row', row: 3};
    const run = (said: string) => asAsked([edit], 'xlsx', TEAM, said, true);
    expect(run('Bram stopped playing')).toHaveLength(1);
    expect(() => run('Ada has paid')).toThrow('did not ask to delete');
  });
  it('finds the slide the message names', () => {
    expect(
      asAsked(
        [{action: 'add_bullet', bullets: ['Tram']}],
        'pptx',
        CHOIR,
        'the tram is one of the costs too',
      ),
    ).toEqual([expect.objectContaining({slide: 3})]);
  });
});

const NOTE = [
  '1 Dear Ms Vos,',
  '2 I sing in the town choir and I lead the rehearsals on Monday evenings.',
  '3 I can start on 3 May. Call me on 0470 12 34 56.',
  '4 [bullet] Alto',
];
it('keeps the sentence next to the one that changes', () => {
  const run = (text: string, sure = false) =>
    asAsked(
      [{action: 'set_paragraph', paragraph: 3, text}],
      'docx',
      NOTE,
      'i can start in April',
      sure,
    );
  expect(() => run('I can start in April.')).toThrow('Call me on 0470 12 34');
  expect(run('I can start in April. Call me on 0470 12 34 56.')).toHaveLength(
    1,
  );
});
it('the first paragraph is not the greeting', () => {
  expect(
    asAsked(
      [{action: 'set_paragraph', paragraph: 1, text: 'I lead a choir.'}],
      'docx',
      NOTE,
      'make the first paragraph shorter',
      true,
    ),
  ).toEqual([expect.objectContaining({paragraph: 2})]);
});
it('adds only the new point of a list that came back whole', () => {
  expect(
    asAsked(
      [{action: 'add_bullets', items: ['Alto', 'Tenor']}],
      'docx',
      NOTE,
      'put tenor there as well',
    ),
  ).toEqual([expect.objectContaining({items: ['Tenor']})]);
});

it('reads marks the model translated along with the text', () => {
  const text =
    '1 [Titel] Huisregels\n2 [Kop 1] Werk\n3 We werken op maandag.\n4 [opsomming] Verf\n5 [Kop 1] Geld';
  expect(normalizeOperation({action: 'rewrite', text}, 'docx').text).toMatch(
    /# Werk\nWe werken op maandag\.\n- Verf\n# Geld/,
  );
  const own = '[Optie 1] Verf';
  expect(normalizeOperation({action: 'rewrite', text: own}, 'docx').text).toBe(
    own,
  );
});

describe('nothing goes that nobody asked about', () => {
  const swap = {
    action: 'replace_text',
    find: 'I can start on 3 May.',
    replace: 'I can start on 9 May.',
  };
  it('leaves the line in place beside the change', () => {
    expect(
      asAsked(
        [swap, {action: 'delete_paragraph', paragraph: 2}],
        'docx',
        NOTE,
        'i start on 9 may',
        true,
      ),
    ).toEqual([expect.objectContaining({find: swap.find})]);
  });
  it('asks before a row goes when a cell may be meant', () => {
    const run = (sure: boolean) =>
      asAsked(
        [{action: 'delete_row', row: 'Ada'}],
        'xlsx',
        ['A1=Book  B1=Back', 'A2=Ada  B2=no', 'A3=Emma  B3=no'],
        'Tim brought Ada back',
        sure,
      );
    expect(() => run(false)).toThrow('set that cell instead');
    expect(run(true)).toHaveLength(1);
  });
  it('a labelled line goes where that label is', () => {
    expect(
      asAsked(
        [{action: 'set_paragraph', paragraph: 3, text: 'Leader: Iris Bos'}],
        'docx',
        ['1 [Title] Walks', '2 Leader: Jan Smit', '3 [bullet] Bring water'],
        'Iris Bos takes over',
        true,
      ),
    ).toEqual([expect.objectContaining({paragraph: 2})]);
  });
});

it('finds a point by its words, and points left in a title', () => {
  const deck = ['slide 1: To do', '  - Paint the old fence', 'slide 2: Ready'];
  expect(
    asAsked(
      [{action: 'delete_slide', slide: 1}],
      'pptx',
      deck,
      'the old fence is painted, move it to Ready',
    ),
  ).toEqual([
    expect.objectContaining({slide: 1, find: 'Paint the old fence'}),
    expect.objectContaining({slide: 2, text: 'Paint the old fence'}),
  ]);
  expect(
    asAsked(
      [{action: 'add_slide', title: 'Later\nWash the car\nBuy oil'}],
      'pptx',
      deck,
      'add a slide Later with wash the car and buy oil',
    ),
  ).toEqual([
    expect.objectContaining({
      title: 'Later',
      bullets: ['Wash the car', 'Buy oil'],
    }),
  ]);
});

it('knows a time written another way', () => {
  expect(lostFigures('at 19:30 and 09:00', 'at 7:30 PM and 9:00')).toEqual([]);
  expect(lostFigures('at 19:30', 'at 8:30 PM')).toEqual(['19:30']);
});
it.each(['do helpers pay for lunch', 'can we bring a dog', 'has Ada paid'])(
  'a question: %s',
  said => expect(asksQuestion(said)).toBe(true),
);
it.each(['do it again but shorter', 'can you add a row'])(
  'no question: %s',
  said => expect(asksQuestion(said)).toBe(false),
);

it.each([
  'this soup looks so good, I am hungry',
  'i love the soup',
  'haha the soup again',
])('a remark: %s', said => expect(tells(said)).toBe(false));
it.each([
  ['put the menu in French', true],
  ['mets le menu en français', true],
  ['how do you say soup in French', false],
  ['we had lunch in French style', false],
])('another language: %s', (said, order) =>
  expect(ordersChange(said, false)).toBe(order),
);

describe('a slide sent back whole', () => {
  const deck = [
    'slide 1: Market day',
    'slide 2: Stalls',
    '  - Cheese and bread',
    '  - Open at 9:15',
  ];
  const run = (edit: object) =>
    asAsked([edit], 'pptx', deck, 'the market is different this year');
  it('adds only the new line', () => {
    expect(
      run({
        action: 'replace_text',
        find: 'Cheese and bread\nOpen at 9:15\n2',
        replace: 'Cheese and bread\nFlowers\nOpen at 9:15\n2',
      }),
    ).toEqual([{action: 'add_bullet', slide: 2, text: 'Flowers'}]);
  });
  it('changes only the line that differs', () => {
    const change = [
      {
        action: 'replace_text',
        slide: 2,
        find: 'Open at 9:15',
        replace: 'Open at 10:15',
      },
    ];
    expect(
      run({
        action: 'set_text',
        slide: 2,
        text: 'Stalls\nCheese and bread\nOpen at 10:15',
      }),
    ).toEqual(change);
    expect(
      run({action: 'replace_text', slide: 2, text: 'Open at 10:15'}),
    ).toEqual(change);
  });
});

describe('what the tenth set taught', () => {
  it.each([
    'until when can I book',
    'from which day are you closed',
    'by when do they have to pay',
  ])('a question: %s', said => expect(asksQuestion(said)).toBe(true));
  it('works out a step', () => {
    expect(stepOf('raise the rent by 10%')?.(850)).toBe(935);
    expect(stepOf('lower the Corsa by 500')?.(12900)).toBe(12400);
    expect(stepOf('done by 5 more people')?.(10)).toBe(15);
    expect(stepOf('it must be ready by 500')).toBeNull();
  });

  const CARS = [
    'Sheet "Cars"',
    'A1=Car  B1=Price',
    'A2=Fiat  B2=9000',
    'A3=Opel  B3=7000',
  ];
  it('finds a row by all of its cells', () => {
    expect(
      asAsked(
        [{action: 'delete_row', row: 'Opel | 7000'}],
        'xlsx',
        CARS,
        'the Opel is sold',
        true,
      ),
    ).toEqual([{action: 'delete_row', row: 'Opel'}]);
  });
  it('does the sum itself', () => {
    const run = (edit: object) =>
      asAsked([edit], 'xlsx', CARS, 'lower the Fiat by 250')[0];
    for (const at of [
      {row: 'Fiat', column: 'Price'},
      {row: 'A2', column: 'B'},
      {cell: 'B2'},
    ]) {
      expect(run({action: 'set_cell', ...at, value: 250})).toMatchObject({
        value: 8750,
      });
    }
  });

  const NOTE = [
    '1 [Heading 1] Pool',
    '2 The pool opens at 8:00 and closes at 20:00. On Mondays it opens at 10:00.',
    '3 Call Rosa on 0470 11 22 33.',
  ];
  it('leaves the figures nobody spoke of', () => {
    const run = (replace: string) => () =>
      asAsked(
        [{action: 'set_paragraph', paragraph: 2, text: replace}],
        'docx',
        NOTE,
        'on mondays we open at 11:00',
      );
    expect(
      run(
        'The pool opens at 8:00 and closes at 21:00. On Mondays it opens at 11:00.',
      ),
    ).toThrow(/did not say 21:00/);
    expect(
      run(
        'The pool opens at 8:00 and closes at 20:00. On Mondays it opens at 11:00.',
      ),
    ).not.toThrow();
  });
  it('a new number is no new line', () => {
    expect(() =>
      asAsked(
        [
          {
            action: 'replace_text',
            find: 'Call Rosa on 0470 11 22 33.',
            replace: 'Call Rosa on 0488 99 88 77.',
          },
        ],
        'docx',
        NOTE,
        'Rosa has a new number, 0488 99 88 77',
      ),
    ).not.toThrow();
  });
  it('asks once before a line goes that nobody wanted gone', () => {
    const run =
      (said: string, sure = false) =>
      () =>
        asAsked(
          [{action: 'delete_paragraph', paragraph: 3}],
          'docx',
          NOTE,
          said,
          sure,
        );
    expect(run('Rosa is on holiday until May')).toThrow(/takes out/);
    expect(run('Rosa is on holiday until May', true)).not.toThrow();
    expect(run('the line about Rosa can go')).not.toThrow();
  });

  it('knows the row by its number too', () => {
    const run = (row: string) => () =>
      asAsked(
        [{action: 'delete_row', row}],
        'xlsx',
        CARS,
        'the Opel is sold',
        true,
      );
    expect(run('A3')).not.toThrow();
    expect(run('A2')).toThrow(/did not ask to delete/);
  });
  it('makes a change once that came twice', () => {
    const line = {
      action: 'set_paragraph',
      paragraph: 3,
      text: 'Call Vera on 0470 11 22 33.',
    };
    expect(
      asAsked(
        [line, {action: 'replace_text', find: 'Rosa', replace: 'Vera'}],
        'docx',
        NOTE,
        'Rosa left, call Vera instead',
      ),
    ).toHaveLength(1);
  });
  it('a translation is of everything', () => {
    const edits = [
      {
        action: 'set_paragraph',
        paragraph: 2,
        text: 'La piscine ouvre à 8:00 et ferme à 20:00. Le lundi à 10:00.',
      },
      {
        action: 'set_paragraph',
        paragraph: 3,
        text: 'Appelez Rosa au 0470 11 22 33.',
      },
    ];
    const run = (said: string) => () => asAsked(edits, 'docx', NOTE, said);
    expect(run('put this in French')).toThrow(/old language: 1 "Pool"/);
  });
});

describe('what the eleventh set taught', () => {
  it('two words can tell something', () => {
    expect(tells('Pieter left')).toBe(true);
    expect(tells('nice sheet')).toBe(false);
  });
  const CREW = [
    'Sheet "Crew"',
    'A1=Name  B1=Shift  C1=Keys',
    'A2=Wout  B2=early  C2=yes',
    'A3=Ilse  B3=late  C3=no',
  ];
  it('takes the row the message names, however it was counted', () => {
    expect(
      asAsked([{action: 'delete_row', row: 2}], 'xlsx', CREW, 'Ilse can go'),
    ).toEqual([{action: 'delete_row', row: 'Ilse'}]);
  });
  it('asks before somebody else is overwritten', () => {
    const edits = [
      {action: 'set_cell', row: 'Wout', column: 'Shift', value: 'late'},
      {action: 'set_cell', row: 'Wout', column: 'Keys', value: 'no'},
    ];
    expect(() =>
      asAsked(edits, 'xlsx', CREW, 'Bram joins the late shift'),
    ).toThrow(/did not mention "Wout"/);
    expect(() =>
      asAsked(edits, 'xlsx', CREW, 'Wout is late now and has no keys'),
    ).not.toThrow();
  });
  const TEXT = [
    '1 [Heading 1] Camp',
    '2 We swam a lot. The rain came on Friday. Everyone had fun.',
    '3 Breakfast is at 8:00 and dinner at 18:30. On Friday dinner is at 17:00.',
  ];
  it('takes out one sentence', () => {
    expect(
      asAsked(
        [{action: 'delete_paragraph', paragraph: 2}],
        'docx',
        TEXT,
        'delete the sentence about the rain',
      ),
    ).toEqual([
      {
        action: 'replace_text',
        find: 'The rain came on Friday.',
        replace: '',
      },
    ]);
  });
  it('keeps the times beside the one that changes', () => {
    const said = 'on friday we eat at 16:30';
    expect(() =>
      asAsked(
        [
          {
            action: 'set_paragraph',
            paragraph: 3,
            text: 'On Friday dinner is at 16:30.',
          },
        ],
        'docx',
        TEXT,
        said,
      ),
    ).toThrow();
    expect(
      asAsked(
        [
          {
            action: 'replace_text',
            paragraph: 3,
            text: 'On Friday dinner is at 17:00.',
            replace: 'On Friday dinner is at 16:30.',
          },
        ],
        'docx',
        TEXT,
        said,
      ),
    ).toEqual([
      {
        action: 'replace_text',
        find: 'On Friday dinner is at 17:00.',
        replace: 'On Friday dinner is at 16:30.',
      },
    ]);
  });
  it('puts lines under the title of a slide', () => {
    expect(
      asAsked(
        [
          {
            action: 'replace_text',
            find: '# The end',
            replace: '# The end\\n\\nAny questions',
          },
        ],
        'pptx',
        ['slide 1: Camp', 'slide 2: The end'],
        'and write any questions under it',
      ),
    ).toEqual([{action: 'add_bullet', slide: 2, text: 'Any questions'}]);
  });
});

describe('what the 8 GB model writes', () => {
  const SHOP = [
    'Sheet "Shop"',
    'A1=Item  B1=Shelf  C1=Pieces  D1=Price',
    'A2=Bowls  B2=4  C2=30  D2=6',
    'A3=Cups  B3=7  C3=12  D3=3',
  ];
  it.each(['A3=Cups', 'Cups  B3=7  C3=12', '| Cups | 7 | 12'])(
    'a row written as %s',
    row =>
      expect(
        asAsked([{action: 'delete_row', row}], 'xlsx', SHOP, 'remove the cups'),
      ).toEqual([{action: 'delete_row', row: 'Cups'}]),
  );
  it('takes what was sold off the stock, and only off the stock', () => {
    const run = (column: string) =>
      asAsked(
        [{action: 'set_cell', row: 'Bowls', column, value: 8}],
        'xlsx',
        SHOP,
        'we sold 8 bowls',
      )[0];
    expect(run('Pieces')).toMatchObject({value: 22});
    expect(run('Price')).toMatchObject({value: 8});
  });
  it('asks for a figure the user gave and the new row lacks', () =>
    expect(() =>
      asAsked(
        [{action: 'add_row', values: {Item: 'Jugs', Pieces: 5, Price: 9}}],
        'xlsx',
        SHOP,
        'new: 5 jugs on shelf 2, 9 euros',
      ),
    ).toThrow(/also gave 2/));

  const DECK = [
    'slide 1: Fair',
    'slide 2: Place',
    '  - Town hall',
    '  - Parking behind the school',
  ];
  it('does not wipe the other points of a slide', () => {
    const edit = {action: 'set_text', slide: 2, text: '# Place\nSports centre'};
    expect(
      asAsked(
        [edit],
        'pptx',
        DECK,
        'the town hall is full, we go to the sports centre',
      ),
    ).toEqual([
      {
        action: 'replace_text',
        slide: 2,
        find: 'Town hall',
        replace: 'Sports centre',
      },
    ]);
    expect(() => asAsked([edit], 'pptx', DECK, 'we meet elsewhere')).toThrow(
      /would take "Town hall" and "Parking/,
    );
  });

  const DOC = [
    '1 [Heading 1] Camp',
    '2 Bring 40 euros for food. The bus leaves at 9:00.',
    '3 You can cancel with one week notice.',
  ];
  it('out with the old line and in with the new is one change', () =>
    expect(
      asAsked(
        [
          {action: 'delete_paragraph', paragraph: 3},
          {
            action: 'add_paragraph',
            text: 'You can cancel with two weeks notice.',
          },
        ],
        'docx',
        DOC,
        'notice is two weeks',
      ),
    ).toEqual([
      {
        action: 'set_paragraph',
        paragraph: 3,
        text: 'You can cancel with two weeks notice.',
      },
    ]));
  it('takes one sentence of two', () => {
    const run = (said: string) =>
      asAsked([{action: 'delete_paragraph', paragraph: 2}], 'docx', DOC, said);
    expect(run('the food is gone, they eat at home')).toEqual([
      {
        action: 'replace_text',
        find: 'Bring 40 euros for food.',
        replace: '',
      },
    ]);
  });
});

describe('what the twelfth set taught', () => {
  const KIT = [
    'Sheet "Kit"',
    'A1=Thing  B1=Number  C1=Fee',
    'A2=Tents  B2=3  C2=12',
    'A3=Ropes  B3=9  C3=2',
  ];
  it('a new row has every figure the user gave', () => {
    const run = (values: object, more: object[] = []) =>
      asAsked(
        [{action: 'add_row', values}, ...more],
        'xlsx',
        KIT,
        'we got 4 stoves, the fee is 7',
      );
    expect(() => run({Thing: 'Stoves', Fee: 7})).toThrow(/also gave 4/);
    const row = {Thing: 'Stoves', Number: 4, Fee: 7};
    expect(
      run(row, [
        {action: 'add_row', values: row},
        {action: 'delete_row', row: 3},
      ]),
    ).toHaveLength(1);
  });
  it('finds the line by its words when the number is wrong', () =>
    expect(
      asAsked(
        [
          {
            action: 'delete_paragraph',
            paragraph: 1,
            text: 'Call Ann for a tent.',
          },
        ],
        'docx',
        ['1 [Heading 1] Kit', '2 We have tents.', '3 Call Ann for a tent.'],
        'remove the line about Ann',
      ),
    ).toEqual([{action: 'delete_paragraph', paragraph: 3}]));
  it('keeps the slide of a point that changes', () =>
    expect(
      asAsked(
        [
          {
            action: 'replace_text',
            slide: 2,
            find: 'Order 20 ropes',
            replace: 'Order 30 ropes',
          },
          {action: 'delete_slide', slide: 2},
        ],
        'pptx',
        ['slide 1: Trip', 'slide 2: To do', '  - Order 20 ropes'],
        'cut it down to 30 ropes',
      ),
    ).toHaveLength(1));
  it('a figure alone tells something', () =>
    expect(tells('30 ropes')).toBe(true));
});

describe('what the thirteenth set taught', () => {
  const CLUB = [
    '1 [Heading 1] Chess club',
    '2 We play on Friday with Anton, Birgit and Carla. The club is in Ghent.',
    '3 We sell old boards. We also lend clocks to schools.',
    '4 [bullet] Buy new clocks in March',
  ];
  const run = (edit: object, said: string) =>
    asAsked([edit], 'docx', CLUB, said);
  const set = (text: string) => ({action: 'set_paragraph', paragraph: 2, text});
  it('keeps the names nobody spoke of, and takes the new one', () => {
    const said = 'Anton left and Dora came';
    const tail = ' The club is in Ghent.';
    expect(() =>
      run(set('We play on Friday with Dora and Birgit.' + tail), said),
    ).toThrow(/loses Carla/);
    expect(() =>
      run(set('We play on Friday with Birgit and Carla.' + tail), said),
    ).toThrow(/spoke of Dora/);
    expect(() =>
      run(set('We play on Friday with Dora, Birgit and Carla.' + tail), said),
    ).not.toThrow();
  });
  it('takes out the one sentence that is meant', () =>
    expect(
      run(
        {action: 'delete_paragraph', paragraph: 3},
        'we stopped selling boards, take it out',
      ),
    ).toEqual([
      {action: 'replace_text', find: 'We sell old boards.', replace: ''},
    ]));
  it('"drop the clocks" is the line about them', () => {
    expect(
      run(
        {action: 'replace_text', find: 'Buy new', replace: 'Drop the'},
        'drop the March',
      ),
    ).toEqual([{action: 'delete_paragraph', paragraph: 4}]);
  });
  it('a new part gets a heading', () =>
    expect(
      run(
        {action: 'add_paragraph', text: 'Wear black shoes.'},
        'add a part about the dress code: black shoes',
      ),
    ).toEqual([
      {
        action: 'add_section',
        heading: 'Dress code',
        text: 'Wear black shoes.',
      },
    ]));
  const MARKS = [
    'Sheet "S"',
    'A1=Who  B1=Oral  C1=Written',
    'A2=Ada  B2=8  C2=6',
  ];
  it.each([
    {action: 'add_column', header: 'Average', formula: '={Oral}+{Written}'},
    {action: 'add_column', header: 'Average', formula: '=[Oral]+=[Written]/2'},
    {action: 'add_column', header: 'Average', formula: '=B2+C2/2'},
  ])('an average is divided: %j', edit =>
    expect(
      asAsked([edit], 'xlsx', MARKS, 'add the average of both'),
    ).toMatchObject([{formula: '=({Oral}+{Written})/2'}]),
  );
  it.each([
    ['i was so tired yesterday', false],
    ['helmets too', true],
  ])('%s', (said, news) => expect(tells(said)).toBe(news));
  it('translate to Italian', () =>
    expect(ordersChange('translate to italian please', false)).toBe(true));
});

describe('asking to have something as a file', () => {
  it.each([
    'Can I have this as a PDF?',
    'can i get a pdf of this',
    'Is there a way to get this as a PDF?',
    'Do you have this as a PDF?',
    'Can I have the letter in Word format?',
    'Turn this into a Word handout',
    'Kann ich das als PDF haben?',
    '¿Me lo puedes dar en PDF?',
    'Je peux avoir ça en PDF ?',
    'Kan ik dit als pdf krijgen?',
  ])('%s', said => {
    expect(asksForFile(said)).toBe(true);
    expect(ordersFile(said)).toBe(true);
  });
  it.each([
    'Can I open a PDF on my phone?',
    'Can I get Excel on my phone?',
    'Can I get help in Excel?',
    'Can I have a word with you?',
    'Can I have the total in the PDF?',
    'Is it possible to print a PDF?',
    'Can you read PDF files?',
  ])('not: %s', said => {
    expect(asksForFile(said)).toBe(false);
    expect(ordersFile(said)).toBe(false);
  });
});

describe('what the fourteenth set taught', () => {
  const BILLS = [
    'Sheet "S"',
    'A1=Bill  B1=Month  C1=Cost  D1=Paid',
    'A2=Gas  B2=May  C2=20  D2=no',
    'A3=Phone  B3=May  C3=15  D3=no',
    'A4=Gas  B4=June  C4=22  D4=no',
  ];
  const sheet = (edits: object[], said: string) =>
    asAsked(edits, 'xlsx', BILLS, said);
  it.each(['Gas June', 'June Gas', 'Gas (June)', 'Gas'])(
    'finds the row "%s"',
    row =>
      expect(
        sheet(
          [{action: 'set_cell', column: 'Cost', row, value: 25}],
          'change the gas bill of June to 25',
        ),
      ).toMatchObject([{row: 4, value: 25}]),
  );
  it('leaves a row alone that nobody spoke of', () =>
    expect(
      sheet(
        [
          {action: 'set_cell', column: 'Paid', row: 'Phone', value: 'yes'},
          {action: 'delete_row', row: 4},
        ],
        'the phone bill is paid',
      ),
    ).toHaveLength(1));
  it('renames the cell, not the header above it', () =>
    expect(
      sheet(
        [{action: 'rename_column', column: 'Bill', header: 'Mobile'}],
        'rename phone to mobile',
      ),
    ).toMatchObject([{action: 'set_cell', cell: 'A3'}]));

  const DECK = [
    'slide 1: Bees',
    'slide 2: Work',
    '  - They fly',
    '  - They dance',
  ];
  const deck = (edits: object[], said: string) =>
    asAsked(edits, 'pptx', DECK, said);
  it('puts translated lines where they belong', () => {
    const said = 'Translate the slides into Dutch';
    const wanted = [
      {action: 'set_title', slide: 1, text: 'Bijen'},
      {action: 'set_title', slide: 2, text: 'Werk'},
      {
        action: 'replace_text',
        slide: 2,
        find: 'They fly',
        replace: 'Ze vliegen',
      },
      {
        action: 'replace_text',
        slide: 2,
        find: 'They dance',
        replace: 'Ze dansen',
      },
    ];
    expect(
      deck(
        [
          {
            action: 'rewrite',
            text: '# Bijen\n\n# Werk\n- Ze vliegen\n- Ze dansen',
          },
        ],
        said,
      ),
    ).toEqual(wanted);
    expect(
      deck(
        [
          {action: 'set_text', slide: 1, text: 'Bijen\nWerk'},
          {action: 'set_text', slide: 2, text: 'Ze vliegen\nZe dansen'},
        ],
        said,
      ),
    ).toEqual(wanted);
    expect(() =>
      deck(
        [
          {
            action: 'replace_text',
            slide: 2,
            find: 'They fly',
            replace: 'Ze vliegen',
          },
        ],
        said,
      ),
    ).toThrow(/exactly these 4 lines/);
  });
  it('names the slide of the line that changes', () =>
    expect(
      deck(
        [{action: 'replace_text', find: 'They fly', replace: 'Jobs', slide: 2}],
        'And call that slide Jobs.',
      ),
    ).toEqual([{action: 'set_title', slide: 2, text: 'Jobs'}]));

  const NOTE = [
    '1 [Heading 1] Pool rules',
    '2 Please ask Fatima for the key before you go into the water.',
    '3 You should always take a shower before you swim in the pool.',
    '4 Children may only swim when a parent is there with them.',
  ];
  const note = (text: string, said: string) =>
    asAsked([{action: 'rewrite', text}], 'docx', NOTE, said);
  const whole = NOTE.map(line => line.replace(/^\d+ (?:\[[^\]]*\] )?/, ''));
  it('sends back a text that is not shorter, or not translated', () => {
    expect(() => note(whole.join('\n'), 'make the document shorter')).toThrow(
      /as long as/,
    );
    expect(() => note(whole.join('\n'), 'translate this into German')).toThrow(
      /old language/,
    );
  });
  it('keeps the names, and no line numbers', () => {
    expect(() =>
      note(
        'Pool rules\nGet the key.\nShower.\nSwim with a parent.',
        'make the document shorter',
      ),
    ).toThrow(/Fatima/);
    expect(
      note(
        '1. Pool rules\n2. Ask Fatima for the key.\n3. Shower first.\n4. Children swim with a parent.',
        'make the document shorter',
      ),
    ).toMatchObject([
      {
        text: 'Pool rules\nAsk Fatima for the key.\nShower first.\nChildren swim with a parent.',
      },
    ]);
  });
});

describe('what the fifteenth set taught', () => {
  it.each([
    'That sounds delicious!',
    "it's perfect",
    'This is so useful',
    'Thanks, well done',
  ])('no edit for a compliment: %s', said => expect(tells(said)).toBe(false));
  const WEEKS = [
    'Sheet "S"',
    'A1=Who  B1=Week  C1=Hours',
    'A2=Ines  B2=10  C2=38',
    'A3=Omar  B3=10  C3=24',
    'A4=Ines  B4=11  C4=32',
  ];
  const sheet = (edits: object[], said: string) =>
    asAsked(edits, 'xlsx', WEEKS, said);
  it('the week in the message picks the row', () =>
    expect(
      sheet(
        [{action: 'set_cell', column: 'Hours', row: 'Ines 10', value: 35}],
        'Ines worked 35 hours in week 11',
      ),
    ).toMatchObject([{row: 4, value: 35}]));
  it('only the cells that change count', () =>
    expect(
      sheet(
        [
          {action: 'set_cell', column: 'A', row: '2', value: 'Ines'},
          {action: 'set_cell', column: 'A', row: '3', value: 'Omar'},
          {action: 'set_cell', column: 'C', row: '3', value: 30},
        ],
        'Omar worked 30 hours',
      ),
    ).toMatchObject([{column: 'C', value: 30}]));
  it('a slide gets the points from the message', () =>
    expect(
      asAsked(
        [{action: 'add_slide', title: 'Crew'}],
        'pptx',
        ['slide 1: Trip', 'slide 2: Costs', '  - Boat 40 euros'],
        'Add a slide called Crew with Ines, Omar and the dog',
      ),
    ).toMatchObject([{bullets: ['Ines', 'Omar', 'The dog']}]));
  it('a list sent back with one point more adds that point there', () =>
    expect(
      asAsked(
        [{action: 'add_bullets', items: ['2 eggs', 'Milk', 'Pinch of salt']}],
        'docx',
        [
          '1 [Heading 1] Pancakes',
          '2 [Heading 2] You need',
          '3 [bullet] 2 eggs',
          '4 [bullet] Milk',
          '5 [Heading 2] Steps',
          '6 Mix it all and fry it.',
        ],
        'add a pinch of salt to the ingredients',
      ),
    ).toMatchObject([{items: ['Pinch of salt'], after: 4}]));
});

it('knows when a message only points at something', () => {
  for (const text of [
    'Put the items in an Excel file',
    'Turn this into slides',
    'Can you convert my notes to a PDF?',
    'make it a word document please',
    'Can I have this as a PDF?',
  ]) {
    expect(pointsAtSomething(text)).toBe(true);
  }
  for (const text of [
    'Make a PowerPoint about bees',
    'Put the items milk, eggs and bread in an Excel file',
    'Put the items I need for camping in an Excel file',
    'Write the history of Ghent as a PDF',
    'Make the data sheet for a 5 kg kiln as a PDF',
  ]) {
    expect(pointsAtSomething(text)).toBe(false);
  }
});

it('knows an answer that only asks back', () => {
  expect(onlyAsksBack('Please provide the text you want me to shorten.')).toBe(
    true,
  );
  expect(onlyAsksBack('Which text do you mean?')).toBe(true);
  expect(
    onlyAsksBack(
      'To make something shorter, please provide the text you want me to shorten.',
    ),
  ).toBe(true);
  expect(onlyAsksBack(undefined)).toBe(true);
  expect(
    onlyAsksBack('You need to give me something to make shorter first.'),
  ).toBe(true);
  expect(
    onlyAsksBack(
      '1. Keep a regular schedule.\n2. Keep the room dark.\n3. No screens before bed.',
    ),
  ).toBe(false);
});
