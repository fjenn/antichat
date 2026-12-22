/** Edits in an Excel file. Cells are named as people name them ("C6"). */
import {recalculate} from '../calc';
import {
  EditError,
  NS,
  OfficePackage,
  all,
  clip,
  findLoosely,
  insertAfter,
  kid,
  kids,
  remove,
  type XEl,
} from './package';

const BOOK = 'xl/workbook.xml';
export type CellValue = string | number | boolean | null;

export const columnNumber = (letters: string): number =>
  [...letters.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);

export function columnLetters(n: number): string {
  let out = '';
  for (let left = n; left > 0; left = Math.floor((left - 1) / 26)) {
    out = String.fromCharCode(65 + ((left - 1) % 26)) + out;
  }
  return out;
}

const parseRef = (ref: string): {row: number; column: number} | undefined => {
  const m = /^\$?([A-Z]{1,3})\$?(\d{1,7})$/i.exec(ref.trim());
  return m ? {column: columnNumber(m[1]), row: Number(m[2])} : undefined;
};

/** A row to add that the sheet has already. */
export class ThereAlready extends EditError {}

const norm = (value: unknown): string =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const DATE_IDS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57,
]);

interface Sheet {
  name: string;
  path: string;
}

export class XlsxEditor {
  private strings: string[] | null = null;
  private formats: Array<'date' | 'percent' | ''> | null = null;

  constructor(readonly pkg: OfficePackage) {
    if (!pkg.has(BOOK)) {
      throw new EditError('this is not an Excel file');
    }
  }

  // ---------------------------------------------------------------- reading

  sheets(): Sheet[] {
    const rels = this.pkg.relationships(BOOK);
    return kids(kid(this.pkg.read(BOOK).documentElement, 'sheets'), 'sheet')
      .map(sheet => ({
        name: sheet.getAttribute('name') ?? '',
        path:
          rels.find(
            rel =>
              rel.id ===
              (sheet.getAttributeNS(NS.r, 'id') || sheet.getAttribute('r:id')),
          )?.target ?? '',
      }))
      .filter(
        sheet => /worksheets\//.test(sheet.path) && this.pkg.has(sheet.path),
      );
  }

  sheet(name?: unknown): Sheet {
    const list = this.sheets();
    if (name === undefined || name === null || name === '') {
      return list[0];
    }
    const found = list.find(sheet => norm(sheet.name) === norm(name));
    if (!found) {
      throw new EditError(
        `there is no sheet "${name}"; the sheets are ${list.map(s => `"${s.name}"`).join(', ')}`,
      );
    }
    return found;
  }

  private data(sheet: Sheet): XEl {
    return kid(this.pkg.read(sheet.path).documentElement, 'sheetData');
  }

  private shared(index: number): string {
    if (!this.strings) {
      const path = 'xl/sharedStrings.xml';
      this.strings = this.pkg.has(path)
        ? kids(this.pkg.read(path).documentElement, 'si').map(si =>
            all(si, 't')
              .filter(t => t.parentNode.localName !== 'rPh')
              .map(t => t.textContent)
              .join(''),
          )
        : [];
    }
    return this.strings[index] ?? '';
  }

  private format(style: number): 'date' | 'percent' | '' {
    if (!this.formats) {
      this.formats = [];
      if (this.pkg.has('xl/styles.xml')) {
        const root = this.pkg.read('xl/styles.xml').documentElement;
        const custom = new Map<number, string>(
          all(root, 'numFmt').map(f => [
            Number(f.getAttribute('numFmtId')),
            (f.getAttribute('formatCode') ?? '').replace(
              /"[^"]*"|\[[^\]]*\]|\\./g,
              '',
            ),
          ]),
        );
        this.formats = kids(kid(root, 'cellXfs') ?? root, 'xf').map(xf => {
          const id = Number(xf.getAttribute('numFmtId'));
          const code = custom.get(id);
          if (id === 9 || id === 10 || code?.includes('%')) {
            return 'percent';
          }
          return DATE_IDS.has(id) || (code && /[dmyhs]/i.test(code))
            ? 'date'
            : '';
        });
      }
    }
    return this.formats[style] ?? '';
  }

  value(cell: XEl | undefined): CellValue {
    if (!cell) {
      return null;
    }
    const type = cell.getAttribute('t') ?? 'n';
    if (type === 'inlineStr') {
      return all(cell, 't')
        .map(t => t.textContent)
        .join('');
    }
    const v = kid(cell, 'v')?.textContent;
    if (v === undefined || v === null || v === '') {
      return null;
    }
    if (type === 's') {
      return this.shared(Number(v));
    }
    if (type === 'b') {
      return v === '1';
    }
    return type === 'n' ? Number(v) : v;
  }

  formula(cell: XEl | undefined): string | undefined {
    const f = cell && kid(cell, 'f');
    return f?.textContent ? `=${f.textContent}` : undefined;
  }

  /** What the cell shows, dates as dates. */
  shown(cell: XEl | undefined): string {
    const value = this.value(cell);
    if (value === null) {
      return this.formula(cell) ?? '';
    }
    if (typeof value === 'number' && cell) {
      const format = this.format(Number(cell.getAttribute('s') ?? 0));
      if (format === 'date') {
        const iso = new Date(
          Math.round((value - 25569) * 86_400_000),
        ).toISOString();
        return Number.isInteger(value)
          ? iso.slice(0, 10)
          : iso.slice(0, 16).replace('T', ' ');
      }
      if (format === 'percent') {
        return `${Number((value * 100).toFixed(4))}%`;
      }
    }
    return String(value);
  }

  cellAt(sheet: Sheet, row: number, column: number): XEl | undefined {
    const r = kids(this.data(sheet), 'row').find(
      el => Number(el.getAttribute('r')) === row,
    );
    return (
      r &&
      kids(r, 'c').find(
        c => parseRef(c.getAttribute('r') ?? '')?.column === column,
      )
    );
  }

  /** The filled area: rows and columns that hold something. */
  private extent(sheet: Sheet): {first: number; last: number; columns: number} {
    let first = 0;
    let last = 0;
    let columns = 0;
    for (const row of kids(this.data(sheet), 'row')) {
      const filled = kids(row, 'c').filter(
        c => kid(c, 'v') || kid(c, 'f') || kid(c, 'is'),
      );
      if (filled.length) {
        const n = Number(row.getAttribute('r'));
        first = first || n;
        last = n;
        columns = Math.max(
          columns,
          ...filled.map(c => parseRef(c.getAttribute('r'))!.column),
        );
      }
    }
    return {first, last, columns};
  }

  /**
   * The header row: the first row that is mostly words over a full width
   * (files often start with a title and an empty line).
   */
  private header(sheet: Sheet): {
    row: number;
    names: Map<string, number>;
    shown: string[];
  } {
    const {first, last, columns} = this.extent(sheet);
    const rows = kids(this.data(sheet), 'row').filter(r => {
      const n = Number(r.getAttribute('r'));
      return n >= first && n <= Math.min(last, first + 14);
    });
    const read = (row: XEl) =>
      kids(row, 'c')
        .map(c => ({
          column: parseRef(c.getAttribute('r'))!.column,
          value: this.value(c),
        }))
        .filter(c => c.value !== null && c.value !== '');
    const widest = Math.max(0, ...rows.map(r => read(r).length));
    const pick =
      rows.find(r => {
        const cells = read(r);
        return (
          cells.length >= Math.max(1, Math.min(widest, columns) * 0.6) &&
          cells.filter(c => typeof c.value === 'string').length >=
            cells.length * 0.6
        );
      }) ?? rows[0];
    const cells = pick ? read(pick) : [];
    return {
      row: pick ? Number(pick.getAttribute('r')) : 1,
      names: new Map(cells.map(c => [norm(c.value), c.column])),
      shown: cells.map(c => String(c.value)),
    };
  }

  private column(sheet: Sheet, name: unknown): number {
    const header = this.header(sheet);
    const exact = header.names.get(norm(name));
    if (exact) {
      return exact;
    }
    if (typeof name === 'number' || /^\d+$/.test(String(name))) {
      return Number(name);
    }
    if (/^[A-Z]{1,2}$/.test(String(name).trim())) {
      return columnNumber(String(name).trim());
    }
    const near = [...header.names].filter(
      ([key]) => key.includes(norm(name)) || norm(name).includes(key),
    );
    if (near.length === 1) {
      return near[0][1];
    }
    throw new EditError(
      `there is no column "${name}"; the columns are ${header.shown.map(h => `"${h}"`).join(', ')}`,
    );
  }

  private findRow(sheet: Sheet, match: any): number {
    const want =
      match && typeof match === 'object'
        ? (match.equals ?? match.value)
        : match;
    const by = match && typeof match === 'object' ? match.column : undefined;
    const header = this.header(sheet);
    const column =
      by === undefined || by === '' ? undefined : this.column(sheet, by);
    const rows = kids(this.data(sheet), 'row').filter(
      r => Number(r.getAttribute('r')) > header.row,
    );
    const test = (same: (shown: string) => boolean) =>
      rows.filter(r =>
        kids(r, 'c').some(
          c =>
            (column === undefined ||
              parseRef(c.getAttribute('r'))!.column === column) &&
            same(norm(this.shown(c))),
        ),
      );
    const said = norm(want);
    if (!said) {
      throw new EditError(
        'say which row: "row" is its number or something that is in it, like the name of the item',
      );
    }
    const anywhere = (same: (shown: string) => boolean) => {
      const hits = test(same);
      return hits.length || column === undefined
        ? hits
        : // The right value with the wrong column beside it.
          rows.filter(r => kids(r, 'c').some(c => same(norm(this.shown(c)))));
    };
    const exact = anywhere(shown => shown === said);
    let found = exact.length
      ? exact
      : anywhere(shown => !!shown && shown.includes(said));
    if (!found.length) {
      // "order 1005" for the row that has 1005 in it.
      const words = new Set(said.split(/[^\p{L}\p{N}.]+/u));
      found = anywhere(shown => shown.length > 1 && words.has(shown));
      if (found.length > 1) {
        found = [];
      }
    }
    if (!found.length) {
      const seen = rows
        .slice(0, 30)
        .map(r =>
          this.shown(
            kids(r, 'c').find(
              c => parseRef(c.getAttribute('r'))!.column === (column ?? 1),
            ),
          ),
        )
        .filter(Boolean);
      throw new EditError(
        `no row has "${want}"${by ? ` in column "${by}"` : ''}; it holds ${clip(seen.join(', '), 300)}. If what the user named is not among these, tell them so and change nothing else`,
      );
    }
    if (!exact.length && found.length > 1) {
      throw new EditError(
        `${found.length} rows contain "${want}"; give the exact value of one`,
      );
    }
    if (found.length > 1) {
      const which = found.slice(0, 8).map(r => {
        const cells = kids(r, 'c').slice(0, 3);
        return `${r.getAttribute('r')} (${cells.map(c => this.shown(c)).join(', ')})`;
      });
      throw new EditError(
        `${found.length} rows have "${want}": ${which.join('; ')}. Give the number as "row", and one edit for each row the user means`,
      );
    }
    return Number(found[0].getAttribute('r'));
  }

  // ---------------------------------------------------------------- writing

  private ensureRow(sheet: Sheet, row: number): XEl {
    const data = this.data(sheet);
    const rows = kids(data, 'row');
    const found = rows.find(r => Number(r.getAttribute('r')) === row);
    if (found) {
      return found;
    }
    const el = data.ownerDocument.createElementNS(NS.s, 'row');
    el.setAttribute('r', String(row));
    data.insertBefore(
      el,
      rows.find(r => Number(r.getAttribute('r')) > row) ?? null,
    );
    return el;
  }

  private ensureCell(sheet: Sheet, row: number, column: number): XEl {
    const r = this.ensureRow(sheet, row);
    const cells = kids(r, 'c');
    const at = (c: XEl) => parseRef(c.getAttribute('r'))!.column;
    const found = cells.find(c => at(c) === column);
    if (found) {
      return found;
    }
    const el = r.ownerDocument.createElementNS(NS.s, 'c');
    el.setAttribute('r', columnLetters(column) + row);
    r.insertBefore(el, cells.find(c => at(c) > column) ?? null);
    return el;
  }

  private style(cell: XEl | undefined): string | null {
    return cell?.getAttribute('s') || null;
  }

  set(
    sheet: Sheet,
    row: number,
    column: number,
    value: unknown,
    styleFrom?: XEl,
  ): void {
    const cell = this.ensureCell(sheet, row, column);
    const style = this.style(styleFrom);
    if (style && !this.style(cell)) {
      cell.setAttribute('s', style);
    }
    kids(cell).forEach(remove);
    cell.removeAttribute('t');
    const add = (name: string, text: string, parent = cell) => {
      const el = cell.ownerDocument.createElementNS(NS.s, name);
      el.textContent = text;
      parent.appendChild(el);
      return el;
    };
    const typed = this.typed(value, this.format(Number(this.style(cell) ?? 0)));
    if (typeof typed === 'number') {
      add('v', String(typed));
    } else if (typeof typed === 'boolean') {
      cell.setAttribute('t', 'b');
      add('v', typed ? '1' : '0');
    } else if (
      typeof typed === 'string' &&
      typed.startsWith('=') &&
      typed.length > 1
    ) {
      add('f', typed.slice(1));
    } else if (typed !== null && typed !== '') {
      cell.setAttribute('t', 'inlineStr');
      const t = add('t', String(typed), add('is', ''));
      t.setAttribute('xml:space', 'preserve');
    }
    this.pkg.write(sheet.path);
  }

  /** "500" is a number, "12%" in a percent cell is 0.12, a date a date. */
  private typed(value: unknown, format: string): CellValue {
    if (
      value === null ||
      value === undefined ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      return (value as CellValue) ?? null;
    }
    const text = String(value).trim();
    const percent = /^(-?\d+(?:\.\d+)?)\s*%$/.exec(text);
    if (percent && format === 'percent') {
      return Number((Number(percent[1]) / 100).toPrecision(12));
    }
    const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (date && format === 'date') {
      return Date.UTC(+date[1], +date[2] - 1, +date[3]) / 86_400_000 + 25569;
    }
    // Codes such as 007 and long numbers stay text.
    if (/^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(text)) {
      return Number(text);
    }
    const money = /^[$€£]\s?(-?\d{1,3}(?:,\d{3})*(?:\.\d+)?)$/.exec(text);
    return money ? Number(money[1].replace(/,/g, '')) : String(value);
  }

  setCell(o: {
    sheet?: string;
    cell?: string;
    row?: number | string;
    column?: string | number;
    match?: any;
    value: unknown;
  }): void {
    const sheet = this.sheet(o.sheet);
    let at = o.cell ? parseRef(String(o.cell)) : undefined;
    if (o.cell && !at) {
      throw new EditError(`"${o.cell}" is not a cell; write it like C6`);
    }
    if (
      !at &&
      o.column !== undefined &&
      (o.match !== undefined || o.row !== undefined)
    ) {
      at = {row: this.rowOf(sheet, o), column: this.column(sheet, o.column)};
    }
    if (!at) {
      throw new EditError(
        'set_cell needs "row" (what the row is called) and "column", or "cell" (like C6)',
      );
    }
    this.set(
      sheet,
      at.row,
      at.column,
      typeof o.value === 'string'
        ? this.named(sheet, o.value, at.row)
        : o.value,
    );
  }

  private lastDataRow(sheet: Sheet): number {
    return this.extent(sheet).last;
  }

  appendRow(o: {
    sheet?: string;
    values: Record<string, unknown> | unknown[];
    /** {"row": "Dec", "values": {"Planned": 1500}}: what the row is called. */
    row?: unknown;
  }): void {
    const sheet = this.sheet(o.sheet);
    const last = this.lastDataRow(sheet);
    const values: Array<[number, unknown]> = Array.isArray(o.values)
      ? o.values.map((value, index) => [index + 1, value])
      : Object.entries(o.values).map(([name, value]) => [
          this.column(sheet, name),
          value,
        ]);
    const label = typeof o.row === 'string' ? o.row.trim() : '';
    const firstColumn = Math.min(...this.header(sheet).names.values());
    if (
      /\p{L}{2}/u.test(label) &&
      !Array.isArray(o.values) &&
      !values.some(
        ([column, value]) =>
          column === firstColumn || norm(value) === norm(label),
      )
    ) {
      values.unshift([firstColumn, label]);
    }
    // {"order_id": "1001"} next to another change: that row is there already.
    const extent = this.extent(sheet);
    if (
      values.length * 2 < extent.columns &&
      values.some(([, value]) => String(value ?? '').trim())
    ) {
      for (let at = this.header(sheet).row + 1; at <= last; at++) {
        const same = values.every(([column, value]) => {
          const cell = this.cellAt(sheet, at, column);
          return cell && norm(this.shown(cell)) === norm(String(value ?? ''));
        });
        if (same) {
          throw new ThereAlready(
            `row ${at} already has ${values.map(([, value]) => value).join(', ')}; to change it use set_cell`,
          );
        }
      }
    }
    // A row under a total belongs above it.
    const total = this.isTotal(sheet, last);
    const row = total ? last : last + 1;
    if (total) {
      this.insertRows(sheet, last, 1);
    }
    const model = row - 1;
    const given = new Set(values.map(([column]) => column));
    for (const cell of kids(this.ensureRow(sheet, model), 'c')) {
      const column = parseRef(cell.getAttribute('r'))!.column;
      const target = this.ensureCell(sheet, row, column);
      const style = this.style(cell);
      if (style) {
        target.setAttribute('s', style);
      }
      // A column of formulas goes on.
      const formula = this.formula(cell);
      if (formula && !given.has(column) && model > this.header(sheet).row) {
        this.set(sheet, row, column, shiftFormula(formula, 1, 0));
      }
    }
    values.forEach(([column, value]) => this.set(sheet, row, column, value));
    if (total) {
      this.widenTotals(sheet, row);
    }
    this.growTables(sheet, row, undefined);
    this.pkg.write(sheet.path);
  }

  private isTotal(sheet: Sheet, row: number): boolean {
    const cells = kids(this.ensureRow(sheet, row), 'c');
    return (
      cells.some(c =>
        /^(grand |sub)?total|^sum$|^totaal/i.test(this.shown(c).trim()),
      ) && row > this.header(sheet).row + 1
    );
  }

  /** =SUM(D2:D12) in the total row also counts the row just added. */
  private widenTotals(sheet: Sheet, added: number): void {
    for (const cell of kids(this.ensureRow(sheet, added + 1), 'c')) {
      const f = kid(cell, 'f');
      if (f) {
        f.textContent = f.textContent.replace(
          /(\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?)(\d+)/g,
          (whole: string, start: string, end: string) =>
            Number(end) === added - 1 ? `${start}${added}` : whole,
        );
      }
    }
  }

  /** Columns a total makes sense for: amounts, not ids, years or prices. */
  private addable(sheet: Sheet): number[] {
    const header = this.header(sheet);
    const rows = kids(this.data(sheet), 'row').filter(
      r => Number(r.getAttribute('r')) > header.row,
    );
    const numbers = [...header.names].filter(([, column]) => {
      const values = rows
        .map(r => this.cellAt(sheet, Number(r.getAttribute('r')), column))
        // A formula written just now has no worked-out value yet.
        .map(cell =>
          !cell
            ? null
            : kid(cell, 'f') && !kid(cell, 'v')
              ? /["&]/.test(kid(cell, 'f')!.textContent ?? '')
                ? '-'
                : 0
              : this.value(cell),
        )
        .filter(value => value !== null && value !== '');
      return (
        values.length > 0 && values.every(value => typeof value === 'number')
      );
    });
    const sums = numbers.filter(
      ([name]) =>
        !/(?<![a-z])(?:id|nr|no|number|year|month|day|date|price|rate|unit|percent|age|phone|zip)(?![a-z])|(?<!\d\s?)%|#/.test(
          name,
        ),
    );
    if (!sums.length) {
      throw new EditError(
        `say which column to add up with "column"; the columns are ${header.shown.map(h => `"${h}"`).join(', ')}`,
      );
    }
    return sums.map(([, column]) => column);
  }

  /** "=Amount*0.1" with the names of columns in it, for one row. */
  private named(sheet: Sheet, formula: string, row: number): string {
    const names = [...this.header(sheet).names.keys()]
      .filter(name => /^[\p{L}][\p{L}\p{N} _-]+$/u.test(name))
      .sort((a, b) => b.length - a.length);
    if (!names.length || !formula.startsWith('=')) {
      return formula;
    }
    const any = new RegExp(
      `(?<![\\p{L}\\p{N}_"'!$])(?:${names.join('|')})(?![\\p{L}\\p{N}_"'!(:])`,
      'giu',
    );
    return formula
      .split(/("[^"]*")/)
      .map((part, i) =>
        i % 2
          ? part
          : part.replace(
              any,
              name =>
                `${columnLetters(this.header(sheet).names.get(norm(name))!)}${row}`,
            ),
      )
      .join('');
  }

  addTotalRow(o: {
    sheet?: string;
    sum_columns?: Array<string | number>;
    label?: string;
    label_column?: string;
  }): void {
    const sheet = this.sheet(o.sheet);
    const header = this.header(sheet);
    const last = this.lastDataRow(sheet);
    if (this.isTotal(sheet, last)) {
      throw new EditError(`row ${last} is already a total row`);
    }
    const asked = o.sum_columns?.map(name => this.column(sheet, name)) ?? [];
    const ids = [...header.names].filter(
      ([name, column]) =>
        asked.includes(column) && /(?:^|[ _])(?:id|nr|no|number)$/.test(name),
    );
    // Order numbers are never added up: that is the wrong column picked.
    // "Bill" holds names: nothing to add up there.
    const sums = asked.filter(column =>
      kids(this.data(sheet), 'row').some(r => {
        const cell = this.cellAt(sheet, Number(r.getAttribute('r')), column);
        return (
          Number(r.getAttribute('r')) > header.row &&
          !!cell &&
          (!!kid(cell, 'f') || typeof this.value(cell) === 'number')
        );
      }),
    );
    const columns = sums.length && !ids.length ? sums : this.addable(sheet);
    for (const cell of kids(this.ensureRow(sheet, last), 'c')) {
      const style = this.style(cell);
      if (style) {
        this.ensureCell(
          sheet,
          last + 1,
          parseRef(cell.getAttribute('r'))!.column,
        ).setAttribute('s', style);
      }
    }
    const label = o.label_column ? this.column(sheet, o.label_column) : 1;
    if (!columns.includes(label)) {
      this.set(sheet, last + 1, label, o.label ?? 'Total');
    }
    columns.forEach(column => {
      const letter = columnLetters(column);
      this.set(
        sheet,
        last + 1,
        column,
        `=SUM(${letter}${header.row + 1}:${letter}${last})`,
      );
    });
  }

  addColumn(o: {
    sheet?: string;
    header: string;
    formula?: string;
    values?: unknown[];
  }): void {
    const sheet = this.sheet(o.sheet);
    const header = this.header(sheet);
    const {last, columns} = this.extent(sheet);
    const column = columns + 1;
    const near = (row: number) => this.cellAt(sheet, row, columns);
    if (o.formula?.includes('{*}')) {
      // "10% commission" with no word on what of: clear when only one column
      // holds amounts.
      const amounts = this.addable(sheet);
      if (amounts.length !== 1) {
        throw new EditError(
          `say which column "${o.header}" is worked out from: give it a "formula" such as ={Price}*0.1`,
        );
      }
      o.formula = o.formula.replace('{*}', `{${columnLetters(amounts[0])}}`);
    }
    this.set(sheet, header.row, column, o.header, near(header.row));
    for (let row = header.row + 1; row <= last; row++) {
      const index = row - header.row - 1;
      if (o.formula) {
        let formula = o.formula
          .trim()
          .replace(/\{row\}/gi, String(row))
          // "=[Price]/2", as in an Excel table.
          .replace(/\[@?\[?([^[\]{}]+)\]\]?/g, '{$1}');
        formula = formula.replace(/\{([^}]+)\}/g, (_, name) => {
          // "{B2}" is column B, unless a header is called that.
          const cell = /^([A-Z]{1,2})\d+$/.exec(String(name).trim());
          let at: number;
          try {
            at = this.column(sheet, name);
          } catch (error) {
            at = cell ? columnNumber(cell[1]) : 0;
            if (!at || at > columns) {
              throw error;
            }
          }
          return `${columnLetters(at)}${row}`;
        });
        formula = this.named(
          sheet,
          formula.startsWith('=') ? formula : `=${formula}`,
          row,
        );
        // "=D*0.1": the column's letter alone is its cell in this row.
        formula = outsideQuotes(formula, piece =>
          piece.replace(
            /(?<![\p{L}\p{N}_$!':])([A-Z]{1,2})(?![\p{L}\p{N}_(!:])/gu,
            (all, letter) =>
              columnNumber(letter) <= columns ? `${letter}${row}` : all,
          ),
        );
        // Written for the first row ("=D2*0.1"): moved down like a fill.
        if (
          formula.replace(/^=/, '') === o.formula.trim().replace(/^=/, '') &&
          row > header.row + 1
        ) {
          formula = shiftFormula(formula, index, 0);
        }
        const total = row === last && this.isTotal(sheet, last);
        const letter = columnLetters(column);
        this.set(
          sheet,
          row,
          column,
          total
            ? `=SUM(${letter}${header.row + 1}:${letter}${last - 1})`
            : formula.startsWith('=')
              ? formula
              : `=${formula}`,
          near(row),
        );
      } else if (o.values && index < o.values.length) {
        this.set(sheet, row, column, o.values[index], near(row));
      } else if (this.style(near(row))) {
        this.ensureCell(sheet, row, column).setAttribute(
          's',
          this.style(near(row))!,
        );
      }
    }
    this.copyWidth(sheet, columns, column);
    this.growTables(sheet, undefined, {column, name: o.header});
  }

  private copyWidth(sheet: Sheet, from: number, to: number): void {
    const cols = kid(this.pkg.read(sheet.path).documentElement, 'cols');
    const list = kids(cols ?? {}, 'col');
    const span = (c: XEl) => [
      Number(c.getAttribute('min')),
      Number(c.getAttribute('max')),
    ];
    const source = list.find(c => span(c)[0] <= from && span(c)[1] >= from);
    if (source && !list.some(c => span(c)[0] <= to && span(c)[1] >= to)) {
      const copy = source.cloneNode(false);
      copy.setAttribute('min', String(to));
      copy.setAttribute('max', String(to));
      insertAfter(copy, source);
    }
  }

  /** The row an edit names: by its number, or by something that is in it. */
  private rowOf(sheet: Sheet, o: {row?: number | string; match?: any}): number {
    if (o.match !== undefined) {
      return this.findRow(sheet, o.match);
    }
    const said = String(o.row ?? '').trim();
    const ref = /^[A-Z]{1,2}(\d+)$/.exec(said);
    const number = Number(ref?.[1] ?? (said || NaN));
    return Number.isInteger(number) &&
      number >= 1 &&
      number <= this.lastDataRow(sheet)
      ? number
      : this.findRow(sheet, o.row);
  }

  /** New words in the header of a column. */
  renameColumn(o: {sheet?: string; column: string; header: string}): void {
    const sheet = this.sheet(o.sheet);
    this.set(
      sheet,
      this.header(sheet).row,
      this.column(sheet, o.column),
      o.header,
    );
  }

  deleteRow(o: {sheet?: string; row?: number | string; match?: any}): void {
    const sheet = this.sheet(o.sheet);
    const row = this.rowOf(sheet, o);
    if (!(row >= 1 && row <= this.lastDataRow(sheet))) {
      throw new EditError(
        `there is no row ${o.row}; the last one is ${this.lastDataRow(sheet)}`,
      );
    }
    this.insertRows(sheet, row, -1);
  }

  /**
   * Opens a row at `at` (count 1) or takes it away (count -1), and moves
   * everything that points below it: cells, formulas of every sheet, merged
   * cells, tables, conditional formats, validations, links and names.
   */
  private insertRows(sheet: Sheet, at: number, count: 1 | -1): void {
    const root = this.pkg.write(sheet.path).documentElement;
    if (count === -1) {
      kids(this.data(sheet), 'row')
        .filter(r => Number(r.getAttribute('r')) === at)
        .forEach(remove);
    }
    for (const row of kids(this.data(sheet), 'row')) {
      const n = Number(row.getAttribute('r'));
      if (n >= at) {
        row.setAttribute('r', String(n + count));
        kids(row, 'c').forEach(c =>
          c.setAttribute(
            'r',
            c.getAttribute('r').replace(/\d+$/, String(n + count)),
          ),
        );
      }
    }
    const move = (text: string) => moveRows(text, at, count);
    const names = (text: string) =>
      new RegExp(
        `(^|[^\\w'])('?)${sheet.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\2!`,
        'i',
      ).test(text);
    for (const other of this.sheets()) {
      for (const f of all(this.pkg.read(other.path).documentElement, 'f')) {
        if (f.getAttribute('ref') && other.path === sheet.path) {
          f.setAttribute('ref', move(f.getAttribute('ref')));
        }
        const text = f.textContent;
        const next = moveFormula(
          text,
          sheet.name,
          other.path === sheet.path,
          at,
          count,
        );
        if (next !== text) {
          f.textContent = next;
          this.pkg.write(other.path);
        }
      }
    }
    for (const name of [
      'mergeCell',
      'conditionalFormatting',
      'dataValidation',
      'hyperlink',
      'autoFilter',
      'dimension',
      'sqref',
    ]) {
      for (const el of all(root, name)) {
        for (const key of ['ref', 'sqref']) {
          const value = el.getAttribute(key);
          if (value) {
            const next = value
              .split(' ')
              .map(move)
              .filter((r: string) => !r.includes('#REF!'))
              .join(' ');
            if (next) {
              el.setAttribute(key, next);
            } else {
              remove(el);
            }
          }
        }
      }
    }
    for (const name of all(
      this.pkg.read(BOOK).documentElement,
      'definedName',
    )) {
      if (names(name.textContent)) {
        name.textContent = moveFormula(
          name.textContent,
          sheet.name,
          false,
          at,
          count,
        );
        this.pkg.write(BOOK);
      }
    }
    for (const rel of this.pkg
      .relationships(sheet.path)
      .filter(r => r.type === 'table')) {
      const table = this.pkg.write(rel.target).documentElement;
      [table, ...all(table, 'autoFilter')].forEach(el => {
        const ref = el.getAttribute('ref');
        if (ref) {
          el.setAttribute('ref', move(ref));
        }
      });
    }
  }

  /** Excel "tables" keep banding and filters: they grow with new data. */
  private growTables(
    sheet: Sheet,
    row?: number,
    column?: {column: number; name: string},
  ): void {
    for (const rel of this.pkg
      .relationships(sheet.path)
      .filter(r => r.type === 'table')) {
      const table = this.pkg.read(rel.target).documentElement;
      const [a, b] = (table.getAttribute('ref') ?? '').split(':').map(parseRef);
      if (!a || !b) {
        continue;
      }
      const end = {...b};
      if (row !== undefined && row === b.row + 1) {
        end.row = row;
      }
      if (column && column.column === b.column + 1) {
        end.column = column.column;
        const list = kid(table, 'tableColumns');
        const last = kids(list, 'tableColumn');
        const el = last[0].ownerDocument.createElementNS(NS.s, 'tableColumn');
        el.setAttribute(
          'id',
          String(Math.max(...last.map(c => Number(c.getAttribute('id')))) + 1),
        );
        el.setAttribute('name', column.name);
        list.appendChild(el);
        list.setAttribute('count', String(last.length + 1));
      }
      if (end.row !== b.row || end.column !== b.column) {
        const ref = `${columnLetters(a.column)}${a.row}:${columnLetters(end.column)}${end.row}`;
        [table, ...kids(table, 'autoFilter')].forEach(el =>
          el.setAttribute('ref', ref),
        );
        this.pkg.write(rel.target);
      }
    }
  }

  replaceText(o: {
    sheet?: string;
    find: string;
    replace: string;
    all?: boolean;
  }): void {
    let count = 0;
    for (const sheet of o.sheet ? [this.sheet(o.sheet)] : this.sheets()) {
      for (const cell of all(this.data(sheet), 'c')) {
        const value = this.value(cell);
        if (typeof value !== 'string' || kid(cell, 'f')) {
          continue;
        }
        const exact = findLoosely(value, o.find);
        if (exact === undefined) {
          continue;
        }
        const at = parseRef(cell.getAttribute('r'))!;
        this.set(
          sheet,
          at.row,
          at.column,
          o.all
            ? value.split(exact).join(o.replace)
            : value.replace(exact, () => o.replace),
        );
        count++;
        if (!o.all) {
          return;
        }
      }
    }
    if (!count) {
      throw new EditError(`the text "${clip(o.find)}" is not in the workbook`);
    }
  }

  /**
   * Before saving: the calculation order is rebuilt by the app that opens
   * the file, so a stale one must go, and the workbook asks for a fresh sum.
   */
  finish(): void {
    const chain = 'xl/calcChain.xml';
    if (this.pkg.has(chain)) {
      const rel = this.pkg.relationships(BOOK).find(r => r.target === chain);
      if (rel) {
        this.pkg.dropRelationship(BOOK, rel.id);
      }
      this.pkg.drop(chain);
    }
    const root = this.pkg.write(BOOK).documentElement;
    let calc = kid(root, 'calcPr');
    if (!calc) {
      calc = root.ownerDocument.createElementNS(NS.s, 'calcPr');
      const before = kids(root).find(el =>
        [
          'oleSize',
          'customWorkbookViews',
          'pivotCaches',
          'fileRecoveryPr',
          'webPublishing',
          'extLst',
        ].includes(el.localName),
      );
      root.insertBefore(calc, before ?? null);
    }
    calc.setAttribute('fullCalcOnLoad', '1');
    recalculate(this.pkg, this.sheets());
  }

  outline(maxRows = 40): string[] {
    const out: string[] = [];
    for (const sheet of this.sheets()) {
      const {last, columns} = this.extent(sheet);
      out.push(
        `sheet "${sheet.name}": rows 1 to ${last}, columns A to ${columnLetters(Math.max(1, columns))}`,
      );
      for (const row of kids(this.data(sheet), 'row').slice(0, maxRows)) {
        const cells = kids(row, 'c')
          .map(c => ({
            ref: c.getAttribute('r'),
            text: this.formula(c) ?? this.shown(c),
          }))
          .filter(c => c.text !== '');
        if (cells.length) {
          out.push(cells.map(c => `${c.ref}=${clip(c.text, 40)}`).join('  '));
        }
      }
      if (last > maxRows) {
        out.push(`… rows ${maxRows + 1} to ${last} not shown`);
      }
    }
    return out;
  }
}

/** Leaves text in quotes alone and hands every other piece to `change`. */
const outsideQuotes = (
  formula: string,
  change: (piece: string) => string,
): string =>
  formula
    .split(/("(?:[^"]|"")*")/)
    .map((piece, index) => (index % 2 ? piece : change(piece)))
    .join('');

const REF =
  /((?:'[^']+'|[A-Za-z_][\w.]*)!)?(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?![\d(A-Za-z_])/g;

/** The formula as Excel copies it `rows` down and `columns` right. */
export function shiftFormula(
  formula: string,
  rows: number,
  columns: number,
): string {
  return outsideQuotes(formula, piece =>
    piece.replace(
      REF,
      (
        whole,
        sheet = '',
        c$,
        letters,
        r$,
        row,
        offset: number,
        text: string,
      ) => {
        if (/[\w.]/.test(text[offset - 1] ?? '')) {
          return whole;
        }
        return `${sheet}${c$}${c$ ? letters : columnLetters(columnNumber(letters) + columns)}${r$}${r$ ? row : Number(row) + rows}`;
      },
    ),
  );
}

/** A range after a row was added (or taken) at `at`. */
function moveRows(ref: string, at: number, count: 1 | -1): string {
  const parts = ref
    .split(':')
    .map(piece => /^(\$?[A-Z]{1,3}\$?)(\d+)$/.exec(piece));
  if (parts.some(part => !part)) {
    return ref;
  }
  const rows = parts.map(part => Number(part![2]));
  if (count === -1 && rows.length === 1 && rows[0] === at) {
    return '#REF!';
  }
  if (count === -1 && rows.length === 2 && rows[0] === at && rows[1] === at) {
    return '#REF!';
  }
  const moved = rows.map((row, index) => {
    if (count === 1) {
      return row >= at ? row + 1 : row;
    }
    // The end of a range steps up when its own row goes.
    return row > at || (row === at && index === 1) ? row - 1 : row;
  });
  return parts.map((part, index) => part![1] + moved[index]).join(':');
}

function moveFormula(
  formula: string,
  sheet: string,
  own: boolean,
  at: number,
  count: 1 | -1,
): string {
  const RANGE =
    /((?:'[^']+'|[A-Za-z_][\w.]*)!)?(\$?[A-Z]{1,3}\$?\d{1,7})(:\$?[A-Z]{1,3}\$?\d{1,7})?(?![\d(A-Za-z_])/g;
  return outsideQuotes(formula, piece =>
    piece.replace(
      RANGE,
      (whole, prefix = '', start, end = '', offset: number, text: string) => {
        if (/[\w.]/.test(text[offset - 1] ?? '')) {
          return whole;
        }
        const name = prefix.slice(0, -1).replace(/^'|'$/g, '').toLowerCase();
        return prefix
          ? name === sheet.toLowerCase()
            ? prefix + moveRows(start + end, at, count)
            : whole
          : own
            ? moveRows(start + end, at, count)
            : whole;
      },
    ),
  );
}
