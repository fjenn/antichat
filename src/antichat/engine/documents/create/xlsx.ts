/**
 * Tables → Excel workbook. The text may be Markdown tables (one sheet per
 * table, named by the heading above it) or plain CSV. Numbers, money,
 * percentages and dates become real values with a format; a cell that
 * starts with "=" is a formula.
 */
import {strToU8, zipSync} from 'fflate';

import {parseDelimited} from '../../files/extract/csv';
import {columnNumber} from '../edit/xlsx';
import {columnLetters, readNumber, timeOf} from './amounts';
import {parseMarkdown, textOf, tidy} from './ast';
import {
  grandTotal,
  isTotalRow,
  likeReceipt,
  mismatch,
  settle,
  type Receipt,
} from './totals';

const NO_RECEIPT: Receipt = {totals: [], items: false};

export interface SheetData {
  name: string;
  rows: string[][];
  /** The kind of each column ("time", "date"…), empty cells included. */
  columns?: Array<string | undefined>;
}

/** Not a second "---" line, nor the model's own remark under the table. */
const isData = (row: string[], at: number, rows: string[][]): boolean => {
  const filled = row.map(cell => cell.trim()).filter(Boolean);
  return !(
    (filled.length > 0 && filled.every(cell => /^:?-{2,}:?$/.test(cell))) ||
    (at === rows.length - 1 &&
      at > 1 &&
      filled.length === 1 &&
      rows[0].length > 1 &&
      (filled[0].length > 120 || /^\W*note\b.{30}/i.test(filled[0])))
  );
};

/** The same cells in fewer: "7" and "80 €" are one amount, 7,80 €. */
function joined(row: string[], width: number): string[][] {
  if (row.length === width) {
    return [row];
  }
  if (width < 1 || row.length < width) {
    return [];
  }
  const out: string[][] = [];
  for (let size = 1; size <= row.length - width + 1; size++) {
    const cell = row.slice(0, size).join(',');
    if (
      size > 1 &&
      !/^[-–]?\s*[$€£¥₹]?\s*\d{1,3}(?:(?:,\d{3})+(?:\.\d+)?|,\d{2})\s*(?:[$€£¥₹%]|[A-Z]{3}|kr|zł)?$/.test(
        cell.trim(),
      )
    ) {
      continue;
    }
    joined(row.slice(size), width - 1).forEach(rest =>
      out.push([cell.trim(), ...rest]),
    );
  }
  return out;
}

/**
 * Commas in amounts split them when the model writes "Coffee,7,80 €" without
 * quotes. One way to read the row: that one. Otherwise it has to be written
 * again; a table with shifted columns looks fine and is wrong.
 */
function unsplit(rows: string[][]): string[][] {
  const width = rows[0].length;
  if (width < 2) {
    return rows;
  }
  return rows.map(row => {
    while (row.length > width && !row[row.length - 1].trim()) {
      row = row.slice(0, -1);
    }
    if (row.length <= width) {
      return row;
    }
    const ways = joined(row, width);
    if (ways.length !== 1) {
      throw new SplitError(
        `The row "${row.join(',').slice(0, 80)}" has more cells than the ${width} columns, because of a comma inside a cell. Write "content" as a Markdown table instead: | ${rows[0].join(' | ')} | with one row per line.`,
      );
    }
    return ways[0];
  });
}

/** A row that cannot be put in its columns; worded for the model. */
export class SplitError extends Error {}

/** "... and a total row", which the model left out. */
function withTotal(rows: string[][]): string[][] {
  if (rows.length < 3 || rows.some((row, at) => at > 0 && isTotalRow(row))) {
    return rows;
  }
  const last = rows.length;
  let found = false;
  const total = rows[0].map((_head, c) => {
    const adds =
      c > 0 &&
      !/(?<![\p{L}])(?:year|date|id|no|nr|phone|rate|percent\w*)(?![\p{L}])|%|#/iu.test(
        rows[0][c],
      ) &&
      rows
        .slice(1)
        .every(row => typeof cellOf(row[c] ?? '').value === 'number');
    found = found || adds;
    const letter = columnLetters(c + 1);
    return c === 0 ? 'Total' : adds ? `=SUM(${letter}2:${letter}${last})` : '';
  });
  return found ? [...rows, total] : rows;
}

/** The tables a text describes, as written; empty when it holds none. */
export function tablesOf(content: string, receipt = NO_RECEIPT): SheetData[] {
  const text = tidy(content);
  const sheets: SheetData[] = [];
  let heading = '';
  if (/^\s*\|.*\|/m.test(text)) {
    for (const block of parseMarkdown(text)) {
      if (block.type === 'heading') {
        heading = textOf(block.runs);
      } else if (block.type === 'paragraph') {
        const name = /^(?:sheet|tab)\s*\d*\s*[:–-]\s*(.+)$/i.exec(
          textOf(block.runs),
        );
        heading = name?.[1] ?? heading;
      } else if (block.type === 'table') {
        sheets.push({
          name: heading,
          rows: [block.header, ...block.rows].map(row =>
            row.map(cell => textOf(cell).replace(/\n/g, ' ').trim()),
          ),
        });
        heading = '';
      }
    }
  }
  if (!sheets.length) {
    const lines = text.split('\n').filter(line => !/^#{1,6}\s/.test(line));
    const rows = parseDelimited(lines.join('\n')).filter(row =>
      row.some(cell => cell.trim()),
    );
    if (rows.length > 1 && rows.filter(row => row.length > 1).length > 1) {
      const cells = rows.map(row => row.map(c => c.trim()));
      const commas = !/[;\t]/.test(lines.find(line => line.trim()) ?? '');
      sheets.push({name: '', rows: commas ? unsplit(cells) : cells});
    }
  }
  return sheets.map(sheet => ({
    ...sheet,
    rows: likeReceipt(sheet.rows.filter(isData), receipt),
  }));
}

/** The sheets of the workbook: named apart, with their sums as formulas. */
export function sheetsOf(
  content: string,
  wantsTotal = false,
  receipt = NO_RECEIPT,
): SheetData[] {
  const used = new Set<string>();
  return tablesOf(content, receipt).map((sheet, index) => {
    const base =
      sheet.name
        .replace(/[[\]:*?/\\']/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 28) || `Sheet${index + 1}`;
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) {
      name = `${base} ${n}`;
    }
    used.add(name.toLowerCase());
    const {rows} = sheet;
    return {name, rows: settle(wantsTotal ? withTotal(rows) : rows, 'formula')};
  });
}

type Format = 'text' | 'number' | 'decimal' | 'percent' | 'date' | string;

interface Cell {
  value: string | number | boolean | null;
  formula?: string;
  format: Format;
}

const CURRENCY =
  /^(-)?\s*([$€£¥])\s?(-)?([\d.,]+)$|^(-)?([\d.,]+)\s?(€|kr|zł)$/;

export function cellOf(text: string): Cell {
  const t = text.trim();
  if (!t) {
    return {value: null, format: 'text'};
  }
  if (/^=[^=]/.test(t)) {
    return {value: null, formula: t.slice(1), format: 'number'};
  }
  const plain = readNumber(t);
  if (plain !== null) {
    return {
      value: plain,
      format:
        /[.,]\d{1,2}$/.test(t) && !Number.isInteger(plain)
          ? 'decimal'
          : 'number',
    };
  }
  const percent = /^(-?[\d.,]+)\s?%$/.exec(t);
  if (percent && readNumber(percent[1]) !== null) {
    return {
      value: Number((readNumber(percent[1])! / 100).toPrecision(12)),
      format: 'percent',
    };
  }
  const money = CURRENCY.exec(t);
  if (money) {
    const amount = readNumber(money[4] ?? money[6]);
    if (amount !== null) {
      return {
        value: money[1] || money[3] || money[5] ? -amount : amount,
        format: `money:${money[2] ?? money[7]}`,
      };
    }
  }
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (date) {
    const day = Date.UTC(+date[1], +date[2] - 1, +date[3]);
    if (new Date(day).toISOString().startsWith(t)) {
      return {value: day / 86_400_000 + 25569, format: 'date'};
    }
  }
  if (/^(true|false)$/i.test(t)) {
    return {value: /^true$/i.test(t), format: 'text'};
  }
  return {value: t, format: 'text'};
}

const escape = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Characters XML cannot hold.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** Number format codes by cell format; the position is the style's index. */
class Styles {
  private readonly codes: string[] = ['General'];
  private readonly styles: Array<{code: number; bold: boolean}> = [
    {code: 0, bold: false},
  ];

  index(format: Format, bold: boolean): number {
    const symbol = format.startsWith('money:') ? format.slice(6) : '';
    const code = symbol
      ? /[$£¥]/.test(symbol)
        ? `"${symbol}"#,##0.00`
        : `#,##0.00\\ "${symbol}"`
      : format === 'percent'
        ? '0.0%'
        : format === 'date'
          ? 'yyyy\\-mm\\-dd'
          : format === 'time'
            ? 'hh:mm'
            : format === 'time12'
              ? 'h:mm AM/PM'
              : format === 'decimal'
                ? '#,##0.00'
                : 'General';
    let at = this.codes.indexOf(code);
    if (at < 0) {
      at = this.codes.push(code) - 1;
    }
    const known = this.styles.findIndex(s => s.code === at && s.bold === bold);
    // 1 is the header style, written below.
    return known >= 0
      ? known + (known > 0 ? 1 : 0)
      : this.styles.push({code: at, bold});
  }

  xml(): string {
    const id = (code: number) => (code === 0 ? 0 : 163 + code);
    const xf = (s: {code: number; bold: boolean}) =>
      `<xf numFmtId="${id(s.code)}" fontId="${s.bold ? 1 : 0}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"${s.bold ? ' applyFont="1"' : ''}/>`;
    const [normal, ...rest] = this.styles;
    return `${HEAD}<styleSheet xmlns="${MAIN}">${
      this.codes.length > 1
        ? `<numFmts count="${this.codes.length - 1}">${this.codes
            .slice(1)
            .map(
              (code, i) =>
                `<numFmt numFmtId="${164 + i}" formatCode="${escape(code)}"/>`,
            )
            .join('')}</numFmts>`
        : ''
    }<fonts count="2"><font><sz val="10"/><name val="Arial"/><family val="2"/></font><font><b/><sz val="10"/><name val="Arial"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF9"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFB7C3DA"/></left><right style="thin"><color rgb="FFB7C3DA"/></right><top style="thin"><color rgb="FFB7C3DA"/></top><bottom style="thin"><color rgb="FFB7C3DA"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${this.styles.length + 1}">${xf(normal)}<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>${rest.map(xf).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
}

export function writeXlsx(
  sheets: SheetData[],
  options: {title: string},
): Uint8Array {
  const styles = new Styles();
  const bodies = sheets.map(({rows, columns}) => {
    const width = Math.max(...rows.map(row => row.length));
    const cells = rows.slice(1).map(row => row.map(cellOf));
    // A formula looks like the column it stands in.
    const usual = Array.from(
      {length: width},
      (_, c) =>
        cells
          .map(row => row[c])
          .find(cell => cell && cell.value !== null && cell.format !== 'text')
          ?.format ?? '',
    );
    // "=B2*C2" is money when one of its columns is.
    usual.forEach((format, c) => {
      if (!format) {
        const formula = cells.map(row => row[c]?.formula).find(Boolean) ?? '';
        const used = [...formula.matchAll(/\b([A-Z]{1,2})\d+/g)].map(
          m => usual[columnNumber(m[1]) - 1] ?? '',
        );
        usual[c] =
          used.find(f => f.startsWith('money:')) ??
          used.find(f => f === 'decimal') ??
          'number';
      }
    });
    const widths = Array.from({length: width}, (_, c) =>
      Math.min(
        48,
        Math.max(
          10,
          ...rows.map(row => {
            const text = row[c] ?? '';
            return (text.startsWith('=') ? 10 : text.length) * 1.15 + 2;
          }),
        ),
      ),
    );
    const xml = rows
      .map((row, r) => {
        const total = r > 0 && isTotalRow(row);
        const body = row
          .map((text, c) => {
            const ref = `${columnLetters(c + 1)}${r + 1}`;
            if (r === 0) {
              return `<c r="${ref}" s="1" t="inlineStr"><is><t xml:space="preserve">${escape(text)}</t></is></c>`;
            }
            const kind = columns?.[c];
            let cell = cellOf(text);
            if (kind && !cell.formula && !total) {
              const time = /^time/.test(kind) ? timeOf(text) : null;
              cell = time
                ? {value: time.value, format: kind}
                : cell.value === null
                  ? {value: null, format: kind}
                  : cell;
            }
            const format = cell.formula ? (kind ?? usual[c]) : cell.format;
            const s = styles.index(format, total);
            const style = s ? ` s="${s}"` : '';
            if (cell.formula) {
              return `<c r="${ref}"${style}><f>${escape(cell.formula)}</f></c>`;
            }
            if (cell.value === null) {
              return s ? `<c r="${ref}"${style}/>` : '';
            }
            if (typeof cell.value === 'number') {
              return `<c r="${ref}"${style}><v>${cell.value}</v></c>`;
            }
            if (typeof cell.value === 'boolean') {
              return `<c r="${ref}"${style} t="b"><v>${cell.value ? 1 : 0}</v></c>`;
            }
            return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escape(cell.value)}</t></is></c>`;
          })
          .join('');
        return `<row r="${r + 1}">${body}</row>`;
      })
      .join('');
    const range = `A1:${columnLetters(width)}${rows.length}`;
    return `${HEAD}<worksheet xmlns="${MAIN}"><dimension ref="${range}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths
      .map(
        (w, i) =>
          `<col min="${i + 1}" max="${i + 1}" width="${w.toFixed(1)}" customWidth="1"/>`,
      )
      .join('')}</cols><sheetData>${xml}</sheetData></worksheet>`;
  });

  const files: Record<string, string> = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${sheets
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join('')}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escape(options.title)}</dc:title><dc:creator>AntiChat</dc:creator></cp:coreProperties>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets
      .map(
        (sheet, i) =>
          `<sheet name="${escape(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
      )
      .join(
        '',
      )}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join(
        '',
      )}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles.xml(),
  };
  bodies.forEach((body, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = body;
  });
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, text]) => [name, strToU8(text)]),
    ),
  );
}

/** One table as CSV, with the mark Excel needs to read accents right. */
export function writeCsv(sheet: SheetData): Uint8Array {
  const quote = (cell: string) =>
    /[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
  return strToU8(
    `\uFEFF${sheet.rows.map(row => row.map(quote).join(',')).join('\r\n')}\r\n`,
  );
}

/** A table of "[Item 1]" and "[Price]": the model had nothing to fill in. */
export function onlyPlaceholders(content: string): boolean {
  try {
    const cells = tablesOf(content)
      .flatMap(table => table.rows.slice(1).flat())
      .filter(cell => cell.trim());
    const empty = cells.filter(cell => /^[[<{].*[\]>}]$/.test(cell.trim()));
    return cells.length > 0 && empty.length * 2 > cells.length;
  } catch {
    return false;
  }
}

/** The first table whose total is not what its rows add up to. */
export function doesNotAddUp(
  content: string,
  receipt = NO_RECEIPT,
): ReturnType<typeof mismatch> {
  try {
    return tablesOf(content, receipt).reduce<ReturnType<typeof mismatch>>(
      (found, table) => found ?? mismatch(table.rows),
      null,
    );
  } catch {
    return null;
  }
}

/** What the one table in this text comes to, as it will be in the file. */
export function totalOf(content: string, receipt = NO_RECEIPT): number | null {
  try {
    const tables = tablesOf(content, receipt);
    return tables.length === 1
      ? grandTotal(settle(tables[0].rows, 'figure'))
      : null;
  } catch {
    return null;
  }
}

/** The total as the model wrote it, when the file says something else. */
export function wrongTotal(
  content: string,
): {said: number; right: number} | null {
  try {
    const tables = tablesOf(content);
    const said = tables.length === 1 ? grandTotal(tables[0].rows) : null;
    const right = said === null ? null : totalOf(content);
    return said !== null && right !== null && Math.abs(said - right) >= 0.005
      ? {said, right}
      : null;
  } catch {
    return null;
  }
}

/** "[Price]", "$X.XX" in cells: the user asked for values and gets none. */
export function hasPlaceholders(content: string): boolean {
  try {
    return tablesOf(content).some(table =>
      table.rows
        .slice(1)
        .flat()
        .some(cell =>
          /^\W*(?:\[[^\]\d]{2,30}\]|X+[.,]X+)\W*$/i.test(cell.trim()),
        ),
    );
  } catch {
    return false;
  }
}
