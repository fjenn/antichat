import {asAsked} from '../edit/asked';
import {asChanges, lostFigures, spread} from '../edit/changed';
import {ordersChange} from '../intent';

const LINES = [
  '1 [Heading 1] Lentil soup',
  '2 Serves 4 people.',
  '3 [Heading 2] Ingredients',
  '4 [bullet] 2 carrots',
  '5 [bullet] 1 onion',
  '6 [Heading 2] Steps',
  '7 Cook for 20 minutes at 180 degrees.',
  '8 Best wishes,',
  '9 Els and Tom',
];
const TEXT = LINES.map(line => line.replace(/^\d+ (\[[^\]]*\] )?/, ''));
const whole = (from: string, to: string) => TEXT.join('\n').replace(from, to);

it('makes only the change of a text sent back whole', () => {
  expect(asChanges(whole('Lentil', 'Red lentil'), LINES, false)).toEqual([
    {action: 'set_paragraph', paragraph: 1, text: 'Red lentil soup'},
  ]);
  expect(
    asChanges(whole('1 onion', '1 onion\n- 3 cloves of garlic'), LINES, false),
  ).toEqual([{action: 'add_bullets', after: 5, items: ['3 cloves of garlic']}]);
  expect(
    asChanges(LINES.join('\n').replace('1 onion', '2 onions'), LINES, false),
  ).toEqual([{action: 'set_paragraph', paragraph: 5, text: '2 onions'}]);
});

it('never drops a line nobody asked to remove', () => {
  expect(asChanges(whole('1 onion\n', ''), LINES, false)).toBeNull();
  expect(asChanges(whole('1 onion\n', ''), LINES, true)).toEqual([
    {action: 'delete_paragraph', paragraph: 5},
  ]);
  expect(asChanges('Another text.\nAltogether.', LINES, true)).toBeNull();
  expect(asChanges(TEXT.join('\n'), LINES, false)).toBeNull();
  expect(
    asChanges(whole('Lentil', 'Pea'), [...LINES, '… not shown'], false),
  ).toBeNull();
});

it('changes the next line instead of writing it twice', () => {
  expect(spread(8, 'Best wishes,\nEls, Tom and Noor', LINES)).toEqual([
    {action: 'set_paragraph', paragraph: 8, text: 'Best wishes,'},
    {action: 'set_paragraph', paragraph: 9, text: 'Els, Tom and Noor'},
  ]);
  expect(spread(7, 'Cook for 20 minutes.\nServe hot.', LINES)).toBeNull();
});

it('keeps the figures of a reworded text', () => {
  expect(
    lostFigures('12 July at 16:00, 2,400 euros', '12 juli, 2.400 euro'),
  ).toEqual(['16:00']);
  const edits = [
    {action: 'set_paragraph', paragraph: 7, text: 'Let it simmer gently.'},
  ];
  const said = 'make the steps more formal';
  expect(() => asAsked(edits, 'docx', LINES, said)).toThrow(
    /leaves out 20, 180/,
  );
  expect(asAsked(edits, 'docx', LINES, said, true)).toEqual(edits);
});

it('removes nothing when the file has no such thing, whatever the format', () => {
  expect(() =>
    asAsked(
      [{action: 'add_paragraph', after: 5, text: 'No salt.'}],
      'docx',
      LINES,
      'remove the salt',
    ),
  ).toThrow(/"salt"/);
  const deck = ['slide 1: Canal', 'slide 2: Done', '  - Signage'];
  expect(() =>
    asAsked(
      [{action: 'delete_slide', slide: 2}],
      'pptx',
      deck,
      'delete the slide about staffing',
    ),
  ).toThrow(/"staffing"/);
  expect(() =>
    asAsked(
      [{action: 'delete_slide', slide: 2}],
      'pptx',
      deck,
      'delete the slide about signage',
    ),
  ).not.toThrow();
});

it('leaves the signature when the last section goes', () => {
  const lines = [
    '1 [Heading 1] Offer',
    '2 [Heading 2] Guarantee',
    '3 The lawn is guaranteed for one year if it is watered.',
    '4 Jonas Weber / Weber Gardens',
  ];
  const gone = asAsked(
    [
      {action: 'delete_paragraph', paragraph: 2},
      {action: 'delete_paragraph', paragraph: 3},
    ],
    'docx',
    lines,
    'remove the guarantee section',
  );
  expect(gone.map(edit => (edit as {paragraph: number}).paragraph)).toEqual([
    2, 3,
  ]);
});

it.each([
  ['there are 28 bellows', true],
  ['start an hour earlier', true],
  ['we start on 10 April, not 3 April', true],
  ['vertaal de uitnodiging naar het Nederlands', true],
  ['translate the second sentence for me', false],
  ['are there 28 bellows?', false],
  ['what should be on page 2?', false],
  ['thanks, looks good', false],
  ['list my duties', false],
])('%s: an order is %s', (said, order) => {
  expect(ordersChange(said, false)).toBe(order);
});
