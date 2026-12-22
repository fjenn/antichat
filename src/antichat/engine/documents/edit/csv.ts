/**
 * A CSV file is changed by the Excel editor: opened as a sheet, changed, and
 * written as CSV again. Cells nobody touched keep their own spelling ("12.40",
 * "1.200,50"), and the file its separator.
 */
import {parseDelimited, sniffDelimiter} from '../../files/extract/csv';
import {decodeText} from '../../files/extract/text';
import {writeXlsx} from '../create/xlsx';
import {xlsxRows} from '../markdown';
import {EditError, OfficePackage} from './package';
import {XlsxEditor} from './xlsx';

/** A phone takes seconds for more than this. */
const MOST = 1_000_000;

export const isCsv = (name: string): boolean => /\.(?:csv|tsv)$/i.test(name);

export function csvToXlsx(bytes: Uint8Array): Uint8Array {
  if (bytes.length > MOST) {
    throw new EditError(
      'this CSV file is too long to change on a phone. Tell the user',
    );
  }
  const text = decodeText(bytes);
  const rows = parseDelimited(text, {delimiter: sniffDelimiter(text)});
  if (!rows.length) {
    throw new EditError('this CSV file is empty');
  }
  const pkg = OfficePackage.open(
    writeXlsx([{name: 'Sheet1', rows}], {title: 'Sheet1'}),
  );
  new XlsxEditor(pkg).finish();
  return pkg.save();
}

const ONLY_TEXT =
  'a CSV file holds only one table of plain text: no bold, colours, widths or second sheet. Tell the user it can be made into an Excel file first';

/** A new number as the others in its column: "71.40", "71,40". */
function likeColumn(cell: string, column: string, source: string[][]): string {
  if (!/^-?\d+(?:\.\d+)?$/.test(cell)) {
    return cell;
  }
  const c = source[0].indexOf(column);
  const others = source.slice(1).map(row => row[c]?.trim() ?? '');
  const some = others.filter(Boolean);
  const two = some.filter(one => /\d[.,]\d\d$/.test(one)).length;
  const comma = some.some(one =>
    /^-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/.test(one),
  );
  const text = two > some.length / 2 ? Number(cell).toFixed(2) : cell;
  return comma ? text.replace('.', ',') : text;
}

export function xlsxToCsv(
  edited: Uint8Array,
  opened: Uint8Array,
  original: Uint8Array,
): Uint8Array {
  const text = decodeText(original);
  const delimiter = sniffDelimiter(text);
  const source = parseDelimited(text, {delimiter});
  const before = xlsxRows(OfficePackage.open(opened))[0]?.rows ?? [];
  const sheets = xlsxRows(OfficePackage.open(edited));
  const after = sheets[0]?.rows ?? [];
  if (sheets.length > 1 || JSON.stringify(after) === JSON.stringify(before)) {
    throw new EditError(ONLY_TEXT);
  }
  // What a cell became in the sheet, back to how it was written, by column.
  const spelled = new Map<string, string>();
  const at = (column: string, cell: string) => `${column}\u0000${cell}`;
  before.forEach((row, r) =>
    row.forEach((cell, c) => {
      const was = source[r]?.[c];
      if (r && was !== undefined && was !== cell) {
        spelled.set(at(before[0][c] ?? '', cell), was);
      }
    }),
  );
  const same = new Map(
    before.map((row, r) => [JSON.stringify(row), source[r]]),
  );
  const width = Math.max(...after.map(row => row.length));
  const quote = (cell: string) =>
    cell.includes(delimiter) || /["\r\n]/.test(cell)
      ? `"${cell.replace(/"/g, '""')}"`
      : cell;
  const out = after.map((row, r) =>
    (
      same.get(JSON.stringify(row)) ??
      Array.from({length: width}, (_, c) => {
        const cell = row[c] ?? '';
        const column = after[0][c] ?? '';
        return r
          ? (spelled.get(at(column, cell)) ?? likeColumn(cell, column, source))
          : cell;
      })
    )
      .map(quote)
      .join(delimiter),
  );
  const end = text.includes('\r\n') ? '\r\n' : '\n';
  const written = `${out.join(end)}${end}`;
  // Excel needs the mark to read accents right.
  const mark = original[0] === 0xef || /[^\u0000-\u007f]/.test(written);
  return new TextEncoder().encode(`${mark ? '\uFEFF' : ''}${written}`);
}
