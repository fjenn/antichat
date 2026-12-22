/**
 * Edits an Office file: operations in, new bytes and a plain list of what
 * changed out. Pure TypeScript, no native code, nothing to start up. The
 * given bytes are never modified.
 */
import {DocxEditor, paragraphText} from './docx';
import {
  EXAMPLES,
  normalizeOperation,
  type Format,
  type Operation,
} from './normalize';
import {EditError, OfficePackage, all, clip} from './package';
import {PptxEditor} from './pptx';
import {ThereAlready, XlsxEditor} from './xlsx';

export {EditError} from './package';
export {EXAMPLES, OPERATIONS, type Format, type Operation} from './normalize';

export interface EditResult {
  bytes: Uint8Array;
  /** One line per change, before and after, for the model and the user. */
  changes: string[];
}

const apply: {
  docx: (e: DocxEditor, o: any) => void;
  xlsx: (e: XlsxEditor, o: any) => void;
  pptx: (e: PptxEditor, o: any) => void;
} = {
  docx: (e, o) =>
    ({
      replace_text: () => e.replaceText(o),
      rewrite: () => e.rewrite(o),
      set_paragraph: () => e.setParagraph(o),
      append_paragraph: () => e.addParagraph(o),
      append_section: () => {
        e.addHeading({...o, text: o.heading});
        if (o.text) {
          e.addParagraph({text: String(o.text), after: o.after});
        }
        if (o.items?.length) {
          e.addBullets({items: o.items, after: o.after});
        }
      },
      append_bullets: () => e.addBullets(o),
      delete_paragraph: () => e.deleteParagraph(o),
      set_table_cell: () => e.setCell(o),
      add_table_row: () => e.addTableRow(o),
    })[o.op as string]!(),
  xlsx: (e, o) =>
    ({
      set_cell: () => e.setCell(o),
      append_row: () => e.appendRow(o),
      delete_row: () => e.deleteRow(o),
      add_total_row: () => e.addTotalRow(o),
      add_column: () => e.addColumn(o),
      rename_column: () => e.renameColumn(o),
      replace_text: () => e.replaceText(o),
    })[o.op as string]!(),
  pptx: (e, o) =>
    ({
      set_title: () => e.setTitle(o),
      set_text: () => e.setBody(o),
      add_slide: () => e.addSlide(o),
      delete_slide: () => e.deleteSlide(o),
      add_bullet: () => e.addBullet(o),
      replace_text: () => e.replaceText(o),
    })[o.op as string]!(),
};

/** Every line of a file, keyed so two versions can be compared. */
function snapshot(format: Format, pkg: OfficePackage): string[] {
  if (format === 'docx') {
    const editor = new DocxEditor(pkg);
    const parts = pkg.names(
      /^word\/(header|footer)\d*\.xml$|^word\/(foot|end)notes\.xml$/,
    );
    return [
      ...all(pkg.read('word/document.xml').documentElement, 'p').map(
        p => `${editor.styleName(p)}\t${paragraphText(p)}`,
      ),
      ...parts.flatMap(part =>
        all(pkg.read(part).documentElement, 'p').map(
          p => `\t${paragraphText(p)}`,
        ),
      ),
    ].filter(line => line.split('\t').slice(1).join('').trim());
  }
  if (format === 'pptx') {
    const editor = new PptxEditor(pkg);
    return editor
      .slides()
      .flatMap((path, i) => [
        `slide ${i + 1} title\t${editor.titleText(path)}`,
        ...editor.bodyLines(path).map(line => `slide ${i + 1}\t${line}`),
        ...all(pkg.read(path).documentElement, 'tc').map(
          cell => `slide ${i + 1} table\t${cell.textContent}`,
        ),
      ]);
  }
  const editor = new XlsxEditor(pkg);
  return editor.sheets().flatMap(sheet =>
    all(pkg.read(sheet.path).documentElement, 'c')
      .map(
        cell =>
          `${sheet.name}!${cell.getAttribute('r')}\t${editor.formula(cell) ?? editor.shown(cell)}`,
      )
      .filter(line => !line.endsWith('\t')),
  );
}

/** What differs between two snapshots, in words. */
function describe(format: Format, before: string[], after: string[]): string[] {
  const said = (line: string) => clip(line.split('\t').slice(1).join(' '), 80);
  if (format === 'xlsx') {
    const map = (lines: string[]) =>
      new Map(
        lines.map(
          line => line.split(/\t(.*)/s).slice(0, 2) as [string, string],
        ),
      );
    const a = map(before);
    const b = map(after);
    const out: string[] = [];
    b.forEach((value, key) => {
      if (a.get(key) !== value) {
        out.push(
          `${key}: ${a.has(key) ? clip(a.get(key)!, 40) : '(empty)'} → ${clip(value, 40)}`,
        );
      }
    });
    a.forEach((value, key) => {
      if (!b.has(key)) {
        out.push(`${key}: ${clip(value, 40)} → (empty)`);
      }
    });
    return out;
  }
  // Common start and end off; the middle is small for real edits.
  let start = 0;
  while (
    start < before.length &&
    start < after.length &&
    before[start] === after[start]
  ) {
    start++;
  }
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end++;
  }
  const gone = before.slice(start, before.length - end);
  const come = after.slice(start, after.length - end);
  const left = new Map<string, number>();
  come.forEach(line => left.set(line, (left.get(line) ?? 0) + 1));
  const removed = gone.filter(line => {
    const n = left.get(line) ?? 0;
    if (n) {
      left.set(line, n - 1);
    }
    return !n;
  });
  const added = come.filter(line => {
    const n = left.get(line) ?? 0;
    if (n) {
      left.set(line, n - 1);
    }
    return n > 0;
  });
  const out: string[] = [];
  const where = (line: string) =>
    format === 'pptx' ? `${line.split('\t')[0]}: ` : '';
  for (let i = 0; i < Math.max(removed.length, added.length); i++) {
    if (
      removed[i] !== undefined &&
      added[i] !== undefined &&
      where(removed[i]) === where(added[i])
    ) {
      out.push(`${where(added[i])}"${said(removed[i])}" → "${said(added[i])}"`);
      continue;
    }
    if (added[i] !== undefined) {
      out.push(`${where(added[i])}added "${said(added[i])}"`);
    }
    if (removed[i] !== undefined) {
      out.push(`${where(removed[i])}removed "${said(removed[i])}"`);
    }
  }
  return out;
}

const editorOf = (format: Format, pkg: OfficePackage): any =>
  format === 'docx'
    ? new DocxEditor(pkg)
    : format === 'xlsx'
      ? new XlsxEditor(pkg)
      : new PptxEditor(pkg);

export function editOffice(
  bytes: Uint8Array,
  format: Format,
  operations: unknown,
): EditResult {
  const list = (Array.isArray(operations) ? operations : [operations])
    // {"edits": [...]} once more inside the list.
    .flatMap(o => (Array.isArray(o?.edits) ? o.edits : [o]))
    .filter(o => o && typeof o === 'object' && Object.keys(o).length > 0);
  if (!list.length) {
    throw new EditError(
      `no operations were given. Example: ${EXAMPLES[format]}`,
    );
  }
  const ops = together(list.map(o => normalizeOperation(o, format)));
  const pkg = OfficePackage.open(bytes);
  const before = snapshot(format, pkg);
  const editor = editorOf(format, pkg);
  for (const op of inOrder(ops)) {
    try {
      apply[format](editor as never, op);
    } catch (error) {
      // Beside a real change, a row that is there already is a slip.
      if (!(error instanceof ThereAlready) || ops.length === 1) {
        throw error;
      }
    }
  }
  if (format === 'xlsx') {
    editor.finish();
  }
  const saved = pkg.save();
  // Read back from the saved bytes: what is reported is what is in the file.
  const check = OfficePackage.open(saved);
  const changes = describe(format, before, snapshot(format, check));
  if (!changes.length) {
    throw new EditError('the file already says that, so nothing changed');
  }
  return {bytes: saved, changes};
}

/** A new slide and the points written right after it are one slide. */
function together(ops: Operation[]): Operation[] {
  const out: Operation[] = [];
  if (ops.length > 1 && ops.some(op => op.op === 'rewrite')) {
    throw new EditError(
      'rewrite replaces the whole document, so it is used alone and once, with the whole new text. For one paragraph use {"action":"set_paragraph","paragraph":5,"text":"..."}',
    );
  }
  ops.forEach((op, index) => {
    const last = out[out.length - 1];
    if (op.op === 'add_column') {
      // Small models write the same new column two or three times.
      const twin = out.find(
        o => o.op === 'add_column' && o.header === op.header,
      );
      if (twin) {
        twin.formula = twin.formula ?? op.formula;
        twin.values = twin.values ?? op.values;
        return;
      }
    }
    const fills = (o?: Operation) =>
      o?.op === 'set_cell' && /^\s*=/.test(String(o.value));
    if (
      last?.op === 'add_column' &&
      !last.formula &&
      !last.values?.length &&
      fills(op) &&
      !fills(ops[index + 1])
    ) {
      // A new column with a formula in its first cell: for every row.
      last.formula = String(op.value);
      return;
    }
    if (
      last?.op === 'add_slide' &&
      (op.op === 'add_bullet' || op.op === 'set_text') &&
      (last.open || !(last.bullets ?? []).filter(Boolean).length)
    ) {
      last.bullets = [
        ...(last.bullets ?? []).filter(Boolean),
        ...String(op.text).split('\n'),
      ];
      last.open = true;
    } else {
      out.push(op);
    }
  });
  return out;
}

/** New paragraphs and slides without a place of their own: they go last. */
export function placedLast(edits: unknown[]): unknown[] {
  return edits.map(edit => {
    const it = edit as Record<string, unknown> | null;
    if (
      !it ||
      typeof it !== 'object' ||
      !/^(?:add|append|insert)/i.test(String(it.action ?? it.op ?? ''))
    ) {
      return edit;
    }
    const rest = {...it};
    delete rest.after;
    delete rest.after_paragraph;
    delete rest.after_slide;
    // "Add a final paragraph" sent with {"paragraph": 1}.
    if (/paragraph|bullets|section/i.test(String(it.action ?? it.op))) {
      delete rest.paragraph;
    }
    return rest;
  });
}

/** The header of a new column that these edits leave without any value. */
export function emptyColumn(
  operations: unknown,
  format: Format,
): string | null {
  if (format !== 'xlsx') {
    return null;
  }
  try {
    const ops = together(
      (operations as unknown[]).map(o => normalizeOperation(o, format)),
    );
    const added = ops.find(
      (op, i) =>
        op.op === 'add_column' &&
        !op.formula &&
        !op.values?.length &&
        !ops.slice(i + 1).some(next => next.op === 'set_cell'),
    );
    return added ? String(added.header) : null;
  } catch {
    return null;
  }
}

/** The text of a rewrite of the whole document; null for any other edit. */
export function wholeText(edits: unknown[]): string | null {
  for (const edit of edits) {
    try {
      const op = normalizeOperation(edit, 'docx');
      if (op.op === 'rewrite') {
        return String(op.text);
      }
    } catch {
      // Told to the model when the edits are made.
    }
  }
  return null;
}

/** What a set of edits leaves half done, for the model to check. */
export function unfinished(operations: unknown, format: Format): string | null {
  let ops: Operation[];
  try {
    ops = together(
      (operations as unknown[]).map(o => normalizeOperation(o, format)),
    );
  } catch {
    return null;
  }
  const last = ops[ops.length - 1];
  if (last?.op === 'append_section' && !last.text && !last.items?.length) {
    return 'Only a heading was added. If the user also gave text or points for under it, call edit_file again with add_paragraph or add_bullets now';
  }
  if (
    last?.op === 'add_slide' &&
    !(last.bullets ?? []).filter(Boolean).length
  ) {
    return 'The new slide has only a title. If the user also gave text for it, call edit_file again with add_bullet now';
  }
  return null;
}

/**
 * As written, since paragraph and slide numbers stay those the model saw.
 * Only rows move up when one goes: those come last, from the bottom.
 */
function inOrder(ops: Operation[]): Operation[] {
  const deletes = ops.filter(o => o.op === 'delete_row');
  return [
    ...ops.filter(o => o.op !== 'delete_row'),
    ...deletes.sort((a, b) => (Number(b.row) || 0) - (Number(a.row) || 0)),
  ];
}

/** The file as numbered lines, for the model to point at. */
export function outlineOffice(bytes: Uint8Array, format: Format): string[] {
  return editorOf(format, OfficePackage.open(bytes)).outline();
}

export const formatOf = (name: string): Format | undefined => {
  const ext = /\.(docx|xlsx|pptx|csv|tsv)$/i.exec(name)?.[1]?.toLowerCase();
  // A CSV file is changed as a sheet (csv.ts).
  return ext === 'csv' || ext === 'tsv' ? 'xlsx' : (ext as Format | undefined);
};
