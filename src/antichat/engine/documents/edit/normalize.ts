/**
 * What models write, turned into the operations the editors know: other
 * names for the same thing, fields nested one level too deep, a missing
 * operation name. Port of the Mac app's tables (its edit runs on T1 models).
 */
import {EditError} from './package';

export type Format = 'docx' | 'xlsx' | 'pptx';
export type Operation = {op: string; [field: string]: any};

export const OPERATIONS: Record<Format, string[]> = {
  xlsx: [
    'set_cell',
    'append_row',
    'delete_row',
    'add_total_row',
    'add_column',
    'rename_column',
    'replace_text',
  ],
  docx: [
    'replace_text',
    'set_paragraph',
    'append_paragraph',
    'append_section',
    'append_heading',
    'append_bullets',
    'delete_paragraph',
    'rewrite',
    'set_table_cell',
    'add_table_row',
  ],
  pptx: [
    'set_title',
    'set_text',
    'add_slide',
    'delete_slide',
    'add_bullet',
    'replace_text',
  ],
};

const ALIASES: Record<string, string> = {
  set: 'set_cell',
  set_value: 'set_cell',
  update_cell: 'set_cell',
  modify_cell: 'set_cell',
  edit_cell: 'set_cell',
  write_cell: 'set_cell',
  change_cell: 'set_cell',
  add_row: 'append_row',
  insert_row: 'append_row',
  new_row: 'append_row',
  remove_row: 'delete_row',
  total_row: 'add_total_row',
  add_total: 'add_total_row',
  insert_column: 'add_column',
  new_column: 'add_column',
  append_column: 'add_column',
  replace: 'replace_text',
  rename: 'replace_text',
  find_replace: 'replace_text',
  edit_text: 'replace_text',
  change_text: 'replace_text',
  rewrite_paragraph: 'set_paragraph',
  replace_paragraph: 'set_paragraph',
  edit_paragraph: 'set_paragraph',
  update_paragraph: 'set_paragraph',
  add_paragraph: 'append_paragraph',
  insert_paragraph: 'append_paragraph',
  add_text: 'append_paragraph',
  append_text: 'append_paragraph',
  add_heading: 'append_heading',
  insert_heading: 'append_heading',
  add_bullets: 'append_bullets',
  insert_bullets: 'append_bullets',
  add_list: 'append_bullets',
  remove_paragraph: 'delete_paragraph',
  set_slide_title: 'set_title',
  change_title: 'set_title',
  edit_title: 'set_title',
  rename_slide: 'set_title',
  insert_slide: 'add_slide',
  new_slide: 'add_slide',
  append_slide: 'add_slide',
  remove_slide: 'delete_slide',
  remove_bullet: 'delete_bullet',
  delete_point: 'delete_bullet',
  remove_point: 'delete_bullet',
  add_bullet_point: 'add_bullet',
  append_bullet: 'add_bullet',
  insert_bullet: 'add_bullet',
  set_subtitle: 'set_text',
  set_body: 'set_text',
  set_slide_text: 'set_text',
  change_subtitle: 'set_text',
  insert_text: 'append_paragraph',
  add_section: 'append_section',
  update_row: 'set_cell',
  update: 'set_cell',
  add_sum: 'add_total_row',
  sum: 'add_total_row',
  change_header: 'rename_column',
  rename_header: 'rename_column',
  rewrite_document: 'rewrite',
  rewrite_all: 'rewrite',
  replace_all: 'rewrite',
  set_content: 'rewrite',
};

const FIELDS: Record<string, string> = {
  range: 'cell',
  target: 'cell',
  address: 'cell',
  ref: 'cell',
  cell_ref: 'cell',
  new_value: 'value',
  old: 'find',
  old_text: 'find',
  search: 'find',
  new: 'replace',
  new_text: 'replace',
  replacement: 'replace',
  slide_number: 'slide',
  slide_index: 'slide',
  name: 'header',
  column_name: 'header',
  content: 'text',
  bullet: 'text',
  points: 'items',
  list: 'items',
  paragraph_number: 'paragraph',
  after_paragraph: 'after',
  after_slide: 'after',
  row_number: 'row',
  row_index: 'row',
  paragraph_text: 'text',
  title_text: 'text',
  new_title: 'text',
  bullet_points: 'items',
  new_name: 'header',
  new_header: 'header',
  col: 'column',
  formula_text: 'formula',
};

const WRAPPERS: Record<string, string> = {
  paragraph: 'append_paragraph',
  heading: 'append_heading',
  bullets: 'append_bullets',
  slide: 'add_slide',
  row: 'append_row',
  column: 'add_column',
  cell: 'set_cell',
  title: 'set_title',
  bullet: 'add_bullet',
  replace: 'replace_text',
  total: 'add_total_row',
};

/** Pieces of the model's own call format that ended up inside a text. */
const LEAKED = /<\/?(?:parameter|function|tool_call|file)>|```json/;

const NEEDS: Record<string, string[]> = {
  append_row: ['values'],
  add_column: ['header'],
  rename_column: ['column', 'header'],
  rewrite: ['text'],
  replace_text: ['find'],
  set_paragraph: ['paragraph', 'text'],
  append_paragraph: ['text'],
  append_section: ['heading'],
  append_bullets: ['items'],
  delete_paragraph: ['paragraph'],
  set_table_cell: ['row', 'column', 'text'],
  add_table_row: ['values'],
  set_title: ['slide', 'text'],
  set_text: ['slide', 'text'],
  add_slide: ['title'],
  delete_slide: ['slide'],
  add_bullet: ['slide', 'text'],
};

export const EXAMPLES: Record<Format, string> = {
  xlsx: '{"action":"set_cell","column":"Price","row":"Lamp","value":20} or {"action":"add_row","values":{"Item":"Lamp","Price":20}}',
  docx: '{"action":"replace_text","find":"Draft","replace":"Final"} or {"action":"add_section","heading":"...","text":"..."}',
  pptx: '{"action":"set_title","slide":2,"text":"..."} or {"action":"add_slide","bullets":["..."],"title":"..."}',
};

const empty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

function infer(o: any, format: Format): string {
  if ('sum_columns' in o) return 'add_total_row';
  if (format === 'xlsx' && 'column' in o && 'value' in o) return 'set_cell';
  if ('header' in o && format === 'xlsx') return 'add_column';
  if ('find' in o && 'replace' in o) return 'replace_text';
  if ('items' in o) return 'append_bullets';
  if (format === 'xlsx' && ('match' in o || 'cell' in o) && 'value' in o)
    return 'set_cell';
  if (format === 'xlsx' && 'values' in o) return 'append_row';
  if (format === 'pptx' && 'slide' in o && 'title' in o && !('text' in o))
    return 'set_title';
  if (format === 'pptx' && 'slide' in o && 'text' in o) return 'add_bullet';
  if (format === 'pptx' && 'title' in o) return 'add_slide';
  if (format === 'docx' && 'paragraph' in o && 'text' in o)
    return 'set_paragraph';
  if (format === 'docx' && 'text' in o) return 'append_paragraph';
  return '';
}

/** "newText", "New Text" and "Column" as the fields are written here. */
const fieldName = (key: string): string =>
  key
    .trim()
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_')
    .toLowerCase();

const ROW_KEYS = ['row', 'row_number', 'row_index'];

/** `{order_id: 1005}`, `{Column: "Item", Value: "Lamp"}`, `{row: 6}`, "Lamp". */
function readMatch(match: unknown): {row?: unknown; match?: unknown} {
  if (!match || typeof match !== 'object' || Array.isArray(match)) {
    return {match};
  }
  const entries = Object.entries(match).map(
    ([key, value]) => [fieldName(key), value, key] as const,
  );
  const get = (...names: string[]) =>
    entries.find(([key]) => names.includes(key))?.[1];
  const equals = get('equals', 'value', 'is', 'contains', 'text');
  if (equals !== undefined) {
    return {match: {column: get('column', 'col', 'column_name'), equals}};
  }
  const row = get(...ROW_KEYS);
  if (row !== undefined) {
    return {row};
  }
  const cell = get('cell', 'ref', 'address');
  const at = /^[A-Z]{1,3}(\d+)$/i.exec(String(cell ?? ''));
  if (at) {
    return {row: Number(at[1])};
  }
  const own = entries.find(([key]) => !['column', 'col', 'cell'].includes(key));
  return own
    ? {match: {column: own[2], equals: own[1]}}
    : cell !== undefined
      ? {row: cell}
      : {};
}

function flatten(source: any): any {
  const o: any = {};
  Object.entries(source ?? {}).forEach(([key, value]) => {
    o[fieldName(key)] = value;
  });
  if ('match' in o) {
    const read = readMatch(o.match);
    delete o.match;
    if (read.match !== undefined) {
      o.match = read.match;
    } else if (read.row !== undefined && o.row === undefined) {
      o.row = read.row;
    }
  }
  for (const key of Object.keys(o)) {
    const value = o[key];
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      key !== 'match' &&
      key !== 'values' &&
      !(key === 'row' && Object.keys(value).length)
    ) {
      delete o[key];
      Object.entries(value).forEach(([k, v]) => {
        if (!(k in o)) {
          o[k] = v;
        }
      });
      if (!o.op && WRAPPERS[key]) {
        o.op = WRAPPERS[key];
      }
    }
  }
  return o;
}

/** "=D*0.1", "0.1 * D", "{Price}*2", but no "n/a" or "2024-01-05". */
const isFormula = (value: unknown): value is string =>
  typeof value === 'string' &&
  (/^\s*=/.test(value) ||
    /^\s*(?:[\d.]+\s*[*/+-]\s*(?:[A-Z]{1,2}\d*|\{[^}]+\})|(?:[A-Z]{1,2}\d*|\{[^}]+\})\s*[*/+-]\s*[\d.]+)\s*$/.test(
      value,
    ));

/** Fields of a spreadsheet edit that models put in other places. */
function readSheetFields(o: any, said: string): string {
  let op = said;
  if (
    ['set_cell', 'add_column', 'rename_column', 'add_total_row'].includes(op)
  ) {
    // The fields of the edit written one level too deep, under "values".
    const inner = o.values;
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
      for (const key of ['column', 'header', 'formula', 'value']) {
        if (key in inner && empty(o[key])) {
          o[key] = inner[key];
        }
      }
      // {"values": {"Commission": "=D*0.1"}}: one formula for every row.
      const [name, worked] =
        Object.entries(inner).find(([, value]) => isFormula(value)) ?? [];
      if (op === 'add_column' && worked && empty(o.formula)) {
        o.formula = worked;
        o.header = empty(o.header) ? name : o.header;
      }
      delete o.values;
    }
  }
  if (op === 'append_row' && o.row && typeof o.row === 'object') {
    o.values = Array.isArray(o.row) ? o.row : {...o.row, ...o.values};
    delete o.row;
  }
  if (['set_cell', 'replace_text'].includes(op) && 'header' in o) {
    op = 'rename_column';
  }
  if (op === 'rename_column' && empty(o.header)) {
    o.header = o.value ?? o.text ?? o.replace;
  }
  if (op === 'rename_column' && empty(o.column)) {
    o.column = o.find ?? o.match?.equals ?? o.match?.column;
  }
  if (op === 'add_column') {
    o.header = o.header ?? o.column;
    if (empty(o.formula) && isFormula(o.value)) {
      o.formula = o.value;
    }
  }
  if (op === 'add_total_row' && empty(o.sum_columns)) {
    o.sum_columns = o.columns ?? o.column;
  }
  if (op === 'append_row' && o.values && typeof o.values === 'object') {
    // {"Amount": "SUM(amount)"} is a total, not a row.
    const sums = Object.entries(o.values).filter(
      ([, value]) => typeof value === 'string' && /^=?\s*sum\s*\(/i.test(value),
    );
    if (sums.length && Object.keys(o.values).length - sums.length <= 1) {
      o.sum_columns = sums.map(([key]) => key);
      return 'add_total_row';
    }
  }
  if (op === 'set_cell') {
    if (
      empty(o.cell) &&
      typeof o.column === 'string' &&
      /^[A-Z]{1,3}\d+$/.test(o.column)
    ) {
      o.cell = o.column;
    }
    if (empty(o.cell) && empty(o.row) && o.match === undefined) {
      const by = o.equals ?? o.find ?? o.item ?? o.id;
      if (!empty(by)) {
        o.match = {equals: by};
      }
    }
    if (empty(o.value) && !empty(o.text)) {
      o.value = o.text;
    }
    // "}21.50": a bracket that slipped into a number.
    const slip =
      typeof o.value === 'string' &&
      /^[\s{}[\]"':]*(-?\d[\d.,]*)[\s{}[\]"']*$/.exec(o.value);
    if (slip) {
      o.value = slip[1];
    }
    if (!('value' in o) && 'formula' in o) {
      o.value = o.formula;
    }
  }
  return op;
}

/** One paragraph with a place: not the whole document, whatever it says. */
export const rewritesOne = (o: any): boolean =>
  Number(o.after) > 0 &&
  typeof o.text === 'string' &&
  !/\n/.test(o.text.trim());

/** "[Kop 2] Werk": the model translated the mark along with the text. */
const OWN_MARK = /^([ \t]*(?:\d+[ \t]+)?)\[\p{L}{2,14} (\d)\](?=[ \t]*\S)/gimu;
const OTHER_MARK =
  /^([ \t]*(?:\d+[ \t]+)?)\[\p{L}{3,18}\](?=[ \t]*[\p{L}\d"“(])/gimu;
export const plainMarks = (text: string): string =>
  (text.match(OWN_MARK) ?? []).length > 1 &&
  // Marks copied as they are: "[Address] | [Phone]" is the user's own text.
  !/^[ \t]*(?:\d+[ \t]+)?\[heading \d\]/im.test(text)
    ? text
        .replace(OWN_MARK, '$1[Heading $2]')
        .replace(OTHER_MARK, (whole, before, at) =>
          /\[(?:title|subtitle|bullet)\]/i.test(whole)
            ? whole
            : `${before}[${at === 0 ? 'Title' : 'bullet'}]`,
        )
    : text;

/** "[Heading 3] Summary": the marks of the outline are no part of the text. */
const MARK =
  /^[ \t]*(?:\d+[ \t]+)?\[(?:heading \d|title|subtitle|bullet)\][ \t]*/gim;

/** A copied outline as Markdown: no line numbers, marks as "###" and "-". */
function fromOutline(source: string): string {
  const text = plainMarks(source);
  const marked = /^[ \t]*\d+[ \t]+\[(?:heading \d|title|subtitle|bullet)\]/im;
  const plain = marked.test(text)
    ? text.replace(/^[ \t]*\d+[ \t]+/gm, '')
    : text;
  return plain
    .replace(
      /^[ \t]*\[heading (\d)\][ \t]*/gim,
      (_, n) => `${'#'.repeat(Math.min(6, Math.max(1, Number(n))))} `,
    )
    .replace(/^[ \t]*\[bullet\][ \t]*/gim, '- ');
}

/** "rewrite" of a passage it quotes: that passage, not the document. */
export const quotesOld = (o: any): boolean =>
  !empty(o.text) && (!empty(o.find) || !empty(o.replace));

export function normalizeOperation(source: any, format: Format): Operation {
  const flat = flatten(source);
  const o: any = {};
  Object.entries(flat).forEach(([key, value]) => {
    o[FIELDS[key] ?? key] = value;
  });
  if (
    typeof o.paragraph === 'string' &&
    !/^\d+$/.test(o.paragraph.trim()) &&
    !('text' in o)
  ) {
    o.text = o.paragraph;
    delete o.paragraph;
  }
  const said = String(o.op || o.action || o.type || '')
    .trim()
    .toLowerCase()
    .replace(/[- ]/g, '_');
  let op = ALIASES[said] ?? (said || infer(o, format));
  if (format === 'xlsx') {
    op = readSheetFields(o, op);
  }
  if (format === 'docx' && op === 'set_cell') {
    op = 'set_table_cell';
  }
  if (op === 'set_table_cell' && empty(o.text) && 'value' in o) {
    o.text = String(o.value);
  }
  if (format === 'docx' && op === 'append_row') {
    op = 'add_table_row';
  }
  if (op === 'add_slide' && empty(o.title)) {
    const list = Array.isArray(o.bullets)
      ? o.bullets.flatMap((b: unknown) => String(b).split('\n'))
      : [];
    if (list.length) {
      [o.title, ...o.bullets] = list;
    }
  }
  if (op === 'add_slide' && 'items' in o && !('bullets' in o)) {
    o.bullets = o.items;
  }
  if (op === 'add_slide' && empty(o.bullets) && !empty(o.text)) {
    o.bullets = String(o.text).split('\n');
  }
  if (op === 'add_slide' && typeof o.bullets === 'string') {
    o.bullets = o.bullets.split('\n');
  }
  if (op === 'add_slide' && Array.isArray(o.bullets)) {
    // The title once more is no point of the slide.
    const title = String(o.title).trim().toLowerCase();
    o.bullets = o.bullets.filter(
      (point: unknown) => String(point).trim().toLowerCase() !== title,
    );
  }
  if (op === 'append_heading' || op === 'append_section') {
    const heading = o.heading ?? o.heading_text ?? o.header ?? o.title;
    const points = [o.items, o.bullets].find(v => !empty(v));
    if (empty(heading)) {
      // "Parking\nGuests can park…" in one piece.
      const [head, ...under] = String(o.text ?? '').split('\n');
      o.heading = head.trim();
      o.text = under.join('\n\n').trim();
    } else {
      o.heading = String(heading);
      o.text = String(o.text ?? '').trim() === o.heading ? '' : (o.text ?? '');
    }
    o.items = typeof points === 'string' ? points.split('\n') : points;
    op = 'append_section';
  }
  if (format === 'docx') {
    for (const key of ['text', 'find', 'replace']) {
      if (typeof o[key] === 'string') {
        if (key === 'text' && op === 'rewrite' && /\S\s*\n/.test(o.text)) {
          o.text = fromOutline(o.text);
        }
        o[key] = o[key].replace(MARK, '');
      }
    }
  }
  if (op === 'rewrite' && empty(o.text) && Array.isArray(o.items)) {
    o.text = o.items.map(String).join('\n');
  }
  if (op === 'rewrite' && !empty(o.text)) {
    // {"action":"rewrite","heading":"Experience","text":"…"}: that section.
    const heading = o.heading ?? o.header ?? o.title;
    if (!empty(heading)) {
      const title = String(heading)
        .replace(MARK, '')
        .replace(/^#+\s+/, '')
        .trim();
      const [line] = String(o.text).trim().split('\n');
      const same =
        line.replace(/^[#*\s]+|[*\s]+$/g, '').toLowerCase() ===
        title.toLowerCase();
      o.section = title;
      o.text = same ? o.text : `### ${title}\n${o.text}`;
      delete o.after;
      delete o.find;
      delete o.replace;
      delete o.paragraph;
    }
  }
  if (op === 'rewrite' && empty(o.paragraph) && quotesOld(o)) {
    const old = String(empty(o.find) ? o.replace : o.find).trim();
    const text = String(o.text).trim();
    const [first, ...rest] = text.split(/\n+/);
    if (
      !/\n/.test(old) &&
      first.replace(/^\s*#+\s+/, '').trim() === old &&
      rest.length === 1
    ) {
      // The heading, and under it the new text.
      op = 'set_paragraph';
      o.paragraph = old;
      o.below = true;
      o.text = rest[0];
    } else {
      op = 'replace_text';
      o.find = old;
      o.replace = text;
      o.passage = true;
    }
  }
  if (op === 'rewrite' && !empty(o.paragraph)) {
    op = 'set_paragraph';
  }
  if (op === 'rewrite' && rewritesOne(o)) {
    // "rewrite after 4": the paragraph under that heading.
    op = 'set_paragraph';
    o.paragraph = Number(o.after);
    o.below = true;
  }
  if (op === 'add_bullet') {
    const points = [o.bullets, o.items, o.text].find(v => !empty(v));
    o.text = Array.isArray(points) ? points.map(String).join('\n') : points;
  }
  if (Array.isArray(o.text)) {
    if (op === 'append_bullets' && empty(o.items)) {
      o.items = o.text;
    }
    o.text = o.text.map(String).join('\n');
  }
  if (op === 'append_bullets' && empty(o.items) && !empty(o.bullets)) {
    o.items = o.bullets;
  }
  if (
    (op === 'append_bullets' || op === 'append_paragraph') &&
    empty(o.after) &&
    Number(o.paragraph) > 0
  ) {
    // "paragraph 8": the line it goes under.
    o.after = Number(o.paragraph);
  }
  if (op === 'append_bullets' && typeof o.items === 'string') {
    o.items = o.items.split('\n');
  }
  if (op === 'append_bullets' && empty(o.items) && !empty(o.text)) {
    o.items = String(o.text).split('\n');
  }
  if (['edit_slide', 'update_slide', 'modify_slide'].includes(op)) {
    op =
      'title' in o && !('text' in o)
        ? 'set_title'
        : 'text' in o
          ? 'set_text'
          : op;
  }
  if (op === 'set_title' && !('text' in o) && 'title' in o) {
    o.text = o.title;
  }
  if (op === 'replace_text' && !('replace' in o) && 'text' in o) {
    o.replace = o.text;
  }
  if (op === 'delete_bullet' && format === 'pptx') {
    op = 'replace_text';
    o.find = o.find ?? o.text;
    o.replace = '';
  }
  const unit = /^\d[\d.,]*( \p{L}+| ?[€$£%])$/u.exec(String(o.find ?? ''));
  if (op === 'replace_text' && unit && /^\d[\d.,]*$/.test(String(o.replace))) {
    // "250 euros" to "350": still euros.
    o.replace = `${o.replace}${unit[1]}`;
  }
  if (op === 'set_paragraph' && empty(o.text) && !empty(o.replace)) {
    o.text = o.replace;
  }
  if (op === 'replace_text' && empty(o.find)) {
    // The whole new line in "text", and only the new words in "replace".
    const within =
      !empty(o.text) &&
      !empty(o.replace) &&
      String(o.text).includes(String(o.replace));
    const text = within ? o.text : (o.replace ?? o.text);
    if (format === 'pptx' && !empty(o.slide)) {
      op = 'set_text';
      o.text = text;
    } else if (format === 'docx' && !empty(o.paragraph)) {
      op = 'set_paragraph';
      o.text = text;
    }
  }
  if (op === 'set_cell' && typeof o.cell === 'string' && o.cell.includes('!')) {
    [o.sheet, o.cell] = o.cell.replace(/'/g, '').split('!');
  }
  if (op === 'add_total_row' && typeof o.sum_columns === 'string') {
    o.sum_columns = [o.sum_columns];
  }
  if (!OPERATIONS[format].includes(op)) {
    throw new EditError(
      `"${said || 'no op'}" is not possible in a .${format} file. Use one of: ${OPERATIONS[format].join(', ')}. Example: ${EXAMPLES[format]}`,
    );
  }
  for (const [key, value] of Object.entries(o)) {
    if (typeof value === 'string' && LEAKED.test(value)) {
      throw new EditError(
        `"${key}" holds more than the new words; write only those`,
      );
    }
  }
  const missing = (NEEDS[op] ?? []).filter(key => empty(o[key]));
  if (op === 'replace_text' && o.replace === undefined) {
    missing.push('replace');
  }
  if (op === 'set_cell' && !('value' in o)) {
    missing.push('value');
  }
  if (missing.length) {
    throw new EditError(
      `${op} also needs ${missing.join(', ')}. Example: ${op === 'delete_paragraph' ? '{"action":"delete_paragraph","paragraph":5} with the number in front of it' : EXAMPLES[format]}`,
    );
  }
  for (const key of ['text', 'title', 'heading']) {
    // Markdown does not belong in a finished file.
    if (typeof o[key] === 'string' && op !== 'rewrite') {
      o[key] = o[key].replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,6}\s+/, '');
    }
  }
  o.op = op;
  return o;
}
