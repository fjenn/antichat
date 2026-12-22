/**
 * Works out the formulas of a workbook and stores the results beside them.
 * Excel does this itself on opening, but previews, other apps and the model
 * read the stored result: without this a new total is blank and an old one
 * wrong. A formula the parser does not know loses its stored result only if
 * it had none of its own to keep.
 */
import {
  NS,
  kid,
  kids,
  all,
  remove,
  type OfficePackage,
  type XEl,
} from './edit/package';

/** More formulas than this stay for Excel to work out. */
const MAX_FORMULAS = 4000;

type Value = number | string | boolean | null;

const REF = /^([A-Z]{1,3})(\d+)$/;
const column = (letters: string): number =>
  [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);

export function recalculate(
  pkg: OfficePackage,
  sheets: Array<{name: string; path: string}>,
): void {
  const cells = new Map<string, Map<number, Map<number, XEl>>>();
  const formulas: Array<{
    sheet: string;
    path: string;
    row: number;
    col: number;
    cell: XEl;
  }> = [];
  for (const sheet of sheets) {
    const rows = new Map<number, Map<number, XEl>>();
    cells.set(sheet.name.toLowerCase(), rows);
    for (const cell of all(pkg.read(sheet.path).documentElement, 'c')) {
      const at = REF.exec(cell.getAttribute('r') ?? '');
      if (!at) {
        continue;
      }
      const row = Number(at[2]);
      const col = column(at[1]);
      if (!rows.has(row)) {
        rows.set(row, new Map());
      }
      rows.get(row)!.set(col, cell);
      if (kid(cell, 'f')) {
        formulas.push({sheet: sheet.name, path: sheet.path, row, col, cell});
      }
    }
  }
  if (!formulas.length || formulas.length > MAX_FORMULAS) {
    return;
  }
  const shared = pkg.has('xl/sharedStrings.xml')
    ? kids(pkg.read('xl/sharedStrings.xml').documentElement, 'si')
    : [];
  const done = new Map<XEl, Value>();
  const busy = new Set<XEl>();
  let parser: any;

  const stored = (cell: XEl): Value => {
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
      return shared[Number(v)]
        ? all(shared[Number(v)], 't')
            .map(t => t.textContent)
            .join('')
        : null;
    }
    return type === 'n' ? Number(v) : type === 'b' ? v === '1' : v;
  };

  const compute = (
    cell: XEl,
    sheet: string,
    row: number,
    col: number,
  ): Value => {
    if (done.has(cell)) {
      return done.get(cell)!;
    }
    const f = kid(cell, 'f');
    if (
      !f ||
      !f.textContent ||
      f.getAttribute('t') === 'array' ||
      busy.has(cell)
    ) {
      return stored(cell);
    }
    busy.add(cell);
    let value: Value;
    try {
      const result = parser.parse(f.textContent, {sheet, row, col});
      // The parser reports an unknown function or a fault as an object.
      value =
        result !== null && typeof result === 'object' ? stored(cell) : result;
    } catch {
      value = stored(cell);
    }
    busy.delete(cell);
    done.set(cell, value);
    return value;
  };
  const at = (sheet: string, row: number, col: number): Value => {
    const cell = cells.get(String(sheet).toLowerCase())?.get(row)?.get(col);
    return cell ? compute(cell, sheet, row, col) : null;
  };

  const FormulaParser = require('fast-formula-parser');
  parser = new FormulaParser({
    onCell: ({sheet, row, col}: any) => at(sheet, row, col),
    onRange: ({sheet, from, to}: any) => {
      const rows = cells.get(String(sheet).toLowerCase());
      const lastRow = Math.min(to.row, Math.max(0, ...(rows?.keys() ?? [])));
      const out: Value[][] = [];
      for (let r = from.row; r <= lastRow; r++) {
        const line: Value[] = [];
        const lastCol = Math.min(
          to.col,
          Math.max(from.col, ...(rows?.get(r)?.keys() ?? [from.col])),
        );
        for (let c = from.col; c <= lastCol; c++) {
          line.push(at(sheet, r, c));
        }
        out.push(line);
      }
      return out;
    },
  });

  for (const {sheet, path, row, col, cell} of formulas) {
    const value = compute(cell, sheet, row, col);
    if (value === stored(cell) || value === null || value === undefined) {
      continue;
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      continue;
    }
    kids(cell, 'v').forEach(remove);
    const v = cell.ownerDocument.createElementNS(NS.s, 'v');
    if (typeof value === 'number') {
      // 0.1 + 0.2 as Excel stores it.
      v.textContent = String(Number(value.toPrecision(15)));
      cell.removeAttribute('t');
    } else {
      v.textContent = typeof value === 'boolean' ? (value ? '1' : '0') : value;
      cell.setAttribute('t', typeof value === 'boolean' ? 'b' : 'str');
    }
    cell.appendChild(v);
    pkg.write(path);
  }
}
