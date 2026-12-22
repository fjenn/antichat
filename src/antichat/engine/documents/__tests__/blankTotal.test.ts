import {likeReceipt, settle} from '../create/totals';

const receipt = {totals: [15.2], items: true};
const bought = [
  ['Item', 'Quantity', 'Price'],
  ['Flat White', '2', '7.8'],
  ['Butter croissant', '1', '2.9'],
  ['Orange juice', '1', '4.5'],
];

it('fills in the total a model left empty, when it is the printed one', () => {
  const total = (rows: string[][], totals = [15.2]) =>
    likeReceipt(rows, {...receipt, totals}).at(-1);
  expect(total([...bought, ['Total', '', '']])).toEqual(['Total', '', '15.20']);
  // Shorter, or with the figure in a column of its own.
  expect(total([...bought, ['Total']])).toEqual(['Total', '', '15.20']);
  expect(total([...bought, ['Total', '', ''], ['Wi-Fi', 'x', '']])).toEqual([
    'Total',
    '',
    '15.20',
  ]);
  // Something was read wrong: no made-up total.
  expect(total([...bought, ['Total', '', '']], [99])).toEqual([
    'Total',
    '',
    '',
  ]);
});

it('adds up an empty total in any other table, but no empty form', () => {
  const rows = [
    ['What', 'Cost'],
    ['Train', '120'],
    ['Hotel', '180'],
    ['Total', ''],
  ];
  expect(settle(rows, 'formula')[3][1]).toBe('=SUM(B2:B3)');
  expect(settle(rows, 'figure')[3][1]).toBe('300');
  const form = rows.map((row, r) => (r ? [row[0], ''] : row));
  expect(settle(form, 'formula')).toEqual(form);
});
