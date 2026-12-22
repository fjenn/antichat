import {editOffice} from '../edit';
import {csvToXlsx, xlsxToCsv} from '../edit/csv';

const change = (csv: string, ...edits: object[]) => {
  const original = new TextEncoder().encode(csv);
  const opened = csvToXlsx(original);
  const {bytes} = editOffice(opened, 'xlsx', edits as never);
  return new TextDecoder('utf-8', {ignoreBOM: true}).decode(
    xlsxToCsv(bytes, opened, original),
  );
};

const ODD =
  'Date,Id,Phone,Price,Note\n' +
  '2026-11-02,00123,+49 170 22,12.40,"a, ""b"""\n' +
  '03/11/2026,7,0049170,"1,200.50",\n' +
  '4.11.26,12345678901234567890,x,3.00,=no|pipe\n';

it('leaves every cell as it was written', () => {
  const out = change(ODD, {action: 'add_total', sum_columns: ['Price']});
  expect(out).toBe(`${ODD}Total,,,1215.90,\n`);
  expect(change(ODD, {action: 'set_cell', cell: 'B3', value: '8'})).toBe(
    ODD.replace(',7,', ',8,'),
  );
});

it('keeps semicolons, decimal commas and line ends', () => {
  const csv = 'Was;Preis\r\nBrot;1,20\r\nKäse;3,50\r\n';
  expect(change(csv, {action: 'add_total', sum_columns: ['Preis']})).toBe(
    '\uFEFFWas;Preis\r\nBrot;1,20\r\nKäse;3,50\r\nTotal;4,70\r\n',
  );
});

it('adds, removes and renames', () => {
  const csv = 'Item,Price\nLamp,10.00\nRope,2.50\n';
  expect(
    change(
      csv,
      {action: 'append_row', values: ['Oar', 7]},
      {action: 'delete_row', row: 'Lamp'},
    ),
  ).toBe('Item,Price\nRope,2.50\nOar,7.00\n');
  expect(
    change(csv, {action: 'rename_column', column: 'Price', header: 'Cost'}),
  ).toBe('Item,Cost\nLamp,10.00\nRope,2.50\n');
});

it('says what a CSV file cannot hold', () => {
  expect(() =>
    change('Item,Price\nLamp,10\n', {
      action: 'format',
      range: 'A1:B1',
      bold: true,
    }),
  ).toThrow();
  expect(() => csvToXlsx(new Uint8Array(1_000_001))).toThrow(/too long/);
});
