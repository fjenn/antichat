/**
 * What the request itself settles, so it does not depend on a small model's
 * arithmetic or aim: a figure is a formula, a thing that is not in the sheet
 * is not swapped for another, "the last paragraph" is the last one.
 */
import {translatedDeck, type Slide} from './translated';
import {UnsureError} from './unsure';
import {
  asksForNewWords,
  asksForTone,
  asksToAdd,
  asksToDelete,
  asksToReword,
  languageOf,
  onlyAsks,
  percentOf,
  plainlyDeletes,
  rewritesAll,
  stepOf,
  translatesAll,
  sharedWords,
  speaksOf,
} from '../intent';
import {alike, asChanges, linesOf, lostFigures, spread} from './changed';
import {closing} from './docx';
import type {Format} from './index';
import {normalizeOperation, type Operation} from './normalize';
import {EditError} from './package';
import {formulaOf, swapOf} from './plain';
import {SHORTER, onlySection, sectionNamed} from './section';

const read = (edit: unknown, format: Format): Operation | null => {
  try {
    return normalizeOperation(edit, format);
  } catch {
    return null;
  }
};

const plainText = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const blank = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  String(value).trim() === '' ||
  (typeof value === 'object' && Object.values(value as object).every(blank));

/** "… of the telescope to 99", in the languages of the app. */
const THING =
  /(?<![\p{L}\p{N}])(?:of|for|von|vom|für|de|del|du|da|do|di|van|voor)\s+(?:(?:the|der|die|das|den|dem|el|la|le|los|les|o|a|il|de|het)\s+)?([\p{L}-]{4,})\s+(?:to|auf|a|à|para|op|naar)\s+[^\p{L}\s]?\d/iu;
const ANY =
  /^(?:item|items|product|products|everything|each|every|them|these|those|this|that|cheapest|column|last|first|rest|alle|alles|jede\w*|todo\w*|tout\w*|tutt\w*|allemaal)$/iu;

function missingThing(lines: string[], said: string): string | null {
  const word = THING.exec(said)?.[1];
  if (!word || ANY.test(word) || lines.some(line => line.startsWith('…'))) {
    return null;
  }
  const start = word.toLowerCase().slice(0, 4);
  const known =
    lines
      .join(' ')
      .toLowerCase()
      .match(/\p{L}+/gu) ?? [];
  return known.some(other => other.startsWith(start)) ? null : word;
}

/**
 * "The parking fee" when the file has a fee but nothing about parking: small
 * models then change the other fee.
 */
const KIND =
  /(?<![\p{L}\p{N}])(?:change|set|update|raise|lower|increase|reduce|make|put|ändere?|setze?|erhöhe?|senke?|wijzig|verander|zet|verhoog|verlaag)\s+(?:the|our|my|die|der|das|den|unsere\w*|meine\w*|de|het|onze|mijn)\s+([\p{L}-]{4,})\s+([\p{L}-]{3,})\s+(?:to|at|auf|op|naar)(?![\p{L}\p{N}])/iu;
const PLAIN =
  /^(?:new|old|current|present|total|whole|first|second|third|last|next|monthly|weekly|daily|yearly|annual|main|other|actual|full|final|original|neue\w*|alte\w*|aktuelle\w*|erste\w*|letzte\w*|nächste\w*|monatliche\w*|nieuwe|oude|huidige|eerste|laatste|volgende|maandelijkse)$/iu;

function otherKind(
  lines: string[],
  said: string,
): {name: string; sure: boolean} | null {
  const [, kind, thing] = KIND.exec(said) ?? [];
  if (!kind || PLAIN.test(kind) || lines.some(line => line.startsWith('…'))) {
    return null;
  }
  const known =
    lines
      .join(' ')
      .toLowerCase()
      .match(/\p{L}+/gu) ?? [];
  const has = (word: string) =>
    known.some(other => other.startsWith(word.toLowerCase().slice(0, 4)));
  // With neither in it the file may have other words for it.
  return has(kind) ? null : {name: `${kind} ${thing}`, sure: has(thing)};
}

/** Words that say which one without naming it. */
const POINTS_AT =
  /\d|(?<![\p{L}\p{N}])(?:first|second|third|last|all|every|each|empty|blank|double|duplicate\w*|same|cheap\w*|expensive|highest|lowest|most|least|more|less|under|over|below|above|before|after|than|it|that|them|those|these|row|line|one|ones|top|bottom|zero|without|only|total)(?![\p{L}\p{N}])/iu;

/**
 * Something is deleted that the request says nothing about: what it did name
 * is not in the file, and the model took the next best thing.
 */
function unrelated(gone: string[], lines: string[], said: string): boolean {
  if (POINTS_AT.test(said.replace(/(?:paragraph|section|part)s?/gi, ''))) {
    return false;
  }
  const language = languageOf(said);
  if (language && language !== 'English') {
    return false;
  }
  const words = (text: string) =>
    (text.toLowerCase().match(/\p{L}{3,}/gu) ?? []).map(w => w.slice(0, 4));
  const asked = new Set(words(said));
  const all = new Set(words(lines.join(' ')));
  const about = gone.some(text => words(text).some(w => asked.has(w)));
  // Without any link the request may still use other words for it, but then
  // at least something in it is found in the file.
  return !about && ![...asked].some(w => all.has(w) && !COMMON.has(w));
}
const COMMON = new Set(
  'the and for from this that with remo dele list para sect part abou item file docu take out row poin line not any more long need want plea can you get rid our have does give'.split(
    ' ',
  ),
);
export {UnsureError} from './unsure';
const unsure = (what: string): never => {
  throw new UnsureError(
    `"${what.slice(0, 60)}" does not mention what the user wants removed. If the file has nothing about that, tell the user so and remove nothing. Only if this is exactly what the user means, send the same call again`,
  );
};

const REMOVES =
  /(?:^|[\s,.])(?:remove|delete|get rid of|take out|leave out|drop|erase|entfern\w*|lösch\w*|streich\w*|elimina\w*|borra\w*|quita\w*|supprime\w*|enl[eè]ve\w*|retire\w*|remova|apag\w*|rimuovi|cancella|togli|verwijder\w*|schrap)\s+([^.,;\n]+)/iu;
const GENERAL =
  /^(?:greetings?|salutation|signature|intro\w*|opening|closing|ending|conclusion|heading|headline|title|name|names|date|dates|year|number|numbers|price|prices|phone|mail|email|address|contact|details|footer|header|note|notes|names?|subtitle|caption|picture|image|logo|the|a|an|our|my|this|that|all|any|of|and|or|from|about|with|for|on|in|bit|part|section|paragraph|chapter|sentence|text|slide|slides|page|point|bullet|row|column|line|item|entry|word|words|file|document|list|sheet|table|deck|presentation|please|again|too|also|completely|entirely|whole|entire|there|here|der|die|das|den|dem|des|über|aus|und|von|vom|mit|absatz|abschnitt|folie|zeile|spalte|satz|bitte|del|los|las|una|por|favor|con|sobre|párrafo|sección|diapositiva|fila|columna|les|des|une|sur|avec|paragraphe|diapositive|ligne|colonne|dos|uma|com|parágrafo|seção|linha|coluna|gli|dei|della|paragrafo|sezione|riga|colonna|het|een|van|over|met|alinea|sectie|dia|rij|kolom|regel|graag)$/u;

/** "Remove the salt" when nothing in the file mentions salt. */
function nothingAbout(lines: string[], said: string): string | null {
  const what = REMOVES.exec(said)?.[1];
  if (
    !what ||
    POINTS_AT.test(what) ||
    lines.some(line => line.startsWith('…') || line.includes('not shown'))
  ) {
    return null;
  }
  const named = (what.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter(
    word => !GENERAL.test(word),
  );
  const text = lines.join(' ').toLowerCase();
  return named.length && !named.some(word => text.includes(word.slice(0, 4)))
    ? named.join(' ')
    : null;
}

interface Cell {
  ref: string;
  text: string;
}
const cellsIn = (line: string): Cell[] =>
  line.split(/\s{2,}(?=[A-Z]{1,3}\d+=)/).flatMap(cell => {
    const found = /^([A-Z]{1,3}\d+)=([\s\S]*)$/.exec(cell.trim());
    return found ? [{ref: found[1], text: found[2].trim()}] : [];
  });

/** "Rename kiln to Small kiln": the one cell that says so. */
function renamed(
  ops: Array<Operation | null>,
  lines: string[],
  said: string,
): unknown[] | null {
  const swap = swapOf(
    lines.flatMap(cellsIn).map(cell => cell.text),
    said,
  );
  if (!swap || !/\p{L}/u.test(swap.find)) {
    return null;
  }
  const same = lines
    .flatMap(cellsIn)
    .filter(cell => cell.text.toLowerCase() === swap.find.toLowerCase());
  const sheet = ops.find(op => op?.sheet)?.sheet;
  return same.length !== 1 || lines.some(line => line.startsWith('…'))
    ? null
    : /^[A-Z]+1$/.test(same[0].ref)
      ? [
          {
            action: 'rename_column',
            sheet,
            column: same[0].text,
            header: swap.replace,
          },
        ]
      : [
          {
            action: 'set_cell',
            sheet,
            cell: same[0].ref,
            value: swap.replace,
          },
        ];
}

/** Columns every row has a text in, that a new row says nothing about. */
function leftOpen(op: Operation, lines: string[], said: string): string[] {
  const rows = lines.filter(line => /^A\d+=/.test(line)).map(cellsIn);
  const [head, ...data] = rows;
  if (!head || data.length < 2 || Array.isArray(op.values)) {
    return [];
  }
  const body = data.filter(
    row => !row.some(cell => /^(?:grand |sub)?total/i.test(cell.text)),
  );
  const column = (cell: Cell) => cell.ref.replace(/\d+/, '');
  const given = new Set(
    Object.keys(op.values ?? {}).map(name => name.trim().toLowerCase()),
  );
  return head
    .filter(
      cell =>
        !given.has(cell.text.toLowerCase()) &&
        !given.has(column(cell).toLowerCase()) &&
        !(op.row && cell === head[0]) &&
        body.every(row => {
          const text = row.find(one => column(one) === column(cell))?.text;
          return (
            !!text &&
            !text.startsWith('=') &&
            // A figure only when the user speaks of it: "at table 1".
            (/\p{L}/u.test(text) || isNamed(cell.text, said))
          );
        }),
    )
    .map(cell => cell.text);
}

const EVERYWHERE =
  /(?<![\p{L}\p{N}])(?:everywhere|all|every|each|both|always|überall|alle\w*|jede\w*|beide\w*|tod[oa]s|cada|siempre|partout|tou(?:s|tes)|chaque|sempre|ovunque|tutt[ie]|ogni|overal|elke?)(?![\p{L}\p{N}])/iu;

const WORKED_OUT =
  /%|×|(?<![\p{L}\p{N}])(?:times|earn\w*|worth|multipl\w*|percent\w*|vat|tax|totals?|sum|margin|profit|average|difference|calculat\w*|mal|prozent|mwst|steuer|summe|gewinn|berechn\w*|por|iva|impuesto|suma|margen|calcul\w*|fois|tva|somme|marge|vezes|imposto|soma|per|imposta|somma|keer|btw|totaal|bereken\w*)(?![\p{L}\p{N}])/iu;
const TOTAL =
  /(?<![\p{L}\p{N}])(?:totals?|sum|summe|gesamt\w*|suma|somme|soma|totale|somma|totaal|som)(?![\p{L}\p{N}])/iu;

/** What the row of an edit is called. */
function rowLabel(op: Operation, lines: string[]): string {
  const row = String(op.row ?? Object.values(op.match ?? {})[0] ?? '')
    .trim()
    .replace(/^A(?=\d+$)/i, '');
  if (!/^\d+$/.test(row)) {
    return row;
  }
  const line = lines.find(one => one.startsWith(`A${row}=`));
  return line ? (cellsIn(line)[0]?.text ?? '') : '';
}

/** "Wim left the team" names the row "Wim". */
function isNamed(label: string, said: string): boolean {
  const words = (text: string) =>
    (text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).map(word =>
      word.slice(0, 6),
    );
  const asked = new Set(words(said));
  const own = words(label);
  return own.length > 0 && own.every(word => asked.has(word));
}

/** The average of the columns a formula names; small models forget to divide. */
function averageOf(
  headers: string[],
  said: string,
  formula: unknown,
): string | undefined {
  if (
    !formula ||
    !/(?<![\p{L}])(?:averages?|mean|durchschnitt|promedio|media|moyenne|média|gemiddelde?)(?![\p{L}])/iu.test(
      said,
    ) ||
    /average/i.test(String(formula))
  ) {
    return undefined;
  }
  const text = String(formula).toLowerCase();
  const used = headers.filter(
    (name, i) =>
      (name && text.includes(name.toLowerCase())) ||
      new RegExp(`(?<![a-z])${String.fromCharCode(97 + i)}\\d+`).test(text),
  );
  return used.length > 1
    ? `=(${used.map(name => `{${name}}`).join('+')})/${used.length}`
    : undefined;
}

/** "A4=Yaris  B4=2016" or "Yaris | 2016": the name of the row. */
const firstCell = (row: string): string =>
  row
    .replace(/^\s*\|?\s*/, '')
    .replace(/^[A-Z]{1,2}\d+=/, '')
    .split(/ \| |\s+[A-Z]{1,2}\d+=/)[0]
    .trim();

/** Sold, used, broken: so many fewer of them. */
const LESS =
  /(?<![\p{L}])(?:sold|used(?: up)?|lost|broke|gave away|threw away|ran out of|verkauft|vendid\w*|vendu\w*|vendut\w*|verkocht) (\d+)(?![\d.,%])/iu;
const IN_STOCK =
  /stock|pieces|left|quantity|qty|available|inventory|amount|units|bestand|menge|voorraad|aantal|cantidad|quantité|quantità|quantidade/i;

/** What the cell of an edit holds now. */
function cellOf(op: Operation, rows: string[], heads: Cell[]): string | null {
  const ref = (row: string, column: string) =>
    cellsIn(rows.find(line => line.startsWith(`A${row}=`)) ?? '').find(
      cell => cell.ref === `${column}${row}`,
    )?.text ?? null;
  const at = /^([A-Z]{1,2})(\d+)$/i.exec(String(op.cell ?? ''));
  if (at) {
    return ref(at[2], at[1].toUpperCase());
  }
  const name = String(op.column ?? '').trim();
  const head = heads.find(
    cell => cell.text.toLowerCase() === name.toLowerCase(),
  );
  const column = head
    ? head.ref.replace(/\d+/, '')
    : /^[A-Z]{1,2}$/i.test(name)
      ? name.toUpperCase()
      : '';
  const label = String(op.row ?? '').trim();
  const number =
    /^[A-Z]{0,2}(\d+)$/i.exec(label)?.[1] ??
    rows
      .map(line => cellsIn(line)[0])
      .find(cell => cell?.text.toLowerCase() === label.toLowerCase())
      ?.ref.slice(1);
  return column && number ? ref(number, column) : null;
}

/**
 * The number of the one row an edit means: "Power February", or "Power" when
 * the message also says February.
 */
function rowMeant(
  label: string,
  lines: string[],
  said: string,
  /** What the cell gets: that figure says nothing about the row. */
  value?: unknown,
): number | undefined {
  const wordsOf = (text: string) =>
    text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const asked = wordsOf(label);
  const rows = lines
    .filter(line => /^A(?!1=)\d+=/.test(line))
    .map(line => ({
      number: Number(/^A(\d+)/.exec(line)![1]),
      cells: cellsIn(line),
    }));
  if (
    !asked.length ||
    /^[A-Z]{0,2}\d+$/i.test(label.trim()) ||
    EVERYWHERE.test(said) ||
    /(?<![\p{L}])both(?![\p{L}])/iu.test(said)
  ) {
    return undefined;
  }
  const fits = rows.filter(row => {
    const own = new Set(row.cells.flatMap(cell => wordsOf(cell.text)));
    return asked.every(word => own.has(word));
  });
  let near = fits;
  if (fits.length === 1 && !/^\p{L}+$/u.test(label.trim())) {
    // "Sofie 10" for a message about week 11: look at all of Sofie's rows.
    const name = fits[0].cells[0]?.text.toLowerCase();
    near = rows.filter(row => row.cells[0]?.text.toLowerCase() === name);
  }
  if (near.length < 2) {
    const whole = rows.some(row =>
      row.cells.some(cell => cell.text.toLowerCase() === label.toLowerCase()),
    );
    return whole ? undefined : fits[0]?.number;
  }
  const told = new Set(wordsOf(said));
  const score = near.map(
    row =>
      row.cells.filter(cell =>
        /^\d+$/.test(cell.text)
          ? told.has(cell.text) && cell.text !== String(value ?? '')
          : /\p{L}{3}/u.test(cell.text) && isNamed(cell.text, said),
      ).length,
  );
  const best = Math.max(...score);
  return score.filter(one => one === best).length === 1
    ? near[score.indexOf(best)].number
    : near === fits
      ? undefined
      : fits[0].number;
}

/** "The order after 1010", "row 3": the number is no name of the row. */
const BESIDE =
  /(?<![\p{L}])(?:after|before|next|previous|above|below|under|last|first|except|than|between|same|copy|rows?|lines?|nach|vor|nächste\w*|letzte\w*|erste\w*|zeilen?|después|antes|siguiente|últim\w*|primer\w*|filas?|après|avant|suivante?|derni\w*|premi\w*|lignes?|depois|próxim\w*|linhas?|dopo|prima|prossim\w*|ultim\w*|righ[ae]|na|voor|volgende|laatste|eerste|rijen|rij)(?![\p{L}])/iu;

/**
 * "Set the region of order 1010" and the model changes 1009: the number of the
 * sheet's row the message names. Null when the edit is right or it is not clear.
 */
function rowNumbered(
  op: Operation | null,
  lines: string[],
  said: string,
): {row: number; label: string; instead: string} | null {
  if (op?.op !== 'set_cell' || EVERYWHERE.test(said) || BESIDE.test(said)) {
    return null;
  }
  const rows = lines.filter(line => /^A(?!1=)\d+=/.test(line)).map(cellsIn);
  const told = new Set(said.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  const named = (text: string) =>
    /\d/.test(text) &&
    text !== String(op.value ?? '').trim() &&
    (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).every(word =>
      told.has(word),
    );
  const meant = rows.filter(row => named(row[0]?.text ?? ''));
  const given = String(op.row ?? '').trim();
  const label = op.cell
    ? (rows.find(
        row => row[0]?.ref.slice(1) === String(op.cell).replace(/\D+/g, ''),
      )?.[0]?.text ?? '')
    : // "1009" is no row of the sheet, but the name of one.
      rowLabel(op, lines) || given;
  const now = rows.find(row => row[0]?.text === label);
  if (
    meant.length !== 1 ||
    !now ||
    now === meant[0] ||
    !/\d/.test(label) ||
    // "Set the price of 3 lamps": the lamp is named, the 3 is a number.
    (meant[0][0].text.length < 3 && given !== meant[0][0].text) ||
    now
      .slice(1)
      .some(cell => /\p{L}{3}/u.test(cell.text) && isNamed(cell.text, said))
  ) {
    return null;
  }
  return {
    row: Number(meant[0][0].ref.slice(1)),
    label: meant[0][0].text,
    instead: label,
  };
}

function forSheet(
  edits: unknown[],
  lines: string[],
  said: string,
  sure: boolean,
): unknown[] {
  const missing = missingThing(lines, said);
  if (missing && !asksToAdd(said)) {
    throw new EditError(
      `there is no "${missing}" in the file. Tell the user that and ask which one is meant; do not change or add anything else`,
    );
  }

  let totals = 0;
  const list = edits.flatMap(given => {
    const o = given as Record<string, unknown> | null;
    // "Yaris | 2016 | 8700": the row by all of its cells.
    const edit =
      typeof o?.row === 'string' && /[|=]/.test(o.row)
        ? {...o, row: firstCell(o.row)}
        : given;
    const row =
      /^(?:add|append|insert|new)_?row$/i.test(
        String(o?.action ?? o?.op ?? ''),
      ) &&
      blank(o?.values) &&
      blank(o?.value) &&
      blank(o?.cells);
    if (!row || !TOTAL.test(said)) {
      return [edit];
    }
    totals += 1;
    return totals === 1 ? [{action: 'add_total_row', sheet: o?.sheet}] : [];
  });

  const labels = lines
    .filter(line => /^A(?!1=)\d+=/.test(line))
    .map(line => cellsIn(line)[0]?.text ?? '');
  const meant = labels.filter(label => isNamed(label, said));
  list.forEach((edit, i) => {
    const raw = edit as Record<string, unknown> | null;
    const number =
      /row|cell/i.test(String(raw?.action ?? raw?.op ?? '')) &&
      typeof raw?.row === 'string'
        ? rowMeant(raw.row, lines, said, raw.value)
        : undefined;
    if (number !== undefined) {
      list[i] = {...raw, row: number};
    }
  });
  if (list.length === 1) {
    const op = read(list[0], 'xlsx');
    const right = rowNumbered(op, lines, said);
    if (right && !sure) {
      throw new UnsureError(
        `the user said "${right.label}", and this changes "${right.instead}". Send the call again with the row "${right.label}"`,
      );
    }
    if (right) {
      const column = /^[A-Z]+/i.exec(String(op!.cell ?? ''))?.[0];
      list[0] = {
        ...op!,
        cell: undefined,
        match: undefined,
        action: 'set_cell',
        row: right.row,
        ...(column ? {column: column.toUpperCase()} : {}),
      };
    }
  }
  if (list.length > 1) {
    // Whole rows sent back: only the cells that change count.
    const heads = cellsIn(lines.find(line => /^A1=/.test(line)) ?? '');
    const fresh = list.filter(edit => {
      const op = read(edit, 'xlsx');
      const was = op?.op === 'set_cell' ? cellOf(op, lines, heads) : null;
      return (
        was === null ||
        was.toLowerCase() !== String(op!.value ?? '').toLowerCase()
      );
    });
    if (fresh.length && fresh.length < list.length) {
      list.splice(0, list.length, ...fresh);
    }
  }
  if (!asksToDelete(said)) {
    // Beside the cell that changes, a row goes that nobody spoke of.
    const set = list.some(edit => read(edit, 'xlsx')?.op === 'set_cell');
    for (let i = list.length - 1; set && i >= 0; i--) {
      if (read(list[i], 'xlsx')?.op === 'delete_row') {
        list.splice(i, 1);
      }
    }
  }
  list.forEach((edit, i) => {
    const raw = edit as Record<string, unknown> | null;
    const header = String(raw?.column ?? '');
    // {"column":"Dish","header":"Dish","value":"Tomato soup"}: the new words.
    const value = [raw?.header, raw?.name, raw?.value, raw?.to].find(
      one => !blank(one) && String(one).toLowerCase() !== header.toLowerCase(),
    );
    if (
      !/^(?:rename|change)_?(?:column|header)$/i.test(
        String(raw?.action ?? raw?.op ?? ''),
      ) ||
      !header ||
      blank(value) ||
      isNamed(header, said)
    ) {
      return;
    }
    // "Rename onion soup to…" is the cell that says so, not its column.
    const cells = lines
      .filter(line => /^A(?!1=)\d+=/.test(line))
      .flatMap(cellsIn)
      .filter(cell => /\p{L}{3}/u.test(cell.text) && isNamed(cell.text, said));
    if (cells.length === 1) {
      list[i] = {action: 'set_cell', cell: cells[0].ref, value};
    }
  });
  list.forEach((edit, i) => {
    const op = read(edit, 'xlsx');
    if (
      op?.op === 'delete_row' &&
      asksToDelete(said) &&
      list.length === 1 &&
      meant.length === 1 &&
      rowLabel(op, lines) !== meant[0] &&
      labels.includes(rowLabel(op, lines))
    ) {
      // Counted wrong: the row the message names.
      list[i] = {action: 'delete_row', row: meant[0]};
    }
  });
  const top = cellsIn(lines.find(line => /^A1=/.test(line)) ?? '').map(cell =>
    cell.text.toLowerCase(),
  );
  const filled = list.map(edit => read(edit, 'xlsx'));
  const fresh = String(filled[0]?.column ?? '');
  const sum = (op: Operation | null) =>
    [op?.formula, op?.value].find(value => /^=/.test(String(value ?? '')));
  if (
    filled.length > 1 &&
    fresh.length > 2 &&
    !top.includes(fresh.toLowerCase()) &&
    filled.every(
      op => op?.op === 'set_cell' && op.column === fresh && !!sum(op),
    )
  ) {
    // A new column, cell by cell.
    list.splice(0, list.length, {
      action: 'add_column',
      header: fresh,
      formula: sum(filled[0]),
    });
  }
  const ops = list.map(edit => read(edit, 'xlsx'));
  if (!sure && !EVERYWHERE.test(said)) {
    const times = new Map<string, number>();
    ops.forEach(op => {
      const label = op?.op === 'set_cell' ? rowLabel(op, lines) : '';
      if (labels.includes(label) && !isNamed(label, said)) {
        times.set(label, (times.get(label) ?? 0) + 1);
      }
    });
    const other = [...times].find(([, count]) => count > 1)?.[0];
    if (other) {
      throw new UnsureError(
        `the user did not mention "${other}". For someone or something new use {"action":"add_row","values":{...}}. Only if "${other}" is meant, send the same call again`,
      );
    }
  }
  const newRows = ops.filter(op => op?.op === 'append_row');
  if (newRows.length && !asksToDelete(said)) {
    // Beside the new row: the same row again, or an old one out.
    const seen = new Set<string>();
    for (let i = ops.length - 1; i >= 0; i--) {
      const key = JSON.stringify(ops[i]);
      if (
        ops[i]?.op === 'delete_row' ||
        (ops[i]?.op === 'append_row' && seen.has(key))
      ) {
        ops.splice(i, 1);
        list.splice(i, 1);
      }
      seen.add(key);
    }
    const row = JSON.stringify(newRows[0]);
    const left =
      newRows.length === 1 && !Array.isArray(newRows[0]!.values)
        ? (
            said.match(/(?<![\p{L}\d.,])\d+(?:[.,]\d+)?(?![\p{L}\d])/gu) ?? []
          ).filter(figure => !row.includes(figure))
        : [];
    const heads = cellsIn(lines.find(line => /^A1=/.test(line)) ?? '');
    const given = Object.keys(newRows[0]!.values ?? {}).length;
    if (!sure && left.length && given < heads.length) {
      throw new UnsureError(
        `the user also gave ${left.join(' and ')} and the new row does not have it. Put it in the column it belongs to: ${heads.map(cell => `"${cell.text}"`).join(', ')}`,
      );
    }
  }
  const gone = ops.filter(op => op?.op === 'delete_row');
  if (
    gone.length &&
    !asksToDelete(said) &&
    !gone.every(op => isNamed(rowLabel(op!, lines), said))
  ) {
    throw new EditError(
      'the user did not ask to delete a row. Change only what was asked',
    );
  }
  if (EVERYWHERE.test(said)) {
    const each = ops.map(op => {
      const label = String(op?.row ?? '')
        .trim()
        .toLowerCase();
      return op?.op === 'set_cell' && /\p{L}/u.test(label)
        ? lines.filter(line =>
            cellsIn(line).some(c => c.text.toLowerCase() === label),
          )
        : [];
    });
    if (each.some(rows => rows.length > 1)) {
      return list.flatMap((edit, i) =>
        each[i].length > 1
          ? each[i].map(line => ({
              ...ops[i]!,
              action: 'set_cell',
              row: Number(/^[A-Z]+(\d+)=/.exec(line)?.[1]),
            }))
          : [edit],
      );
    }
  }
  const name = renamed(ops, lines, said);
  if (name) {
    return name;
  }
  if (!sure && gone.length && !asksToDelete(said)) {
    const heading = cellsIn(lines.find(line => /^A1=/.test(line)) ?? '');
    throw new UnsureError(
      `removing the row loses all of it. If one of ${heading.map(cell => `"${cell.text}"`).join(', ')} changes by what the user says, set that cell instead with set_cell. Only if the row no longer belongs in the list, send the same call again`,
    );
  }
  const rows = lines.filter(line => /^A\d+=/.test(line));
  const heads = cellsIn(rows.find(line => /^A1=/.test(line)) ?? '');
  const step = stepOf(said);
  const less = LESS.exec(said);
  if (less) {
    ops.forEach((op, i) => {
      const was = Number(op?.op === 'set_cell' && cellOf(op, rows, heads));
      const head = heads.find(
        cell =>
          cell.text.toLowerCase() === String(op?.column).toLowerCase() ||
          cell.ref === `${String(op?.column).toUpperCase()}1`,
      );
      const now = was - Number(less[1]);
      if (head && IN_STOCK.test(head.text) && now >= 0) {
        list[i] = {...op, action: 'set_cell', value: now};
      }
    });
  }
  if (step) {
    // The app does the sum: "lower the Golf by 500".
    ops.forEach((op, i) => {
      const old = op?.op === 'set_cell' ? cellOf(op, rows, heads) : null;
      const was = Number(old);
      if (old && Number.isFinite(was) && Number.isFinite(Number(op!.value))) {
        list[i] = {...op, action: 'set_cell', value: step(was)};
      }
    });
  }
  const isText = (text: unknown) => /\p{L}/u.test(String(text ?? ''));
  ops.forEach(op => {
    // Small models count the first row of data as row 1.
    const first = /^(?:[A-Z]{1,3})?1$/i.test(String(op?.cell ?? op?.row ?? ''));
    if (
      op?.op === 'set_cell' &&
      first &&
      !blank(op.value) &&
      !isText(op.value) &&
      heads.length > 1 &&
      heads.every(cell => isText(cell.text))
    ) {
      throw new EditError(
        `row 1 has the headers (${heads.map(cell => cell.text).join(', ')}). Say the row by its name: {"action":"set_cell","row":${JSON.stringify(cellsIn(rows[1] ?? '')[0]?.text ?? 'Lamp')},"column":"...","value":...}`,
      );
    }
    const open =
      op?.op === 'append_row' && !sure ? leftOpen(op, lines, said) : [];
    if (open.length) {
      throw new UnsureError(
        `the new row has nothing for ${open.map(one => `"${one}"`).join(' and ')}, and every other row does. If the user said it, send the call again with it in "values"; if not, send the same call again`,
      );
    }
    if (op?.op === 'delete_row' && !/^\d+$/.test(String(op.row ?? ''))) {
      const name = String(op.row ?? Object.values(op.match ?? {})[0] ?? '');
      const row = rows.find(line =>
        line.toLowerCase().includes(`=${name.toLowerCase()}`),
      );
      if (!sure && name && row && unrelated([name], lines, said)) {
        unsure(name);
      }
    }
  });
  const added = ops.filter(op => op?.op === 'add_column') as Operation[];
  if (!added.length) {
    return list;
  }
  // "column E called Tax" comes as two new columns, "E" and "Tax".
  const letter = (name: unknown) => /^[A-Z]{1,2}$/.test(String(name));
  const main = added.find(op => !letter(op.header)) ?? added[0];
  // The name may only be in what the model wrote around it.
  const named = list
    .filter((_, i) => ops[i]?.op === 'add_column')
    .flatMap(edit => {
      const o = edit as Record<string, unknown>;
      return [o.header, o.name, o.title, o.column];
    })
    .find(name => !blank(name) && !letter(name));
  const header = String(
    letter(main.header) ? (named ?? main.header) : main.header,
  );
  const same = (name: unknown) =>
    String(name).toLowerCase() === header.toLowerCase() || letter(name);
  const columns = new Set(added.map(op => String(op.header).toLowerCase()));
  if (added.some(op => !same(op.header))) {
    // Several new columns: too many guesses.
    return list;
  }
  const typed = ops.filter(
    op =>
      op?.op === 'set_cell' &&
      ((blank(op.column) && blank(op.cell)) ||
        String(op.column).toLowerCase() === header.toLowerCase() ||
        columns.has(String(op.column).toLowerCase())),
  ) as Operation[];
  const percent = percentOf(said, header);
  const headers = (lines.find(line => /^A1=/.test(line)) ?? '')
    .split(/\s{2,}/)
    .map(cell => cell.replace(/^[A-Z]+\d+=/, ''));
  const spelled = formulaOf(headers, said);
  const given = added.find(op => op.formula)?.formula;
  const formula =
    spelled ??
    averageOf(headers, `${said} ${header}`, given) ??
    (given as string | undefined) ??
    (percent === null ? undefined : `={*}*${percent}`);
  if (!formula) {
    const figures = [
      ...typed.map(op => op.value),
      ...added.flatMap(op => op.values ?? []),
    ].filter(value => !blank(value) && !String(value).startsWith('='));
    if (
      figures.length > 1 &&
      WORKED_OUT.test(`${said} ${header}`) &&
      figures.every(value => /\d/.test(String(value))) &&
      !figures.every(value => said.includes(String(value)))
    ) {
      throw new EditError(
        `do not work the figures out yourself. Use one add_column with a "formula" of the headers, such as {"action":"add_column","header":"${header}","formula":"${/%/.test(said) ? '={Price}*1.1' : '={Quantity}*{Price}'}"}`,
      );
    }
    return list;
  }
  let placed = false;
  return list.flatMap((edit, i) => {
    const op = ops[i];
    if (op?.op === 'add_column') {
      const first = !placed;
      placed = true;
      return first
        ? [{action: 'add_column', sheet: main.sheet, header, formula}]
        : [];
    }
    // The formula is the figure; what the model worked out itself goes.
    return op && typed.includes(op) ? [] : [edit];
  });
}

const CONTACT =
  /[\w.+-]+@[\w-]+\.[\w.-]*\w|https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)]/g;

export function slidesIn(lines: string[]): Slide[] {
  const slides: Slide[] = [];
  lines.forEach(line => {
    const head = /^slide (\d+): (.*)$/.exec(line);
    if (head) {
      slides.push({number: Number(head[1]), title: head[2], points: []});
    } else if (slides.length) {
      slides[slides.length - 1].points.push(line.replace(/^\s*-\s*/, ''));
    }
  });
  return slides;
}

const MOVES =
  /(?<![\p{L}\p{N}])(?:mov\w*|shift|verschieb\w*|muev\w*|déplac\w*|spost\w*|verplaats\w*)(?![\p{L}\p{N}])/iu;
const NAMES =
  /(?<![\p{L}\p{N}])(?:renam\w*|title\w*|call|umbenenn\w*|titel|renombr\w*|título|renomm\w*|titre|renome\w*|rinomin\w*|titolo|hernoem\w*)(?![\p{L}\p{N}])/iu;
const GIVES_POINTS =
  /(?<![\p{L}\p{N}])(?:(?:with|mit|con|avec|com|met)(?!\s+(?:the\s+|a\s+)?(?:title|name|heading|titel|título|titre|titolo))(?![\p{L}\p{N}])|points?|bullets?|punkte\w*|puntos?|pontos?|punti|punten|saying)/iu;

/** "Dredging isn't done, move it to Now": one point to another slide. */
function movedPoint(slides: Slide[], said: string): unknown[] | null {
  if (!MOVES.test(said)) {
    return null;
  }
  const text = said.toLowerCase();
  const at = (part: string) => {
    const found = new RegExp(
      `(?<![\\p{L}\\p{N}])${part.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`,
      'u',
    ).exec(text);
    return part.trim() && found ? found.index : -1;
  };
  const all = slides.flatMap(one =>
    one.points.map(point => ({from: one.number, point})),
  );
  const exact = all.filter(({point}) => at(point) >= 0);
  // "The invoice page is fixed" for "Fix the invoice page".
  const points = exact.length
    ? exact
    : all.filter(({point}) => sharedWords(point, said) >= 2);
  const number =
    /\b(?:to|auf|zu|a|à|para|naar)\s+(?:\p{L}+\s+)?slide\s+(\d+)/iu.exec(
      said,
    )?.[1];
  const to = number
    ? slides.filter(one => one.number === Number(number))
    : slides
        .filter(one => one.number !== points[0]?.from && at(one.title) >= 0)
        // "from Done to Now" names both; the goal comes last.
        .sort((a, b) => at(b.title) - at(a.title))
        .slice(0, 1);
  if (
    points.length !== 1 ||
    to.length !== 1 ||
    to[0].number === points[0].from
  ) {
    return null;
  }
  return [
    {
      action: 'replace_text',
      slide: points[0].from,
      find: points[0].point,
      replace: '',
    },
    {action: 'add_bullet', slide: to[0].number, text: points[0].point},
  ];
}

const ORDER =
  'first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth'.split('|');
const TITLED = new RegExp(
  `^\\s*(?:please\\s+)?(?:(?:re)?name|(?:re)?title|call)\\s+(?:the\\s+)?(?:(${ORDER.join('|')}|last)\\s+slide|slide\\s+(\\d{1,2}))\\s+(?:(?:to|as|into)\\s+)?(.+)$`,
  'iu',
);

/** "Call the second slide Why now": only its title changes. */
export function retitled(slides: Slide[], said: string): unknown[] | null {
  const [, word, digits, rest] =
    TITLED.exec(
      said
        .trim()
        // "Change the title of slide 2 to Plan"
        .replace(
          /^(?:please\s+)?(?:change|set|rename)\s+the\s+title\s+(?:of|on|for)\s+(?:the\s+)?/iu,
          'rename ',
        ),
    ) ?? [];
  const text = rest?.replace(/^["'“”„«»‘’]+|["'“”„«»‘’.]+$/g, '').trim();
  if (!text || /[,;\n]|\s(?:and|then)\s/i.test(text) || text.length > 60) {
    return null;
  }
  const number = digits
    ? Number(digits)
    : word.toLowerCase() === 'last'
      ? slides.length
      : ORDER.indexOf(word.toLowerCase()) + 1;
  return slides.some(one => one.number === number)
    ? [{action: 'set_title', slide: number, text}]
    : null;
}

/**
 * A whole slide sent back with one line new or changed: only that line.
 * Null when it is something else.
 */
function byLine(
  raw: Record<string, unknown>,
  slides: Slide[],
  /** What the user wrote. */
  words: string,
  sure: boolean,
): unknown[] | null {
  if (!/^(?:replace|set)_?text$/i.test(String(raw.action ?? raw.op ?? ''))) {
    return null;
  }
  const split = (value: unknown) =>
    String(value ?? '')
      .split(/\n|\\n/)
      .map(line => line.replace(/^\s*(?:#+|[-*•])\s+/, '').trim())
      .filter(Boolean);
  const is = (one: string) => (other: string) =>
    plainText(one) === plainText(other);
  const find = split(raw.find);
  const said = split(blank(raw.replace) ? raw.text : raw.replace);
  if (find.length === 1 && said.length > 1) {
    // The title, and new lines under it.
    const under = slides.filter(one => is(one.title)(find[0]));
    return under.length === 1 && is(find[0])(said[0])
      ? said.slice(1).map(text => ({
          action: 'add_bullet',
          slide: under[0].number,
          text,
        }))
      : null;
  }
  if (find.length === 1 || !said.length) {
    return null;
  }
  const slide = slides.find(one =>
    find.length
      ? find.filter(line => one.points.some(is(line))).length >=
        Math.max(1, find.length - 2)
      : one.number === Number(raw.slide),
  );
  if (!slide) {
    return null;
  }
  const own = (line: string) =>
    !is(slide.title)(line) && line !== String(slide.number);
  const before = find.length
    ? slide.points.filter(point => find.some(is(point)))
    : slide.points;
  const now = said.filter(own);
  const fresh = now.filter(line => !before.some(is(line)));
  let gone = before.filter(point => !now.some(is(point)));
  const keepPoints = (lost: string[]) => {
    if (
      lost.length &&
      !sure &&
      !asksToDelete(words) &&
      !MOVES.test(words) &&
      !NAMES.test(words)
    ) {
      throw new UnsureError(
        `that would take "${lost.join('" and "')}" off the slide. To change one point: {"action":"replace_text","slide":${slide.number},"find":"the point as it is","replace":"the new point"}; to add one: {"action":"add_bullet","slide":${slide.number},"text":"..."}`,
      );
    }
  };
  if (!fresh.length || (!find.length && now.length === 1)) {
    // One line for a slide without saying which: the one it looks like.
    const like = slide.points.filter(
      point => alike(point, now[0] ?? '') >= 0.5,
    );
    const near = like.length
      ? like
      : slide.points.filter(point => speaksOf(point, words));
    if (!(fresh.length === 1 && near.length === 1)) {
      keepPoints(gone);
    }
    return fresh.length === 1 && near.length === 1
      ? [
          {
            action: 'replace_text',
            slide: slide.number,
            find: near[0],
            replace: fresh[0],
          },
        ]
      : null;
  }
  const out = fresh.map(line => {
    const old =
      gone.find(point => alike(point, line) >= 0.3) ??
      (gone.length === fresh.length ? gone[0] : undefined);
    if (old === undefined) {
      return {action: 'add_bullet', slide: slide.number, text: line};
    }
    gone = gone.filter(point => point !== old);
    return {
      action: 'replace_text',
      slide: slide.number,
      find: old,
      replace: line,
    };
  });
  keepPoints(gone);
  return gone.length ? null : out;
}

const CALLED =
  /^\s*(?:and |please |now )*(?:call|name|rename|title) (?:that|this) slide (?:to |as )?["“]?([^"”.,;]{2,50}?)["”]?\s*[.!]?\s*$/iu;

const SLIDE =
  /(?<![\p{L}])(?:slides?|pages?|folien?|seiten?|diapositiv\w*|diapo\w*|láminas?|páginas?|pagin[ae]s?|dia['’]?s?|slajd\w*)(?![\p{L}])|\d|幻灯片|スライド|슬라이드|شريحة|слайд/iu;

/** One point of a slide is meant, not the slide. */
const POINT =
  /(?<![\p{L}])(?:points?|bullets?|bullet points?|lines?|items?|punkte?|zeilen?|puntos?|línea|viñeta|puces?|lignes?|pontos?|linha|punt[oi]|riga|punten|punt|regel)(?![\p{L}])/iu;
const WHICH = ['first', 'second', 'third', 'fourth', 'fifth'];
/** "Take the last point off slide 2": no guessing which. */
function onePoint(slides: Slide[], said: string): unknown[] | null {
  const which =
    /^(?:(?:please|can you|could you|now|and)\s+)*(?:take|remove|delete|drop|cut|scrap)\s+(?:out\s+)?(?:the\s+)?(first|second|third|fourth|fifth|last)\s+(?:bullet\s+point|bullet|point|line|item)\s+(?:(?:off|out|away|of|from|on|in|the)\s+)*slide\s+(\d+)\s*(?:please)?\s*[.!?]?$/i.exec(
      said.trim(),
    );
  const slide = which && slides.find(one => one.number === Number(which[2]));
  const name = which?.[1].toLowerCase() ?? '';
  const find =
    slide?.points[
      name === 'last' ? slide.points.length - 1 : WHICH.indexOf(name)
    ];
  return slide && find && slide.points.filter(one => one === find).length === 1
    ? [{action: 'replace_text', slide: slide.number, find, replace: ''}]
    : null;
}

function forDeck(
  edits: unknown[],
  lines: string[],
  said: string,
  sure: boolean,
): unknown[] {
  const slides = slidesIn(lines);
  if (translatesAll(said)) {
    const whole = translatedDeck(edits, slides, sure);
    if (whole) {
      return whole;
    }
  }
  const called = CALLED.exec(said);
  if (called && edits.length) {
    // "And call that slide Exam": its title, whatever was sent.
    const at = edits
      .map(edit => {
        const raw = (edit ?? {}) as Record<string, unknown>;
        const find = plainText(String(raw.find ?? '').split(/\n|\\n/)[0]);
        return (
          slides.find(one => one.number === Number(raw.slide)) ??
          slides.find(
            one =>
              find &&
              [one.title, ...one.points].some(text => plainText(text) === find),
          )
        );
      })
      .find(Boolean);
    if (at) {
      return [{action: 'set_title', slide: at.number, text: called[1].trim()}];
    }
  }
  if (!asksToDelete(said) && !MOVES.test(said)) {
    // Beside the change that was asked for, nothing goes.
    const others = edits.filter(
      edit => read(edit, 'pptx')?.op !== 'delete_slide',
    );
    edits = others.length ? others : edits;
  }
  edits = edits.filter((edit, i) => {
    // A point changes and its slide goes: the slide stays.
    const op = read(edit, 'pptx');
    return !(
      op?.op === 'delete_slide' &&
      !isNamed(
        slides.find(one => one.number === Number(op.slide))?.title ?? '',
        said,
      ) &&
      edits.some(
        (other, k) =>
          k !== i && Number(read(other, 'pptx')?.slide) === Number(op.slide),
      )
    );
  });
  const point = onePoint(slides, said);
  if (point) {
    return point;
  }
  const moved = movedPoint(slides, said);
  if (moved) {
    return moved;
  }
  const list = edits.flatMap(edit => {
    const raw = {...(edit as Record<string, unknown>)};
    for (const key of ['find', 'replace']) {
      // "# Risks" is how a title looks, not what it says.
      if (typeof raw[key] === 'string' && !/\n|\\n/.test(String(raw[key]))) {
        raw[key] = String(raw[key]).replace(/^\s*#+\s+/, '');
      }
    }
    edit = raw;
    const parts = String(raw.title ?? '').split(/\n+/);
    if (
      /^(?:add|new|insert)_?slide$/i.test(String(raw.action ?? raw.op ?? '')) &&
      parts.length > 1 &&
      blank(raw.bullets)
    ) {
      // The points came along in the title.
      return [{...raw, title: parts[0], bullets: parts.slice(1)}];
    }
    const lines = byLine(raw, slides, said, sure);
    if (lines) {
      return lines;
    }
    const op = read(edit, 'pptx');
    const slide = slides.find(one => one.number === Number(op?.slide));
    if (
      /^add_?bullets?$/i.test(String(raw?.action ?? raw?.op ?? '')) &&
      blank(raw?.slide)
    ) {
      const meant = slides.filter(one => isNamed(one.title, said));
      if (meant.length === 1) {
        return [{...raw, slide: meant[0].number}];
      }
      throw new EditError(
        `say which slide: ${slides.map(one => `${one.number} "${one.title}"`).join(', ')}. Such as {"action":"add_bullet","slide":${slides[slides.length - 1]?.number ?? 1},"text":${JSON.stringify(raw?.text ?? (raw?.bullets as unknown[])?.[0] ?? '...')}}`,
      );
    }
    if (
      op?.op === 'delete_slide' &&
      !asksToDelete(said) &&
      !isNamed(slide?.title ?? '', said)
    ) {
      throw new EditError(
        `the user did not ask to delete a slide. To take one point off a slide: {"action":"replace_text","slide":${op.slide},"find":"the point","replace":""}`,
      );
    }
    if (asksToDelete(said) && (!op || op.op === 'delete_slide')) {
      const words = (part: string) =>
        part.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
      const asked = new Set(words(said));
      const named = (part: string) =>
        words(part).length > 0 && words(part).every(word => asked.has(word));
      const points = slides.flatMap(one =>
        one.points.filter(named).map(point => ({slide: one.number, point})),
      );
      if (points.length === 1 && !slides.some(one => named(one.title))) {
        return [
          {
            action: 'replace_text',
            slide: points[0].slide,
            find: points[0].point,
            replace: '',
          },
        ];
      }
    }
    if (
      op?.op === 'delete_slide' &&
      slide &&
      slide.points.length > 1 &&
      (POINT.test(said) || (!isNamed(slide.title, said) && !SLIDE.test(said)))
    ) {
      // "The walls are done, take that off": the point, not its whole slide.
      const told = new Set(said.toLowerCase().match(/\p{L}{4,}/gu) ?? []);
      const about = slide.points.filter(point =>
        (point.toLowerCase().match(/\p{L}{4,}/gu) ?? []).some(word =>
          told.has(word),
        ),
      );
      if (about.length === 1) {
        return [
          {
            action: 'replace_text',
            slide: slide.number,
            find: about[0],
            replace: '',
          },
        ];
      }
      if (!sure || POINT.test(said)) {
        throw new UnsureError(
          `that takes out the whole slide "${slide.title}" with ${slide.points.length} points. To take one point off it: {"action":"replace_text","slide":${slide.number},"find":"the point","replace":""}. Only if the whole slide has to go, send the same call again`,
        );
      }
    }
    const text = String(raw?.text ?? raw?.replace ?? '').trim();
    if (
      /^replace/i.test(String(raw?.action ?? raw?.op ?? '')) &&
      blank(raw?.find) &&
      slide &&
      text &&
      !text.includes('\n')
    ) {
      // One line for a whole slide: its new title, or an unclear "replace".
      if (NAMES.test(said)) {
        return [{action: 'set_title', slide: slide.number, text}];
      }
      if (slide.points.length > 1) {
        throw new EditError(
          `say which text: {"action":"replace_text","slide":${slide.number},"find":"${slide.points[0]}","replace":"..."}`,
        );
      }
    }
    if (op?.op === 'add_bullet' && MOVES.test(said)) {
      const from = slides.find(
        one =>
          one.number !== Number(op.slide) &&
          one.points.some(
            point =>
              point.toLowerCase() === String(op.text).trim().toLowerCase(),
          ),
      );
      const taken = edits.some(
        other =>
          other !== edit && Number(read(other, 'pptx')?.slide) === from?.number,
      );
      if (from && !taken) {
        return [
          edit,
          {
            action: 'replace_text',
            slide: from.number,
            find: from.points.find(
              point =>
                point.toLowerCase() === String(op.text).trim().toLowerCase(),
            ),
            replace: '',
          },
        ];
      }
    }
    return [edit];
  });

  const given = said.match(CONTACT) ?? [];
  const lost = given.filter(text => !JSON.stringify(edits).includes(text));
  const op = list.length === 1 ? read(list[0], 'pptx') : null;
  if (op?.op !== 'add_slide') {
    return list;
  }
  if (lost.length) {
    return [
      {...op, action: 'add_slide', bullets: [...(op.bullets ?? []), ...lost]},
    ];
  }
  const gave = list[0] as Record<string, unknown>;
  const named = new RegExp(
    `(?<![\\p{L}])${String(op.title ?? '').replace(/[^\p{L}\p{N} ]/gu, '.')}["”']?(?: slide)?(?:,? with|:)\\s+(?:(?:the|these|two|three|four) (?:points?|bullets?|lines?):?\\s+)?([^.!?\\n]{1,160})[.!]?\\s*$`,
    'iu',
  ).exec(said);
  if (!op.bullets?.length && blank(gave.bullets) && op.title && named) {
    // "A slide called Team with Nora and Felix": the points are in there.
    return [
      {
        ...gave,
        bullets: named[1]
          .split(/\s*[,;]\s*(?:and\s+)?|\s+(?:and|und|y|et|e|en)\s+/iu)
          .map(text => text.trim())
          .filter(Boolean)
          .map(text => text[0].toUpperCase() + text.slice(1)),
      },
    ];
  }
  if (!op.bullets?.length && blank(gave.bullets) && GIVES_POINTS.test(said)) {
    throw new EditError(
      `the user also said what goes on the slide. Give it all at once: {"action":"add_slide","title":${JSON.stringify(op.title)},"bullets":["..."]}`,
    );
  }
  return list;
}

const LAST_PARAGRAPH =
  /(?<![\p{L}\p{N}])(?:(?:last|final|letzte[nr]?|último|ultima?o?|dernier|laatste)\s+(?:paragraph|absatz|párrafo|parágrafo|paragrafo|paragraphe|alinea|alinéa)|párrafo final|parágrafo final)(?![\p{L}\p{N}])/iu;

/** "Teacher: Clara" goes in the line "Teacher: Mateo", whatever the number. */
function counterpart(
  number: number,
  text: string,
  lines: string[],
): number | null {
  const label = (line: string) =>
    /^([\p{L} ]{3,24}):\s*\S/u.exec(line)?.[1].toLowerCase();
  const own = label(text);
  const all = linesOf(lines);
  const here = all.find(line => line.number === number);
  if (
    !own ||
    !here ||
    label(here.text) === own ||
    alike(here.text, text) > 0.2
  ) {
    return null;
  }
  const same = all.filter(line => label(line.text) === own);
  return same.length === 1 ? same[0].number : null;
}

const FIRST_PARAGRAPH =
  /(?<![\p{L}\p{N}])(?:(?:first|opening|erste[nr]?|primer|première?|premier|primeiro|primo|eerste)\s+(?:paragraph|absatz|párrafo|parágrafo|paragrafo|paragraphe|alinea|alinéa))(?![\p{L}\p{N}])/iu;
/** The first real text: no title, no date line, no "Dear Mr Dupont,". */
const firstText = (lines: string[]): number | undefined => {
  const found = lines.find(
    line =>
      /^\d+ (?!\[)/.test(line) &&
      /[.!?…]["'”»)]*\s*$/.test(line) &&
      line.split(/\s+/).length > 6,
  );
  return found ? Number(/^\d+/.exec(found)![0]) : undefined;
};

/**
 * Sentences of a paragraph that a change of another one took along: "I can
 * start in August" for "I can start on 1 September. Call me at 0478…".
 */
function dropped(old: string, text: string, said: string): string | null {
  const parts = old.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]*/g) ?? [];
  if (parts.length < 2) {
    return null;
  }
  const words = (part: string) =>
    part.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  const now = new Set(words(text));
  const lost = parts.filter(part => {
    const own = words(part);
    return (
      own.length > 2 &&
      own.filter(word => now.has(word)).length < own.length / 2
    );
  });
  // One of them is the sentence that changes.
  const other = lost.filter(part => !speaksOf(part, said));
  return lost.length < parts.length || lost.length > 1
    ? (other[0]?.trim() ?? null)
    : null;
}

const WHOLE =
  /(?<![\p{L}])(?:section|part|paragraph|bit|all|everything|whole|first|last|abschnitt|absatz|sección|párrafo|partie|paragraphe|seção|parágrafo|sezione|paragrafo|alinea|stuk|deel)(?![\p{L}])/iu;
/** "Remove the sentence about the weather": not the whole paragraph. */
function oneSentence(
  edit: unknown,
  bodyOf: (number: number) => string,
  said: string,
): unknown {
  const op = read(edit, 'docx');
  if (op?.op !== 'delete_paragraph' || WHOLE.test(said)) {
    return edit;
  }
  const body = bodyOf(Number(op.paragraph));
  const parts = body.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]*/g) ?? [];
  const about = said.replace(
    /(?<![\p{L}])(?:take|get|leave|put|cross)(?![\p{L}])/giu,
    ' ',
  );
  const meant = parts.filter(part => speaksOf(part, about));
  return parts.length > 1 && meant.length === 1
    ? {action: 'replace_text', find: meant[0].trim(), replace: ''}
    : edit;
}

/** Numbers of the headings with those of the text under each. */
function sectionsIn(
  lines: string[],
): Array<{heading: number; under: number[]}> {
  const sections: Array<{heading: number; under: number[]}> = [];
  lines.forEach(line => {
    const found = /^(\d+) (\[heading \d\] )?/i.exec(line);
    if (found?.[2]) {
      sections.push({heading: Number(found[1]), under: []});
    } else if (found && sections.length) {
      sections[sections.length - 1].under.push(Number(found[1]));
    }
  });
  const end = sections[sections.length - 1];
  if (end && !/^\d+ \[bullet\]/i.test(lines[lines.length - 1] ?? '')) {
    const texts = lines
      .slice(-end.under.length || lines.length)
      .map(line =>
        line.replace(
          /^\d+ (?:\[(?:heading \d[^\]]*|title|subtitle|bullet)\] )?/i,
          '',
        ),
      );
    end.under = end.under.slice(0, end.under.length - closing(texts));
  }
  return sections;
}

/** A heading with nothing under it, or a text that lost its heading. */
function wholeSections(
  edits: unknown[],
  lines: string[],
  said: string,
): unknown[] {
  const ops = edits.map(edit => read(edit, 'docx'));
  if (!ops.length || ops.some(op => op?.op !== 'delete_paragraph')) {
    return edits;
  }
  const gone = new Set(ops.map(op => Number(op!.paragraph)));
  const named = sectionNamed(lines, said, true);
  const words = said.toLowerCase();
  if (/heading|title|überschrift|titel|título|titre|titolo|kop/.test(words)) {
    return edits;
  }
  sectionsIn(lines).forEach(({heading, under}) => {
    if (!under.length) {
      return;
    }
    if (under.every(number => gone.has(number))) {
      gone.add(heading);
    } else if (gone.has(heading) && named?.heading === heading) {
      under.forEach(number => gone.add(number));
    } else if (gone.has(heading) && named) {
      // One line too far: the heading of the next section.
      gone.delete(heading);
    }
  });
  return [...gone].map(paragraph => ({action: 'delete_paragraph', paragraph}));
}

const PUTS =
  /(?<![\p{L}\p{N}])(?:put|add|write|place|insert|include|setz\w*|schreib\w*|füg\w*|pon\w*|añad\w*|mets|ajout\w*|coloca\w*|metti|aggiung\w*|zet|voeg)(?![\p{L}\p{N}]).*(?<![\p{L}\p{N}])(?:under|below|beneath|above|after|before|next to|unter|über|nach|vor|neben|debajo|encima|después|antes|sous|dessous|après|avant|abaixo|acima|depois|sotto|sopra|dopo|prima|onder|boven|na|voor|naast)(?![\p{L}\p{N}])/iu;

const ADD = /(?<![\p{L}])(?:add|adds|added|adding)(?![\p{L}])/giu;

/** Something new was to go in, and a line of the file would go for it. */
function overwritten(
  edits: unknown[],
  bodyOf: (number: number) => string,
  said: string,
): void {
  if (
    !(PUTS.test(said) || asksToAdd(said)) ||
    asksToDelete(said) ||
    asksForNewWords(said.replace(ADD, ''))
  ) {
    return;
  }
  // A phone number that changed is still the same line.
  const masked = (text: string) =>
    text.replace(/\+?\d[\d ().-]{5,}\d/g, ' number ');
  for (const edit of edits) {
    const op = read(edit, 'docx');
    const whole =
      op?.op === 'replace_text' && String(op.find).split(/\s+/).length > 3;
    if (op?.op !== 'set_paragraph' && !whole) {
      continue;
    }
    const old = whole ? String(op!.find) : bodyOf(Number(op!.paragraph));
    const text = String(whole ? op!.replace : op!.text);
    // Words may move a little to make room; most of them stay.
    const words =
      masked(old)
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? [];
    const now = masked(text).toLowerCase();
    const kept = words.filter(word => now.includes(word));
    if (words.length && kept.length < words.length * 0.7) {
      throw new UnsureError(
        `that would replace "${old.slice(0, 60)}". To add a line use {"action":"add_paragraph","after":5,"text":"..."} with the number of the line it goes under`,
      );
    }
  }
}

/** Names in the middle of a sentence: "Petra", "Mirela". */
const DATES =
  /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tues|wednes|thurs|fri|satur|sun)(?:uary|ruary|ch|il|e|y|ust|tember|ober|ember|day)?$/i;
const namesIn = (text: string): string[] =>
  [...text.matchAll(/(?<=[\p{L}\d,;]\s)\p{Lu}\p{Ll}{2,}/gu)]
    .map(([name]) => name)
    .filter(name => !DATES.test(name));
/** Names of the old line that went although nobody spoke of them. */
/** "Subject: Urgent Repair Request": capitals there are no names. */
const titleCased = (line: string): boolean => {
  const words = line.match(/\p{L}{4,}/gu) ?? [];
  return (
    /^\W*(?:subject|re|betreff|asunto|objet|assunto|oggetto|onderwerp)\s*:/i.test(
      line,
    ) ||
    (words.length > 3 && words.every(word => /^\p{Lu}/u.test(word)))
  );
};

function lostNames(old: string, text: string, said: string): string[] {
  const now = text.toLowerCase();
  const asked = said.toLowerCase();
  return namesIn(old).filter(name => {
    const at = old.indexOf(name);
    const around = `${old.slice(0, at).trim().split(/\s+/).pop()} ${
      old
        .slice(at + name.length)
        .trim()
        .split(/\s+/)[0]
    }`;
    return (
      !now.includes(name.toLowerCase()) &&
      !asked.includes(name.toLowerCase()) &&
      // The last name of somebody the user did speak of.
      !namesIn(`a ${around}`).some(one => asked.includes(one.toLowerCase()))
    );
  });
}

/**
 * "Working from home: two days a week. Costs: …" sent as one line, or with
 * "\\n" spelled out: a title and its parts again, instead of asking for them.
 */
function laidOut(lines: string[], text: string): string {
  const spelled = text.includes('\n') ? text : text.replace(/\\n/g, '\n');
  if (spelled.trim().includes('\n') || lines.length < 4) {
    return spelled;
  }
  const title = linesOf(lines.slice(0, 1))[0]?.text ?? '';
  const head = /^\s*([^:.!?]{3,60}):\s+(?=\S)/.exec(spelled);
  const ours =
    !!title &&
    !!head &&
    (plainText(head[1]).startsWith(plainText(title)) ||
      plainText(title).startsWith(plainText(head[1])));
  const body = (ours ? spelled.slice(head![0].length) : spelled).replace(
    /([.;!?])\s+(?=\p{Lu}[\p{L} ]{2,24}: )/gu,
    '$1\n',
  );
  return title && title.length < 80 ? `${title}\n${body}` : body;
}

/**
 * The name and contact line at the top, when a shorter text came without:
 * nobody wants those gone, and the model leaves them out again and again.
 */
function missingHead(lines: string[], text: string, said: string): string[] {
  if (!SHORTER.test(said) || sectionNamed(lines, said, true)) {
    return [];
  }
  const now = plainText(text);
  // "[Name]" is also in "[University Name]": the line itself counts.
  const whole = new Set(text.split(/\n+/).map(plainText));
  const top = lines.slice(0, 4).map(line => ({
    raw: line
      .replace(/^\d+ /, '')
      .replace(
        /^\[heading (\d)[^\]]*\] /i,
        (_, n) => `${'#'.repeat(Number(n))} `,
      )
      .replace(/^\[title\] /i, '# '),
    text: linesOf([line])[0]?.text ?? '',
  }));
  const at = top.findIndex(
    ({text: one}) => one.length < 160 && / \| |@|\[phone\]/i.test(one),
  );
  const gone = (one: string) =>
    !!plainText(one) && !now.includes(plainText(one));
  const parts = at < 0 ? [] : top[at].text.split(/\s*\|\s*/).filter(Boolean);
  return parts.length && parts.every(gone)
    ? top
        .slice(0, at + 1)
        .filter((one, i) => i === at || !whole.has(plainText(one.text)))
        .map(one => one.raw)
    : [];
}

/** "MS Office" for "Microsoft Office Suite": fine in a shorter text. */
const partlyThere = (line: string, name: string, text: string): boolean =>
  (line.match(/\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)+/gu) ?? []).some(
    run =>
      run.split(' ').includes(name) &&
      run.split(' ').some(word => word !== name && text.includes(word)),
  );

/** A phone number or address the user gave that no edit has in it. */
function forgotten(edits: unknown[], said: string): string | null {
  const plain = (text: string) => text.replace(/[\s().-]+/g, '');
  const given = [
    ...(said.match(CONTACT) ?? []),
    ...(said.match(/\+?\d[\d ().-]{5,}\d/g) ?? []),
  ];
  const all = plain(JSON.stringify(edits));
  return given.find(one => !all.includes(plain(one))) ?? null;
}

const ADDED = ['append_paragraph', 'append_bullets', 'append_section'];

/** New text goes to the section the request names, and only new text. */
function placed(edits: unknown[], lines: string[], said: string): unknown[] {
  if (!asksToAdd(said) || asksToDelete(said)) {
    return edits;
  }
  const known = new Set(
    lines.map(line =>
      line
        .replace(
          /^\d+ (?:\[(?:heading \d[^\]]*|title|subtitle|bullet)\] )?/i,
          '',
        )
        .trim()
        .toLowerCase(),
    ),
  );
  const section = sectionNamed(lines, said, true);
  const out: Operation[] = [];
  for (const edit of edits) {
    const op = read(edit, 'docx');
    if (!op || !ADDED.includes(op.op)) {
      return edits;
    }
    if (op.op === 'append_bullets') {
      op.items = (op.items as unknown[]).filter(
        item => !known.has(String(item).trim().toLowerCase()),
      );
      if (!op.items.length) {
        continue;
      }
      (op.items as unknown[]).forEach(item =>
        known.add(String(item).trim().toLowerCase()),
      );
    }
    const last = out[out.length - 1];
    if (
      op.op === 'append_paragraph' &&
      last?.op === 'append_section' &&
      !last.text &&
      !last.items?.length
    ) {
      last.text = op.text;
      continue;
    }
    if (!section && op.op === 'append_section' && Number(op.after) > 0) {
      // Never between another heading and its text.
      const around = sectionsIn(lines).find(
        one =>
          Number(op.after) >= one.heading &&
          Number(op.after) < (one.under[one.under.length - 1] ?? 0),
      );
      if (around) {
        op.after = around.under[around.under.length - 1];
      }
    }
    if (section) {
      const at = Number(op.after);
      const inside = at >= section.heading && at <= section.to;
      if (!inside || op.op === 'append_section') {
        op.after = section.to;
      }
    }
    out.push(op);
  }
  return out.length ? out : edits;
}

/** "In the title, replace harbour with port": nowhere else. */
const IN_TITLE =
  /(?<![\p{L}])(?:in|from|im|aus dem|en|dans|no|nel|in de) (?:the |el |le |il |de )?(?:title|titel|título|titre|titolo)(?![\p{L}])(?! (?:and|und|y|et|e|en)(?![\p{L}]))/iu;

function forText(
  input: unknown[],
  lines: string[],
  said: string,
  sure: boolean,
): unknown[] {
  let edits = input;
  const top = /^\d+ \[(?:title|heading 1)[^\]]*\] (.*)$/i.exec(
    lines.find(line => /^\d+ /.test(line)) ?? '',
  )?.[1];
  if (top && IN_TITLE.test(said)) {
    const elsewhere = (edit: unknown) => {
      const op = read(edit, 'docx');
      return (
        op?.op === 'replace_text' &&
        !blank(op.find) &&
        !top.toLowerCase().includes(String(op.find).toLowerCase())
      );
    };
    edits = edits.filter(edit => !elsewhere(edit));
    if (!edits.length) {
      throw new EditError(
        `the title is "${top}" now, and the user spoke of the title only. Change nothing else`,
      );
    }
  }
  const numbers = lines
    .map(line => /^(\d+) /.exec(line)?.[1])
    .filter(Boolean)
    .map(Number);
  const last = numbers[numbers.length - 1];
  const bodyOf = (number: number) =>
    (lines.find(line => line.startsWith(`${number} `)) ?? '').replace(
      /^\d+ (?:\[(?:heading \d[^\]]*|title|subtitle|bullet)\] )?/i,
      '',
    );
  const isHead = (number: number) =>
    new RegExp(`^${number} \\[(?:heading \\d|title)\\]`, 'i').test(
      lines.find(line => line.startsWith(`${number} `)) ?? '',
    );
  const known = (text: string) =>
    lines.some(line =>
      line.toLowerCase().endsWith(` ${text.trim().toLowerCase()}`),
    );
  edits = edits.map(edit => {
    // The old words in "text", the new ones in "replace", and the line.
    const raw = edit as Record<string, unknown> | null;
    const old = String(raw?.text ?? '').trim();
    return /^replace_?text$/i.test(String(raw?.action ?? raw?.op ?? '')) &&
      blank(raw?.find) &&
      !blank(raw?.replace) &&
      old &&
      bodyOf(Number(raw?.paragraph)).includes(old)
      ? {action: 'replace_text', find: old, replace: raw!.replace}
      : edit;
  });
  edits = edits.flatMap(edit => {
    const op = read(edit, 'docx');
    if (op?.op === 'set_paragraph') {
      // The text of another line with something added: the number is wrong.
      const here = bodyOf(Number(op.paragraph));
      const meant = linesOf(lines).filter(
        line =>
          line.text.length > 20 &&
          line.number !== Number(op.paragraph) &&
          String(op.text).includes(line.text),
      );
      if (meant.length === 1 && !String(op.text).includes(here)) {
        return [
          {
            action: 'set_paragraph',
            paragraph: meant[0].number,
            text: op.text,
          },
        ];
      }
      return spread(Number(op.paragraph), String(op.text), lines) ?? [edit];
    }
    if (op?.op === 'replace_text' && /\n/.test(String(op.replace))) {
      const whole = linesOf(lines).find(
        line => line.text.trim() === String(op.find).trim(),
      );
      return (
        (whole && spread(whole.number, String(op.replace), lines)) ?? [edit]
      );
    }
    return [edit];
  });
  edits = edits.map(edit => {
    const op = read(edit, 'docx');
    if (op?.op === 'replace_text' && !/#|\n/.test(`${said}${op.find}`)) {
      // "# Red lentil soup" for a title: the mark is not part of the text.
      const clean = String(op.replace).replace(/^\s*#{1,6}\s+/, '');
      if (clean !== op.replace) {
        return {action: 'replace_text', find: op.find, replace: clean};
      }
    }
    if (op?.op === 'set_paragraph' && isHead(Number(op.paragraph))) {
      const text = String(op.text).trim();
      const at = numbers.indexOf(Number(op.paragraph));
      const under = numbers[at + 1];
      if (text.length < 25 || !/[.!?]$/.test(text)) {
        return edit;
      }
      // A sentence in the place of a heading: new text, or the text below it.
      if (said.includes(text.replace(/[.!?]$/, ''))) {
        return {action: 'add_paragraph', after: Number(op.paragraph), text};
      }
      return under && !isHead(under)
        ? {action: 'set_paragraph', paragraph: under, text}
        : edit;
    }
    if (
      op?.op === 'append_section' &&
      !asksToAdd(said) &&
      known(String(op.heading)) &&
      (op.text || op.items?.length)
    ) {
      return {
        action: 'rewrite',
        heading: op.heading,
        text: [op.text, ...(op.items ?? []).map((i: unknown) => `- ${i}`)]
          .filter(Boolean)
          .join('\n'),
        again: true,
      };
    }
    return edit;
  });
  edits = edits.map(edit => {
    // The right words with the wrong number in front.
    const raw = edit as Record<string, unknown> | null;
    const op = read(edit, 'docx');
    const text = plainText(String(raw?.text ?? ''));
    const at =
      op?.op === 'delete_paragraph' &&
      text &&
      !plainText(bodyOf(Number(op.paragraph))).includes(text)
        ? linesOf(lines).filter(line => plainText(line.text) === text)
        : [];
    return at.length === 1
      ? {action: 'delete_paragraph', paragraph: at[0].number}
      : edit;
  });
  const lost = edits
    .map(edit => read(edit, 'docx'))
    .filter(op => op?.op === 'delete_paragraph')
    .map(op => Number(op!.paragraph));
  edits = edits.map(edit => {
    // The old line out and the new one in: the line changes where it is.
    const op = read(edit, 'docx');
    const text = String(op?.text ?? '');
    const old =
      op?.op === 'append_paragraph' && !/\n/.test(text)
        ? lost.find(number => alike(bodyOf(number), text) >= 0.4)
        : undefined;
    if (old === undefined) {
      return edit;
    }
    lost.splice(lost.indexOf(old), 1);
    return {action: 'set_paragraph', paragraph: old, text};
  });
  const changed = edits.map(edit =>
    Number((edit as Record<string, unknown>)?.paragraph),
  );
  edits = edits.filter(
    (edit, i) =>
      read(edit, 'docx')?.op !== 'delete_paragraph' ||
      lost.includes(changed[i]),
  );
  if (!asksToDelete(said) && !MOVES.test(said)) {
    // "Take it out" beside the change that was asked for: not asked for.
    const others = edits.filter(
      edit => read(edit, 'docx')?.op !== 'delete_paragraph',
    );
    edits = others.length ? others : edits;
  }
  edits = edits.map(edit => {
    const op = read(edit, 'docx');
    const meant =
      op?.op === 'set_paragraph'
        ? counterpart(Number(op.paragraph), String(op.text), lines)
        : null;
    return meant
      ? {action: 'set_paragraph', paragraph: meant, text: op!.text}
      : edit;
  });
  edits = edits.map(edit => oneSentence(edit, bodyOf, said));
  const dropped1 =
    /^\s*(?:please\s+)?(?:scrap|drop|ditch|skip|cut|remove|delete)\s+(?:the\s+)?(\p{L}{4,})\s*[.!]?\s*$/iu.exec(
      said,
    );
  if (dropped1) {
    // "Scrap the hedge": the one line about it.
    const about = linesOf(lines).filter(line =>
      line.text.toLowerCase().includes(dropped1[1].toLowerCase()),
    );
    if (about.length === 1 && !isHead(about[0].number)) {
      return [
        oneSentence(
          {action: 'delete_paragraph', paragraph: about[0].number},
          bodyOf,
          said,
        ),
      ];
    }
  }
  const part =
    /(?<![\p{L}])(?:part|section|chapter) (?:about|on) (?:the |our |a )?(\p{L}[\p{L} -]{1,40}?)(?=\s*(?:[:,.;!]|$| with | that | saying ))/iu.exec(
      said,
    );
  if (part && asksToAdd(said) && edits.length === 1) {
    const op = read(edits[0], 'docx');
    if (op?.op === 'append_paragraph' && !blank(op.text)) {
      // A new part has a heading.
      return [
        {
          action: 'add_section',
          heading: part[1][0].toUpperCase() + part[1].slice(1),
          text: op.text,
        },
      ];
    }
  }
  const first = FIRST_PARAGRAPH.test(said) && firstText(lines);
  if (first && edits.length === 1) {
    const op = read(edits[0], 'docx');
    const raw = edits[0] as Record<string, unknown>;
    if (
      op?.op === 'set_paragraph' ||
      (op?.op === 'rewrite' && !blank(raw.paragraph))
    ) {
      edits = [{action: 'set_paragraph', paragraph: first, text: op.text}];
    }
  }
  if (!asksToDelete(said)) {
    // Points that are there already came along with the new one.
    const there = new Set(linesOf(lines).map(line => plainText(line.text)));
    edits = edits.map(edit => {
      const op = read(edit, 'docx');
      const items = (op?.items ?? []) as unknown[];
      const fresh = items.filter(item => !there.has(plainText(String(item))));
      // The new ones go under the last of the others.
      const others = linesOf(lines).filter(line =>
        items.some(item => plainText(String(item)) === plainText(line.text)),
      );
      return op?.op === 'append_bullets' &&
        fresh.length &&
        fresh.length < items.length
        ? {
            ...op,
            action: 'add_bullets',
            items: fresh,
            after: others[others.length - 1]?.number ?? op.after,
          }
        : edit;
    });
  }
  if (!sure && !asksToDelete(said) && !asksForNewWords(said)) {
    for (const edit of edits) {
      const op = read(edit, 'docx');
      const left =
        op?.op === 'set_paragraph' && !isHead(Number(op.paragraph))
          ? dropped(bodyOf(Number(op.paragraph)), String(op.text), said)
          : op?.op === 'replace_text'
            ? dropped(String(op.find), String(op.replace), said)
            : null;
      const old =
        op?.op === 'set_paragraph'
          ? bodyOf(Number(op.paragraph))
          : String(op?.find ?? '');
      const gained = lostFigures(String(op?.text ?? op?.replace ?? ''), old);
      const extra = lostFigures(gained.join(' '), said);
      const lost = lostFigures(old, `${op?.text ?? op?.replace ?? ''} ${said}`);
      const names = old
        ? lostNames(old, String(op?.text ?? op?.replace ?? ''), said)
        : [];
      if (!left && names.length && !asksToAdd(said) && !PUTS.test(said)) {
        throw new UnsureError(
          `that loses ${names.join(' and ')}, and the user did not say so. Send the call again with everything that stays true still in it`,
        );
      }
      if (!left && lost.length > 1 && lost.length > gained.length) {
        throw new UnsureError(
          `that loses ${lost.join(' and ')}, and the user did not say so. Send the call again with everything that stays true still in it`,
        );
      }
      if (old && extra.length && extra.length < gained.length) {
        throw new UnsureError(
          `the user did not say ${extra.join(', ')}. Send the call again and leave every figure they did not mention as it was`,
        );
      }
      if (left) {
        throw new UnsureError(
          `that would take out "${left.slice(0, 80)}". Change only what the user means, with {"action":"replace_text","find":"the exact old words","replace":"the new words"}`,
        );
      }
    }
  }
  if (
    SHORTER.test(said) &&
    rewritesAll(said) &&
    edits.some(edit =>
      /^(?:add|append|insert)/.test(read(edit, 'docx')?.op ?? ''),
    )
  ) {
    throw new EditError(
      'that puts the shorter text next to the old one. Send one edit {"action":"rewrite","text":"..."} with the whole document, reworded shorter',
    );
  }
  if (rewritesAll(said)) {
    edits = edits.map(edit => {
      const op = read(edit, 'docx');
      return op?.op === 'rewrite' && !op.section
        ? {...(edit as object), text: laidOut(lines, String(op.text))}
        : edit;
    });
  }
  if (!sure && rewritesAll(said)) {
    // "Make this shorter", and only the summary was: the rest is meant too.
    const body = linesOf(lines).map(line => line.text);
    const long = body.filter(text => text.length > 60).length;
    const texts = edits.map(edit => read(edit, 'docx'));
    const whole = texts.find(op => op?.op === 'rewrite');
    const wholeText = String(whole?.text ?? '').trim();
    const few = whole
      ? !whole.section && wholeText.length < body.join(' ').length * 0.3
      : texts.length < long / 3 &&
        texts.every(op =>
          /^(?:set_paragraph|replace_text)$/.test(op?.op ?? ''),
        );
    if (long > 2 && few && !sectionNamed(lines, said, true)) {
      throw new UnsureError(
        'the user means the whole document, not one paragraph. Send one edit {"action":"rewrite","text":"..."} with the text of every line of the document, reworded the way the user asks, headings and names included',
      );
    }
  }
  if (!sure) {
    overwritten(edits, bodyOf, said);
    const left = asksToDelete(said) ? null : forgotten(edits, said);
    const known = lines.join(' ').toLowerCase();
    const written = JSON.stringify(edits).toLowerCase();
    const name =
      asksToDelete(said) ||
      translatesAll(said) ||
      !edits.some(edit =>
        /^(?:set_paragraph|replace_text|append)/.test(
          read(edit, 'docx')?.op ?? '',
        ),
      )
        ? undefined
        : namesIn(said).find(
            one =>
              !known.includes(one.toLowerCase()) &&
              !written.includes(one.toLowerCase()),
          );
    if (name) {
      throw new UnsureError(
        `the user also spoke of ${name}, and ${name} is not in the change. Send the call again with ${name} in the right place`,
      );
    }
    if (left) {
      throw new UnsureError(
        `the user gave "${left}" and it is not in the change. Send the call again with it`,
      );
    }
  }
  // The same change twice, once as a line and once as words of that line:
  // after the first, the second finds nothing.
  const lined = edits
    .map(edit => read(edit, 'docx'))
    .filter(op => op?.op === 'set_paragraph')
    .map(op => [bodyOf(Number(op!.paragraph)), String(op!.text)]);
  edits = edits.filter(edit => {
    const op = read(edit, 'docx');
    return !(
      op?.op === 'replace_text' &&
      lined.some(
        ([was, now]) =>
          was.includes(String(op.find)) &&
          !now.includes(String(op.find)) &&
          now.includes(String(op.replace)),
      )
    );
  });
  const headless = edits
    .map(edit => read(edit, 'docx'))
    .find(op => op?.op === 'rewrite');
  const head = headless ? missingHead(lines, String(headless.text), said) : [];
  if (head.length) {
    edits = edits.map(edit => {
      const op = read(edit, 'docx');
      return op?.op === 'rewrite'
        ? {...(edit as object), text: `${head.join('\n')}\n${op.text}`}
        : edit;
    });
  }
  const anew = edits
    .map(edit => read(edit, 'docx'))
    .find(op => op?.op === 'rewrite');
  if (anew) {
    const was = linesOf(lines).map(line => line.text);
    const now = String(anew.text)
      .split(/\n+/)
      .filter(line => line.trim());
    if (
      now.length > 2 &&
      now.every((line, i) => new RegExp(`^\\s*${i + 1}[.)]?\\s`).test(line))
    ) {
      // The numbers of the lines are not part of the text.
      const bare = now.map(line =>
        line.replace(
          /^\s*\d+[.)]?\s+(?:\[(?:\p{L}+ \d|title|subtitle|bullet)\]\s*)?/iu,
          '',
        ),
      );
      now.splice(0, now.length, ...bare);
      edits = edits.map(edit =>
        read(edit, 'docx')?.op === 'rewrite'
          ? {...(edit as object), text: bare.join('\n')}
          : edit,
      );
    }
    const old = was.join(' ');
    const text = now.join(' ');
    if (!sure && was.length > 2 && (now.length > 2 || SHORTER.test(said))) {
      const bareOf = (one: string) =>
        plainText(one.replace(/^\s*(?:#+|[-*•])\s+/, ''));
      const before = new Set(was.map(bareOf));
      const kept = now.filter(
        line => line.length > 12 && before.has(bareOf(line)),
      );
      if (translatesAll(said) && kept.length > now.length / 3) {
        throw new UnsureError(
          'that text is still in the old language. Send {"action":"rewrite","text":"..."} again with every line translated into the language the user asked for',
        );
      }
      const long = now.filter(line => bareOf(line).length > 40);
      if (
        asksForTone(said) &&
        !SHORTER.test(said) &&
        long.length > 1 &&
        long.every(line => before.has(bareOf(line)))
      ) {
        throw new UnsureError(
          'not one sentence has new words. Send the whole text again with the sentences reworded the way the user asks, and every name, date and figure kept',
        );
      }
      const part = sectionNamed(lines, said, true);
      const partText = part ? [...part.texts.values()].join(' ') : '';
      if (
        SHORTER.test(said) &&
        (text.length > old.length * 0.95 ||
          // Word for word the part that should be shorter.
          (partText.length > 40 &&
            plainText(text).includes(plainText(partText))))
      ) {
        throw new UnsureError(
          `the new text is as long as the old one. Leave words and side remarks out, keep names, dates and figures, and send the whole text again in at most ${Math.round((old.match(/\S+/g)?.length ?? 10) * 0.7)} words`,
        );
      }
      const names = translatesAll(said)
        ? []
        : was
            // A point of a list may go from a shorter text.
            .filter(
              line =>
                !SHORTER.test(said) ||
                !lines.some(
                  one => one.includes('[bullet]') && one.endsWith(line),
                ),
            )
            .filter(line => !titleCased(line))
            // "[Your Name]" is a gap to fill.
            .map(line => line.replace(/\[[^\]]*\]/g, ' '))
            .flatMap(line =>
              lostNames(line, text, said).filter(
                name => !SHORTER.test(said) || !partlyThere(line, name, text),
              ),
            )
            .filter((name, i, all) => all.indexOf(name) === i);
      if (names.length && names.length < 4) {
        throw new UnsureError(
          `that leaves out ${names.join(' and ')}. Send the whole text again, title and greeting too, with everything that stays true still in it`,
        );
      }
    }
  }
  if (!sure && translatesAll(said) && !sectionNamed(lines, said)) {
    const ops = edits.map(edit => read(edit, 'docx'));
    const done = new Set(ops.map(op => Number(op?.paragraph)));
    const left = linesOf(lines).filter(
      line => /\p{L}{3}/u.test(line.text) && !done.has(line.number),
    );
    if (
      left.length &&
      ops.length > 1 &&
      ops.every(op => /paragraph|bullets/.test(op?.op ?? ''))
    ) {
      throw new UnsureError(
        `these lines are still in the old language: ${left
          .slice(0, 6)
          .map(line => `${line.number} "${line.text.slice(0, 30)}"`)
          .join(
            ', ',
          )}. Send {"action":"rewrite","text":"..."} with the whole translated text, headings too`,
      );
    }
  }
  const deleted = edits
    .map(edit => read(edit, 'docx'))
    .filter(op => op?.op === 'delete_paragraph')
    .map(op => bodyOf(Number(op!.paragraph)));
  // "Milan moved away, only Beatriz signs" moves no line.
  const moves = MOVES.test(
    said.replace(/(?<![\p{L}])moved (?:away|out|on|house|to \p{Lu})/gu, ' '),
  );
  if (!sure && deleted.length && !plainlyDeletes(said) && !moves) {
    throw new UnsureError(
      `that takes out "${deleted[0].slice(0, 80)}". If something in it is different now, write the new words over the old ones: {"action":"replace_text","find":"the exact old words","replace":"the new words"}. Only if it no longer applies at all, send the same call again`,
    );
  }
  const several = deleted.find(body => {
    const parts = body.match(/[^.!?]+[.!?]+(?=\s|$)/g) ?? [];
    return parts.length > 1 && parts.some(part => !speaksOf(part, said));
  });
  if (
    !sure &&
    several &&
    !/(?<![\p{L}])(?:section|part|paragraph|bit|all|everything|whole|abschnitt|absatz|sección|párrafo|partie|paragraphe|seção|parágrafo|sezione|paragrafo|alinea|stuk|deel)(?![\p{L}])/iu.test(
      said,
    ) &&
    !LAST_PARAGRAPH.test(said)
  ) {
    throw new UnsureError(
      `that takes out all of "${several.slice(0, 120)}". To take out or change one thing in it: {"action":"replace_text","find":"the exact old words","replace":"the new words"}. Only if all of it has to go, send the same call again`,
    );
  }
  if (!sure && deleted.length && unrelated(deleted, lines, said)) {
    unsure(deleted[0]);
  }
  const only =
    edits.length === 1 ? (edits[0] as Record<string, unknown>) : null;
  const action = String(only?.action ?? only?.op ?? '');
  if (
    last &&
    LAST_PARAGRAPH.test(said) &&
    /^(?:delete|remove)_?paragraph$/i.test(action)
  ) {
    return [{action: 'delete_paragraph', paragraph: last}];
  }
  if (
    edits.some(
      edit =>
        read(edit, 'docx')?.op === 'rewrite' &&
        !(edit as {again?: boolean}).again,
    ) &&
    !asksForNewWords(said)
  ) {
    const whole = edits.length === 1 ? read(edits[0], 'docx') : null;
    const few =
      whole?.op === 'rewrite' && whole.section === undefined
        ? asChanges(String(whole.text), lines, asksToDelete(said))
        : null;
    if (few) {
      return few;
    }
    throw new EditError(
      'this asks for one change, not for a new text. Use {"action":"replace_text","find":"the exact old words","replace":"the new words"}',
    );
  }
  // A rewrite whose "old text" is not in the document is one of all of it, and
  // has to pass the checks for that.
  const shown = lines.join(' ').replace(/\s+/g, ' ').toLowerCase();
  const op = only && read(only, 'docx');
  if (op?.passage) {
    const quoted = String(op.find)
      .split('\n')
      .map(line =>
        line
          .replace(/^\s*\d+\s+/, '')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase(),
      )
      .filter(Boolean);
    if (!quoted.some(line => shown.includes(line))) {
      return onlySection([{action: 'rewrite', text: op.replace}], lines, said);
    }
  }
  const done = placed(
    wholeSections(onlySection(edits, lines, said), lines, said),
    lines,
    said,
  );
  if (
    !sure &&
    asksForNewWords(said) &&
    !asksToDelete(said) &&
    !SHORTER.test(said) &&
    !/summar|zusammenfass|resum|résum|riassum|samenvat/i.test(said)
  ) {
    const ops = done.map(edit => read(edit, 'docx'));
    const texts = ops.map(one =>
      one?.op === 'set_paragraph' || one?.op === 'rewrite'
        ? String(one.text)
        : '',
    );
    const was = ops
      .map(one =>
        one?.op === 'set_paragraph'
          ? bodyOf(Number(one.paragraph))
          : one?.op === 'rewrite' && one.section === undefined
            ? linesOf(lines)
                .map(line => line.text)
                .join('\n')
            : '',
      )
      .join('\n');
    const lost = lostFigures(was, texts.join('\n')).filter(
      figure => !said.includes(figure),
    );
    if (lost.length) {
      throw new UnsureError(
        `the new text leaves out ${lost.slice(0, 5).join(', ')}. Send the call again with every date, time, amount and number of the old text in it`,
      );
    }
  }
  return done;
}

/**
 * A new paragraph "12 The tenant gives three months' notice", where line 12
 * says two months: the number is copied from the outline, so that line is
 * meant.
 */
function numbered(edit: unknown, lines: string[]): unknown {
  const o = edit as Record<string, unknown> | null;
  const line = /^\s*(\d+)\s+(\S[\s\S]*)$/.exec(String(o?.text ?? ''));
  const old = line && lines.find(one => one.startsWith(`${line[1]} `));
  if (
    !old ||
    !/^(?:add|append|insert)_?(?:paragraph|text|line)?$/i.test(
      String(o?.action ?? o?.op ?? ''),
    )
  ) {
    return edit;
  }
  const words = (text: string) =>
    text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const now = new Set(words(line[2]));
  const was = words(
    old.replace(
      /^\d+\s+(?:\[(?:heading \d[^\]]*|title|subtitle|bullet)\]\s*)?/i,
      '',
    ),
  );
  return was.length > 3 &&
    was.filter(word => now.has(word)).length >= was.length * 0.7
    ? {action: 'set_paragraph', paragraph: Number(line[1]), text: line[2]}
    : edit;
}

/** The model's edits, put right where the request leaves no doubt. */
/**
 * One new row sent in pieces, a cell or two each: {Date}, {Category},
 * {Description}, {Amount}. Pieces that say the same or fill each other's gaps
 * are one row.
 */
function oneRow(edits: unknown[]): unknown[] {
  const valuesOf = (edit: unknown) => {
    const op = read(edit, 'xlsx');
    const values = op?.op === 'append_row' ? op.values : null;
    return values && typeof values === 'object' && !Array.isArray(values)
      ? (values as Record<string, unknown>)
      : null;
  };
  const pieces = edits.map(valuesOf);
  if (edits.length < 2 || !pieces.every(one => one)) {
    return edits;
  }
  const whole: Record<string, unknown> = {};
  for (const piece of pieces) {
    for (const [key, value] of Object.entries(piece!)) {
      if (key in whole && String(whole[key]) !== String(value)) {
        return edits;
      }
      whole[key] = value;
    }
  }
  return Math.max(...pieces.map(one => Object.keys(one!).length)) <
    Object.keys(whole).length
    ? [{...(edits[0] as object), values: whole}]
    : edits;
}

/** "Add a row for Faro with 12 units": the row has to say Faro. */
const NEW_ROW_FOR =
  /(?:row|line|entry|order|sale|zeile|fila|ligne|riga|linha|rij)\s+(?:for|named|called|für|para|pour|per|voor)\s+(\p{Lu}[\p{L}'’-]+)/u;

export function asAsked(
  edits: unknown[],
  format: Format,
  lines: string[],
  said: string,
  /** The model was asked back about this very call and stands by it. */
  sure = false,
): unknown[] {
  if (!said.trim()) {
    // Nothing to go by.
    return edits;
  }
  if (format === 'xlsx') {
    edits = oneRow(edits);
    const name = NEW_ROW_FOR.exec(said)?.[1];
    if (
      name &&
      !sure &&
      edits.length === 1 &&
      /add_row/i.test(
        String((edits[0] as {action?: unknown} | null)?.action),
      ) &&
      !JSON.stringify(edits).toLowerCase().includes(name.toLowerCase())
    ) {
      throw new UnsureError(
        `"${name}" is missing in the new row: put it in the column it belongs to, next to the other values`,
      );
    }
  }
  if (onlyAsks(said)) {
    throw new EditError(
      'the user only asked something. Answer from the file; change nothing',
    );
  }
  const order = plainText(said);
  if (
    format !== 'xlsx' &&
    order.split(' ').length > 2 &&
    (asksForNewWords(said) || /(?<![\p{L}])please(?![\p{L}])/iu.test(said)) &&
    edits.some(edit => {
      const op = read(edit, format);
      return [op?.text, op?.replace, op?.title, op?.heading]
        .concat((op?.items ?? op?.bullets ?? []) as unknown[])
        .some(text => plainText(String(text ?? '')).includes(order));
    })
  ) {
    throw new EditError(
      `"${said.slice(0, 80)}" is what the user asks of you, not a text for the file. Do what it says`,
    );
  }
  const kind = otherKind(lines, said);
  if (kind?.sure && !asksToAdd(said)) {
    throw new EditError(
      `there is no "${kind.name}" in the file. Tell the user that and ask what is meant; do not change or add anything else`,
    );
  }
  if (kind && !sure && !asksToAdd(said)) {
    throw new UnsureError(
      `the file does not mention "${kind.name}". If it has nothing about that, tell the user so and change nothing. Only if the file has it in other words, send the same call again`,
    );
  }
  const absent = nothingAbout(lines, said);
  if (absent) {
    throw new EditError(
      `nothing in the file mentions "${absent}". Tell the user that and ask which part is meant; change nothing`,
    );
  }
  // {"action":"replace_text","find":"","replace":""} beside the real change.
  const real = edits.filter(edit => {
    const o = edit as Record<string, unknown> | null;
    return !(
      /^replace/i.test(String(o?.action ?? o?.op ?? '')) &&
      blank(o?.find) &&
      blank(o?.replace) &&
      blank(o?.text)
    );
  });
  edits = real.length ? real : edits;
  if (format === 'docx') {
    edits = edits.map(edit => numbered(edit, lines));
  }
  if (format !== 'xlsx') {
    const title = format === 'pptx' && retitled(slidesIn(lines), said);
    if (title) {
      return title;
    }
    const swap = swapOf(
      // "slide 3: Costs" is the outline's own wording, not the deck's.
      lines.map(line => line.replace(/^slide \d+: |^\s+- /, '')),
      said,
    );
    if (swap) {
      return [{action: 'replace_text', ...swap, all: true}];
    }
  }
  return format === 'xlsx'
    ? forSheet(edits, lines, said, sure)
    : format === 'pptx'
      ? forDeck(edits, lines, said, sure)
      : forText(edits, lines, said, sure);
}

const SOME_PAGES =
  /(?<![\p{L}\p{N}])(?:pages?|seiten?|páginas?|pagin[ae]s?|pagina's)\s+\d/iu;
/** "Only pages 1 and 2 of this PDF": those pages, not a new text. */
export const asksForPages = (said: string): boolean =>
  SOME_PAGES.test(said) && !asksToReword(said);
