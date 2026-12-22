import * as fs from 'fs';
import * as path from 'path';

import {createFile, CreateError, type CreateFormat} from '../create';
import {readNumber} from '../create/amounts';
import {settle} from '../create/totals';
import {totalsIn} from '../create/totals';
import {
  cellOf,
  doesNotAddUp,
  hasPlaceholders,
  sheetsOf,
  totalOf,
  wrongTotal,
} from '../create/xlsx';
import {slidesOf} from '../create/pptx';
import {editOffice, outlineOffice} from '../edit';

// The phone has no Node: PptxGenJS must take its browser path here too.
const node = process.versions.node;
beforeAll(() => {
  Object.defineProperty(process.versions, 'node', {value: undefined});
});
afterAll(() => {
  Object.defineProperty(process.versions, 'node', {value: node});
});

const OUT = process.env.ANTICHAT_CREATE_OUT;
const make = async (name: string, content: string) => {
  const format = name.split('.').pop() as CreateFormat;
  const bytes = await createFile(content, {
    format,
    title: name.replace(/\.\w+$/, ''),
    paper: 'A4',
    printPdf: async html => new TextEncoder().encode(html),
  });
  if (OUT) {
    fs.mkdirSync(OUT, {recursive: true});
    fs.writeFileSync(path.join(OUT, name.replace(/\.pdf$/, '.html')), bytes);
  }
  return bytes;
};

const REPORT = `# Quarterly report: Harbour café

Sales grew **12%** in the third quarter, mostly from the *new* breakfast menu. See [our site](https://example.com).

## What went well

- Breakfast sales doubled
- Staff turnover fell
  - Two new hires
  - One return
- \`POS\` outage fixed

## Numbers

| Month | Revenue | Change |
|-------|--------:|:------:|
| July | €12,400 | +4% |
| August | €13,900 | +12% |
| September | €15,100 | +9% |

## Next steps

1. Renew the lease
2. Hire a baker
3. Plan the winter menu

> "Best coffee in the harbour." Local paper

---

### مرحبا

هذا تقرير قصير باللغة العربية.

### 中文

这是一个简短的中文段落。
`;

const DECK = `# Winter menu plan
A pitch to the team

## Why change
- Guests ask for warm food
- Costs of salad **double** in winter
  - Tomatoes most of all
- We have the ovens

## Costs
| Dish | Cost | Price |
|---|---:|---:|
| Soup | €1.80 | €7.50 |
| Stew | €3.20 | €12.00 |

Notes: mention the supplier deal.

## Next steps
1. Taste test on Friday
2. Print the menus
`;

const SHEET = `## Budget
| Item | Qty | Unit price | Total | Due | Share |
|---|---|---|---|---|---|
| Chairs | 12 | €45.00 | =B2*C2 | 2026-02-01 | 25% |
| Tables | 4 | €180.50 | =B3*C3 | 2026-02-15 | 60% |
| Lamps | 10 | €1,020.00 | =B4*C4 | 2026-03-01 | 15% |
| Total | | | =SUM(D2:D4) | | |

## Contacts
| Name | Phone |
|---|---|
| Ana | 0612345678 |
| Ben & Co <x> | +31 20 123 |
`;

it('writes a Word file that can be read and edited', async () => {
  const bytes = await make('report.docx', REPORT);
  const lines = outlineOffice(bytes, 'docx');
  expect(lines[0]).toBe('1 [Heading 1] Quarterly report: Harbour café');
  expect(lines).toContain('table 1 row 2: July | €12,400 | +4%');
  expect(lines.join('\n')).toContain('[bullet] Breakfast sales doubled');
  const {changes} = editOffice(bytes, 'docx', {
    op: 'append_heading',
    text: 'Outlook',
    level: 2,
  });
  expect(changes).toEqual(['added "Outlook"']);
});

it('writes slides in real placeholders', async () => {
  const bytes = await make('deck.pptx', DECK);
  const lines = outlineOffice(bytes, 'pptx');
  expect(lines.filter(line => line.startsWith('slide'))).toEqual([
    'slide 1: Winter menu plan',
    'slide 2: Why change',
    'slide 3: Costs',
    'slide 4: Next steps',
  ]);
  const {changes} = editOffice(bytes, 'pptx', [
    {op: 'add_bullet', slide: 2, text: 'Less waste'},
    {op: 'add_slide', title: 'Questions?'},
  ]);
  expect(changes).toEqual([
    'slide 2: added "Less waste"',
    'slide 5 title: added "Questions?"',
  ]);
});

it('understands decks however a model heads its slides', () => {
  const titles = (text: string) => slidesOf(text).map(slide => slide.title);
  expect(titles('# A\n- x\n\n# B\n- y')).toEqual(['A', 'B']);
  expect(titles('## Slide 1: A\n- x\n\n## Slide 2: B\n- y')).toEqual([
    'A',
    'B',
  ]);
  expect(titles('- x\n- y')).toEqual(['']);
  expect(slidesOf(`## Long\n${'- x\n'.repeat(19)}`)).toHaveLength(3);
});

it('writes a workbook with values, formats and worked-out formulas', async () => {
  const bytes = await make('budget.xlsx', SHEET);
  const lines = outlineOffice(bytes, 'xlsx');
  expect(lines[0]).toBe('sheet "Budget": rows 1 to 5, columns A to F');
  expect(lines).toContain('sheet "Contacts": rows 1 to 3, columns A to B');
  const xml = require('fflate').strFromU8(
    require('fflate').unzipSync(bytes)['xl/worksheets/sheet1.xml'],
  );
  expect(xml).toMatch(/<c r="D5"[^>]*><f>SUM\(D2:D4\)<\/f><v>11462<\/v>/);
  // A changed figure changes the total stored beside it.
  const edited = editOffice(bytes, 'xlsx', {
    op: 'set_cell',
    cell: 'B2',
    value: 10,
  });
  expect(
    require('fflate').strFromU8(
      require('fflate').unzipSync(edited.bytes)['xl/worksheets/sheet1.xml'],
    ),
  ).toMatch(/<f>SUM\(D2:D4\)<\/f><v>11372<\/v>/);
});

it('reads figures the way people write them', () => {
  expect(readNumber('1,234.5')).toBe(1234.5);
  expect(readNumber('1.234,50')).toBe(1234.5);
  expect(readNumber('12,50')).toBe(12.5);
  expect(readNumber('0612345678')).toBeNull();
  expect(readNumber('1.2.3')).toBeNull();
  expect(cellOf('-€20')).toMatchObject({value: -20});
  expect(cellOf('12 %')).toMatchObject({value: 0.12, format: 'percent'});
  expect(cellOf('2026-02-31')).toMatchObject({value: '2026-02-31'});
  expect(cellOf('+31 20 123')).toMatchObject({format: 'text'});
});

it('takes CSV, and says so when there is no table', async () => {
  expect(sheetsOf('a,b\n1,"x, y"')[0].rows).toEqual([
    ['a', 'b'],
    ['1', 'x, y'],
  ]);
  expect(sheetsOf('```csv\na;b\n1;2\n```')[0].rows).toEqual([
    ['a', 'b'],
    ['1', '2'],
  ]);
  await expect(make('x.xlsx', 'Just a sentence.')).rejects.toThrow(CreateError);
  expect(
    new TextDecoder().decode(await make('list.csv', SHEET)).split('\r\n')[1],
  ).toContain('Chairs');
});

it('prints a page without anything from outside', async () => {
  const html = new TextDecoder().decode(
    await make(
      'report.pdf',
      `${REPORT}\n<script>alert(1)</script>\n\n![x](https://evil.example/x.png)`,
    ),
  );
  expect(html).not.toContain('<script>');
  expect(html).not.toContain('<img');
  expect(html).toContain('dir="rtl"');
});

it('keeps the lines of an entry and gives the document one title', () => {
  const {levelled, parseMarkdown, textOf} =
    require('../create/ast') as typeof import('../create/ast');
  const blocks = levelled(
    parseMarkdown(
      '## Ana Lima\n\n### Education\n**Porto University** | 2024\n*BSc Accounting*\n\n### Skills\nExcel',
    ),
  );
  expect(
    blocks.map(b => ('runs' in b ? [b.type, textOf(b.runs)] : [b.type])),
  ).toEqual([
    ['heading', 'Ana Lima'],
    ['heading', 'Education'],
    ['paragraph', 'Porto University | 2024\nBSc Accounting'],
    ['heading', 'Skills'],
    ['paragraph', 'Excel'],
  ]);
  expect(blocks.flatMap(b => (b.type === 'heading' ? [b.level] : []))).toEqual([
    1, 2, 2,
  ]);
  const wrapped =
    'This paragraph was wrapped by hand at a fixed width of columns,\nso its line breaks mean nothing and the text should simply flow\non as one paragraph.';
  const [only] = parseMarkdown(wrapped);
  expect('runs' in only && textOf(only.runs)).toBe(wrapped.replace(/\n/g, ' '));
});

it('turns section titles written in bold into headings', () => {
  const {levelled, parseMarkdown, textOf} =
    require('../create/ast') as typeof import('../create/ast');
  const shape = (text: string) =>
    levelled(parseMarkdown(text)).map(b =>
      'runs' in b
        ? `${b.type === 'heading' ? b.level : 'p'} ${textOf(b.runs)}`
        : b.type,
    );
  expect(
    shape(
      '## CV\n\n**Contact:**\nPorto\n\n**Experience**\n**Intern** | Acme\n\n**Skills**\n- Excel',
    ),
  ).toEqual([
    '1 CV',
    '2 Contact',
    'p Porto',
    '2 Experience',
    'p Intern | Acme',
    '2 Skills',
    'list',
  ]);
  // One bold line is emphasis, and so is a bold word in a sentence.
  expect(shape('# A\n\n**Please read**\n\n**Note** the time.')).toEqual([
    '1 A',
    'p Please read',
    'p Note the time.',
  ]);
});

it.each([
  'Ana Lima - Junior Accountant\n\n[... CV Content Here ...]',
  '# Lease\n\n[Rest of the text continues here]',
  '# Lease\n\n[… same as before …]',
])('refuses a stand-in for the text: %s', async content => {
  const options = {format: 'docx', title: 'x', paper: 'A4'} as never;
  await expect(createFile(content, options)).rejects.toThrow('real, whole');
});

it('takes placeholders for names and dates', async () => {
  const options = {format: 'docx', title: 'x', paper: 'A4'} as never;
  await expect(
    createFile('Dear [name],\n\n[your address] … see you [date].', options),
  ).resolves.toBeDefined();
});

describe('sums in a table', () => {
  const table = (text: string) =>
    text
      .trim()
      .split('\n')
      .map(line => line.split('|').map(cell => cell.trim()));
  const column = (rows: string[][], c: number) => rows.map(row => row[c]);

  it('adds up what the model typed wrong, and counts nothing twice', () => {
    const rows = table(`
      Category | Day 1 | Day 2 | Total
      Hotel | 180 | 180 | =SUM(B2:C2)
      Food | 120 | 130 | =SUM(B3:C3)
      Daily Total | 580 | 640 | =SUM(B4:C4)
      Grand Total | | | =SUM(D2:D4)`);
    const sheet = settle(rows, 'formula');
    expect(column(sheet, 1)[3]).toBe('=SUM(B2:B3)');
    expect(column(sheet, 2)[3]).toBe('=SUM(C2:C3)');
    expect(sheet[3][3]).toBe('=SUM(B4:C4)');
    expect(sheet[4][3]).toBe('=SUM(D2:D3)');
  });

  it('works out an invoice in its own style', () => {
    const rows = table(`
      Item | Qty | Unit price | Amount
      Design | 12 | €85.00 | €1,020.00
      Hosting | 3 | €15.50 | €45.50
      Subtotal | | | €1,100.00
      VAT | | | €223.97
      Total | | | €1,300.00`);
    expect(column(settle(rows, 'figure'), 3)).toEqual([
      'Amount',
      '€1,020.00',
      '€46.50',
      '€1,066.50',
      '€223.97',
      '€1,290.47',
    ]);
    expect(column(settle(rows, 'formula'), 3)).toEqual([
      'Amount',
      '=B2*C2',
      '=B3*C3',
      '=SUM(D2:D3)',
      '€223.97',
      '=SUM(D2:D3,D5)',
    ]);
  });

  it('keeps sections apart', () => {
    const rows = table(`
      Item | Amount
      Rent | 900
      Power | 60
      Total housing | 960
      Food | 300
      Bus | 40
      Total living | 350
      Total | 1310`);
    expect(column(settle(rows, 'formula'), 1)).toEqual([
      'Amount',
      '900',
      '60',
      '=SUM(B2:B3)',
      '300',
      '40',
      '=SUM(B5:B6)',
      '=SUM(B2:B3,B5:B6)',
    ]);
  });

  it('leaves what is not a plain sum', () => {
    for (const text of [
      'Item | Amount\nWork | 100\nDiscount | 10\nTotal | 90',
      'Item | Amount\nSalary | 3000\nRent | 900\nTotal | 2100',
      'Item | Unit price\nA | 10\nB | 20\nTotal | 45',
      'Year | Total\n2024 | 10\n2025 | 20\n2026 | 25',
      'Item | Share\nA | 60%\nB | 40%\nTotal | 100%',
    ]) {
      expect(settle(table(text), 'figure')).toEqual(table(text));
    }
  });
});

it('drops "Title:" from the titles of slides', () => {
  expect(
    slidesOf('## Title: Trees\n- a\n\n## Title: Water\n- b').map(s => s.title),
  ).toEqual(['Trees', 'Water']);
});

it('opens with a cover when the first slide is a title and a sentence', () => {
  const deck = slidesOf(
    '## Trees\nWhy we need them.\n\n## A\n- a\n\n## B\n- b',
  );
  expect(deck.map(s => [s.title, s.cover])).toEqual([
    ['Trees', true],
    ['A', false],
    ['B', false],
  ]);
  expect(deck[0].subtitle).toBe('Why we need them.');
});

it('leaves a second "---" line and a remark out of a sheet', () => {
  const table =
    '| Item | Price |\n| --- | --- |\n| --- | --- |\n| Tea | 2 |\n| Cake | 3 |\n| Note: the receipt shows another total than the sum of its lines. | |';
  expect(sheetsOf(table)[0].rows).toEqual([
    ['Item', 'Price'],
    ['Tea', '2'],
    ['Cake', '3'],
  ]);
});

it('adds the total row that was asked for and left out', () => {
  const table = 'Fruit,Price,Year\nApple,1.5,2026\nMango,2.5,2026';
  expect(sheetsOf(table)[0].rows).toHaveLength(3);
  expect(sheetsOf(table, true)[0].rows[3]).toEqual([
    'Total',
    '=SUM(B2:B3)',
    '',
  ]);
  expect(sheetsOf(`${table}\nTotal,4,`, true)[0].rows).toHaveLength(4);
});

describe('commas inside amounts', () => {
  const rows = (text: string) => sheetsOf(text)[0].rows;
  it('puts an amount back together', () => {
    expect(rows('Item,Price\nFlat White,7,80 €\nJuice,4,50 €')).toEqual([
      ['Item', 'Price'],
      ['Flat White', '7,80 €'],
      ['Juice', '4,50 €'],
    ]);
    expect(rows('Country,Area,Capital\nCanada,9,984,670,Ottawa')[1]).toEqual([
      'Canada',
      '9,984,670',
      'Ottawa',
    ]);
    expect(rows('Item,Qty,Price\nCoffee,2,7,80 €')[1]).toEqual([
      'Coffee',
      '2',
      '7,80 €',
    ]);
  });
  it('asks again when a row can be read in two ways, or in none', () => {
    expect(() => rows('Item,Net,Gross\nCoffee,12,50,10')).toThrow(/Markdown/);
    expect(() => rows('Name,City\nBakery, bread and more,Rome')).toThrow(
      /Markdown/,
    );
  });
});

it('sees a total that is not the sum of its rows', () => {
  const receipt = (first: string) =>
    `Item,Price\n${first}Flat White,7,80 €\nCroissant,2,90 €\nJuice,4,50 €\nTotal,15,20 €`;
  expect(doesNotAddUp(receipt(''))).toBeNull();
  expect(doesNotAddUp(receipt('Flat White,7,80 €\n'))).toEqual({
    column: 'Price',
    sum: 23,
    total: 15.2,
  });
  expect(
    doesNotAddUp('Item,Price\nA,10\nB,20\nDiscount,5\nTotal,25'),
  ).toBeNull();
});

it('reads the printed total to compare with', () => {
  expect(
    totalsIn(
      'Café\n2 x Flat White   7,80 €\nTotal    15,20 €\nPaid by card 4471',
    ),
  ).toEqual([15.2]);
  expect(totalsIn('| Total: | $1,234.50 |')).toEqual([1234.5]);
  // As the phone reads a photo: no line breaks.
  expect(
    totalsIn(
      'Café Morgenrot Invoice no. 20417 • 24 Nov 2026, 09:42 2 x Flat White 7,80 € 1 × Orange juice 4,50 € Subtotal 12,30 € Total 15,20 € Paid by card ending 4471',
    ),
  ).toEqual([15.2]);
  expect(totalsIn('Total number of guests in 2024 was high')).toEqual([]);
  expect(
    totalOf('Item,Qty,Price,Total\nA,2,7.80€,15.60€\nTotal,Total,Total,23.00€'),
  ).toBe(23);
});

it('takes the prices of a receipt for what they are', () => {
  const rows = (text: string) =>
    sheetsOf(text, false, {totals: [15.2], items: false})[0].rows;
  const head = 'Item,Quantity,Price,Total\n';
  const right = [
    ['Flat White', '2', '3.90€', '=B2*C2'],
    ['Croissant', '1', '2.90€', '=B3*C3'],
    ['Juice', '1', '4.50€', '=B4*C4'],
  ];
  // Both as the models write them: the double price, and the right one.
  for (const amount of ['15.60€', '7.80€']) {
    expect(
      rows(
        `${head}Flat White,2,7.80€,${amount}\nCroissant,1,2.90€,2.90€\nJuice,1,4.50€,4.50€\nTotal,,,23.00€`,
      ).slice(1),
    ).toEqual([...right, ['Total', '', '', '=SUM(D2:D4)']]);
  }
  expect(
    rows(
      `${head}Flat White,2,3.90€,7.80€\nCroissant,1,2.90€,2.90€\nJuice,1,4.50€,4.50€`,
    ).slice(1),
  ).toEqual(right);
});

describe('the items of a receipt, as a small model writes them down', () => {
  const rows = (text: string, items = true) =>
    sheetsOf(text, false, {totals: [15.2], items})[0].rows;
  const right = [
    ['Item', 'Quantity', 'Price', 'Total'],
    ['Flat White', '2', '3.90', '=B2*C2'],
    ['Butter croissant', '1', '2.90', '=B3*C3'],
    ['Orange juice', '1', '4.50', '=B4*C4'],
    ['Total', '', '', '=SUM(D2:D4)'],
  ];

  it.each([
    'Item,Quantity,Price,Total,Paid By\n2x Flat White,2,7.80,15.60,Card ending 4471\n1 x Butter croissant,1,2.90,2.90,Card ending 4471\n1 x Orange juice,1,4.50,4.50,Card ending 4471\nTotal,1,,15.20,Card ending 4471\nWi-Fi password: sunrise-88,\n',
    'Item,Quantity,Price,Total,Paid By,Payment Method\n2x Flat White,2,7.80,15.20,Paid,Card ending 4471\n1 x Butter croissant,1,2.90,15.20,Paid,Card ending 4471\n1 x Orange juice,1,4.50,15.20,Paid,Card ending 4471\nTotal,1,15.20,15.20,Paid,Card ending 4471',
    'Item,Quantity,Price,Total,Paid By\nFlat White,2,7.80,15.60\nButter croissant,1,2.90,2.90\nOrange juice,1,4.50,4.50\nTotal,1,15.20,15.20\nPaid by card ending 4471\n\nSource: receipt.png (p. 1)\nInvoice no. 20417 · 24 Nov 2026, 09:42\nWi-Fi password: sunrise-88',
  ])('comes to the printed total %#', text => {
    expect(rows(text)).toEqual(right);
    expect(totalOf(text, {totals: [15.2], items: true})).toBe(15.2);
  });

  it('sees a wrong total with "Paid by" behind it', () => {
    const text =
      'Item,Price,Paid by\nA,10.00,Card\nB,2.00,Card\nC,3.00,Card\nTotal,15.00,Card';
    expect(totalOf(text, {totals: [15.2], items: false})).toBe(15);
  });

  it('keeps how it was paid when everything is asked for', () => {
    const text =
      'Item,Price\nA,10.00\nB,5.20\nTotal,15.20\nCard,4471\nSource: receipt.png (p. 1),';
    expect(rows(text, false)).toHaveLength(5);
  });
});

it('notices a total the model got wrong', () => {
  const table = (total: string) =>
    `| Fruit | Price |\n| --- | --- |\n| Apple | 0.50 |\n| Banana | 0.30 |\n| Cherry | 1.20 |\n| Mango | 2.50 |\n| Total | ${total} |`;
  expect(wrongTotal(table('6.50'))).toEqual({said: 6.5, right: 4.5});
  expect(wrongTotal(table('4.50'))).toBeNull();
});

it('sees values the model did not write', () => {
  const table = (price: string) => `Fruit,Price\nApple,${price}\nPear,2`;
  expect(hasPlaceholders(table('[Price]'))).toBe(true);
  expect(hasPlaceholders(table('$X.XX'))).toBe(true);
  expect(hasPlaceholders(table('1.50'))).toBe(false);
  expect(hasPlaceholders(table('X'))).toBe(false);
});

it('writes plain text without Markdown marks', () => {
  const {withoutMarks} = require('../create');
  expect(
    withoutMarks(
      '# Ana *Lima*\n\n- **Porto**, 2 * 3 * 4\n\n| A | B |\n| --- | --- |\n| 1 | x\\|y |',
    ),
  ).toBe('Ana Lima\n\n- Porto, 2 * 3 * 4\n\nA\tB\n1\tx|y');
});
