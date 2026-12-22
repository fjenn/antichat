/**
 * A new tracker, log or planner sheet, made ready to use. The model writes
 * the columns and a sample row or two; a sheet to fill in also needs times
 * and dates Excel understands, the hours worked out by a formula, and empty
 * rows that already carry it. Only for sheets made from nothing: a table
 * copied from the user's file is never changed here.
 */
import {columnLetters, timeOf} from './amounts';
import {isTotalRow} from './totals';
import type {SheetData} from './xlsx';

/** "Keep track of my sleep", "a reading log", "Schlaftagebuch". */
export const wantsTracker = (text: string): boolean =>
  /(?<![\p{L}])(?:track(?:er|ers|ing|s)?|log(?:s|book|ging)?|journal|diary|planner|habits?|seguimiento|registro|registrar|diario|planificador|agenda|planer|suivi|registre|carnet|planificateur|acompanhar|acompanhamento|planejador|monitorare|bijhouden|bijhoudt)(?![\p{L}])|(?:tagebuch|protokoll|logbuch|tracker|logboek|dagboek)(?![\p{L}])|keep(?:ing)? (?:a )?(?:record|tabs)/iu.test(
    text,
  );

/** Rows a new log has, counting the header: a month of days. */
const ROWS = 31;

const DURATION =
  /hours|hrs\b|\bh\b|duration|length|slept|total time|time (?:slept|asleep|spent|worked)|minutes|\bmins?\b|dauer|stunden|horas|duraci[oó]n|dur[ée]e|heures|\bore\b|durata|uren|\bduur\b/i;
const MINUTES = /minut|\bmins?\b/i;
const TIME =
  /time|bed|wake|woke|\bup\b|start|\bend|begin|finish|\bfrom\b|\bto\b|\bin\b|\bout\b|clock|arriv|leav|depart|sleep|asleep|uhrzeit|beginn|ende|\bvon\b|\bbis\b|hora|inicio|\bfin\b|desde|hasta|heure|d[ée]but|entr[ée]e|sortie|\bora\b|tijd/i;
const START =
  /bed|start|begin|\bfrom\b|\bin\b|sleep|asleep|arriv|clock.?in|beginn|\bvon\b|inicio|desde|d[ée]but|entr/i;
const END =
  /wake|woke|\bup\b|\bend|finish|\bto\b|\bout\b|stop|leav|depart|clock.?out|ende|\bbis\b|\bfin\b|hasta|sortie|salida/i;
/** Not a time, whatever else the name says: "Sleep quality". */
const NOT_TIME =
  /quality|rating|score|mood|notes?\b|comment|feel|how|type|kind/i;
const DATE = /date|\bday\b|datum|fecha|\bdata\b|\bjour\b|\bdag\b|\btag\b/i;

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

/** "21.12.2026", "Dec 21, 2026", "2026/12/21" → "2026-12-21"; null if unsure. */
export function isoDate(text: string): string | null {
  const t = text.trim();
  const pad = (n: number) => String(n).padStart(2, '0');
  const make = (y: number, m: number, d: number): string | null => {
    const iso = `${y}-${pad(m)}-${pad(d)}`;
    return m >= 1 &&
      m <= 12 &&
      d >= 1 &&
      new Date(Date.UTC(y, m - 1, d)).toISOString().startsWith(iso)
      ? iso
      : null;
  };
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t);
  if (m) {
    return make(+m[1], +m[2], +m[3]);
  }
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t);
  if (m) {
    return make(+m[3], +m[2], +m[1]);
  }
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) {
    // 12/21 is December; 03/04 could be either and stays as written.
    return +m[1] > 12
      ? make(+m[3], +m[2], +m[1])
      : +m[2] > 12
        ? make(+m[3], +m[1], +m[2])
        : null;
  }
  const month = (name: string) =>
    MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  m =
    /^(?:[A-Za-z]+,?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(
      t,
    );
  if (m && month(m[1])) {
    return make(+m[3], month(m[1]), +m[2]);
  }
  m =
    /^(?:[A-Za-z]+,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/.exec(
      t,
    );
  if (m && month(m[2])) {
    return make(+m[3], month(m[2]), +m[1]);
  }
  return null;
}

/** The references to row `row` in a formula, made to point at `to`. */
function moved(formula: string, row: number, to: number): string {
  return formula.replace(
    /(?<![A-Za-z_$])(\$?[A-Z]{1,3})(\d+)(?![\d(])/g,
    (ref, col: string, n: string) => (+n === row ? `${col}${to}` : ref),
  );
}

/** "=B2*C2" with B2 and C2 empty would read 0: a row not filled in is empty. */
function guarded(formula: string, row: number): string {
  const refs = [
    ...new Set(
      [...formula.matchAll(/(?<![A-Za-z_$])\$?([A-Z]{1,3})(\d+)(?![\d(])/g)]
        .filter(ref => +ref[2] === row)
        .map(ref => `${ref[1]}${row}`),
    ),
  ];
  return refs.length
    ? `=IF(COUNTA(${refs.join(',')})=0,"",${formula.slice(1)})`
    : formula;
}

/**
 * The sheet as a log to fill in. `columns` tells the writer the kind of each
 * column, so a time typed later is a time and a date a date.
 */
export function asTracker(sheet: SheetData): SheetData {
  // "| Sleep Tracker | | |" above the real headers: the sheet's name says it.
  const cells = (row: string[]) => row.filter(cell => cell.trim()).length;
  const lead = sheet.rows.findIndex(row => cells(row) >= 2);
  if (lead > 0 && sheet.rows.slice(0, lead).every(row => cells(row) <= 1)) {
    sheet = {...sheet, rows: sheet.rows.slice(lead)};
  }
  const [header, ...body] = sheet.rows;
  if (!header || header.length < 2) {
    return sheet;
  }
  const width = header.length;
  const totalAt = body.findIndex(isTotalRow);
  if (totalAt >= 0 && totalAt !== body.length - 1) {
    // Totals between sections: a layout of its own, not a log.
    return sheet;
  }
  const total = totalAt >= 0 ? body[totalAt] : null;
  // "[date]", "<hours>": a gap the user fills in, so an empty cell here.
  const samples = (total ? body.slice(0, -1) : body)
    .map(row =>
      Array.from({length: width}, (_, c) =>
        /^\s*[[<{(].*[\]>})]\s*$|^\s*(?:\.{2,}|…|tbd)\s*$/i.test(row[c] ?? '')
          ? ''
          : (row[c] ?? ''),
      ),
    )
    .filter(row => row.some(cell => cell.trim()));
  const values = (c: number) =>
    samples.map(row => row[c].trim()).filter(Boolean);
  const plain = (c: number) => values(c).every(v => !v.startsWith('='));

  const columns: Array<string | undefined> = Array(width).fill(undefined);
  const name = header.map(cell => cell.trim());
  const duration = name.findIndex(
    (head, c) => DURATION.test(head) && values(c).every(v => /^[=\d]/.test(v)),
  );
  const times = name
    .map((head, c) => c)
    .filter(c => {
      if (c === duration || !plain(c)) {
        return false;
      }
      const filled = values(c);
      return filled.length
        ? filled.every(v => timeOf(v))
        : TIME.test(name[c]) && !DATE.test(name[c]) && !NOT_TIME.test(name[c]);
    });
  times.forEach(c => {
    columns[c] = values(c).some(v => timeOf(v)?.twelve) ? 'time12' : 'time';
  });
  name.forEach((head, c) => {
    const filled = values(c);
    if (
      columns[c] ||
      c === duration ||
      !plain(c) ||
      !(filled.length ? filled.every(isoDate) : DATE.test(head))
    ) {
      return;
    }
    columns[c] = 'date';
    samples.forEach(row => {
      row[c] = isoDate(row[c]) ?? row[c];
    });
  });

  // Bedtime and wake-up, start and end: the hours between them.
  const start = times.find(c => START.test(name[c]) && !END.test(name[c]));
  const end = times.find(c => c !== start && END.test(name[c]));
  const pair =
    start !== undefined && end !== undefined
      ? [start, end]
      : times.length === 2
        ? times
        : null;
  const formulas: Array<((row: number) => string) | undefined> =
    Array(width).fill(undefined);
  if (pair && duration >= 0) {
    const [s, e] = pair.map(c => columnLetters(c + 1));
    const scale = MINUTES.test(name[duration]) ? 1440 : 24;
    formulas[duration] = row =>
      `=IF(COUNT(${s}${row},${e}${row})<2,"",ROUND(MOD(${e}${row}-${s}${row},1)*${scale},${scale === 24 ? 2 : 0}))`;
    columns[duration] = scale === 24 ? 'decimal' : 'number';
  }
  // A formula the model wrote in every row goes on down the column.
  name.forEach((_, c) => {
    if (formulas[c] || !samples.length) {
      return;
    }
    const last = samples.length + 1;
    const formula = samples[samples.length - 1][c].trim();
    if (
      !formula.startsWith('=') ||
      moved(formula, last, 0) === formula ||
      samples.some((row, i) => row[c].trim() !== moved(formula, last, i + 2))
    ) {
      return;
    }
    formulas[c] = row =>
      row > last
        ? guarded(moved(formula, last, row), row)
        : moved(formula, last, row);
  });

  const filled = samples.map((row, i) =>
    row.map((cell, c) => formulas[c]?.(i + 2) ?? cell),
  );
  const log =
    columns.includes('date') && values(columns.indexOf('date')).length;
  const extra =
    samples.length <= 5 || log ? Math.max(0, ROWS - 1 - samples.length) : 0;
  const empty = Array.from({length: extra}, (_, i) =>
    Array.from(
      {length: width},
      (__, c) => formulas[c]?.(samples.length + 2 + i) ?? '',
    ),
  );
  const rows = [header, ...filled, ...empty];
  if (total) {
    // Its sums reach the last row there is now.
    const before = samples.length + 1;
    const after = before + extra;
    rows.push(
      total.map(cell =>
        cell.startsWith('=')
          ? cell.replace(
              /(\$?[A-Z]{1,3}\$?)(\d+):(\$?[A-Z]{1,3}\$?)(\d+)/g,
              (range, a: string, from: string, b: string, to: string) =>
                +to === before ? `${a}${from}:${b}${after}` : range,
            )
          : cell,
      ),
    );
  }
  return {...sheet, rows, columns};
}
