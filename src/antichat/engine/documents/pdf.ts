/** What can be done to a PDF as it is: pages and form fields, with pdf-lib. */
import {EditError} from './edit/package';

export type PdfActionName =
  | 'fill_form'
  | 'merge'
  | 'keep_pages'
  | 'delete_pages'
  | 'rotate';

export interface PdfField {
  name: string;
  type: 'text' | 'checkbox' | 'choice';
  options?: string[];
  value?: string;
}

const lib = () =>
  require('@cantoo/pdf-lib') as typeof import('@cantoo/pdf-lib');

async function open(bytes: Uint8Array) {
  try {
    return await lib().PDFDocument.load(bytes, {updateMetadata: false});
  } catch (error) {
    throw new EditError(
      /encrypt/i.test(String(error))
        ? 'this PDF is protected with a password, so it cannot be changed'
        : 'this PDF is damaged and cannot be changed',
    );
  }
}

/** "1-3, 5, last" → page numbers in the order given. */
export function pageList(value: unknown, count: number): number[] {
  const text = (Array.isArray(value) ? value.join(',') : String(value ?? ''))
    .toLowerCase()
    .replace(/\blast\b|\bend\b/g, String(count))
    .replace(/\bfirst\b/g, '1')
    .replace(/\s*(?:-|–|to|through|bis)\s*/g, '-')
    .replace(/\band\b|\bpages?\b/g, ' ');
  if (!text.trim() || /\ball\b/.test(text)) {
    return Array.from({length: count}, (_, i) => i + 1);
  }
  const out: number[] = [];
  for (const part of text.split(/[\s,;]+/).filter(Boolean)) {
    const range = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!range) {
      throw new EditError(
        `"${part}" is not a page. Write pages like "1-3,5"; this file has ${count}`,
      );
    }
    const from = Number(range[1]);
    const to = Number(range[2] ?? from);
    if (from < 1 || to > count || from > to) {
      throw new EditError(
        `page ${part} does not exist; this file has ${count} page${count === 1 ? '' : 's'}`,
      );
    }
    for (let page = from; page <= to; page++) {
      if (!out.includes(page)) {
        out.push(page);
      }
    }
  }
  return out;
}

export async function pdfFields(bytes: Uint8Array): Promise<PdfField[]> {
  const {PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList} =
    lib();
  const doc = await open(bytes);
  const out: PdfField[] = [];
  for (const field of doc.getForm().getFields()) {
    const name = field.getName();
    if (field instanceof PDFTextField) {
      out.push({name, type: 'text', value: field.getText() || undefined});
    } else if (field instanceof PDFCheckBox) {
      out.push({
        name,
        type: 'checkbox',
        value: field.isChecked() ? 'yes' : undefined,
      });
    } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
      out.push({
        name,
        type: 'choice',
        options: field.getOptions(),
        value: field.getSelected().join(', ') || undefined,
      });
    } else if (field instanceof PDFRadioGroup) {
      out.push({
        name,
        type: 'choice',
        options: field.getOptions(),
        value: field.getSelected() || undefined,
      });
    }
  }
  return out;
}

const plain = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');

const YES = /^(?:true|yes|y|x|on|1|checked|ja|sí|si|oui|sim)$/i;

async function fill(
  bytes: Uint8Array,
  values: Record<string, unknown>,
): Promise<{bytes: Uint8Array; changes: string[]}> {
  const {PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList} =
    lib();
  const doc = await open(bytes);
  const form = doc.getForm();
  const fields = form.getFields();
  if (!fields.length) {
    throw new EditError(
      'this PDF has no form fields to fill in. Offer to make a new file with the answers instead',
    );
  }
  const names = fields.map(field => field.getName());
  const changes: string[] = [];
  // "Porto" for a country list: that box stays empty, the rest is filled
  // in, and the box is named as still empty.
  let notAChoice: EditError | null = null;
  for (const [key, raw] of Object.entries(values)) {
    const at = [
      names.indexOf(key),
      names.findIndex(name => plain(name) === plain(key)),
      names.findIndex(name => plain(name.split('.').pop()!) === plain(key)),
    ].find(index => index >= 0);
    if (at === undefined) {
      throw new EditError(
        `there is no field "${key}". Fields: ${names.join(', ')}`,
      );
    }
    const field = fields[at];
    const value = raw === null || raw === undefined ? '' : String(raw);
    const choose = (options: string[]): string => {
      const hit = options.find(option => plain(option) === plain(value));
      if (!hit) {
        throw new EditError(
          `"${value}" is not a choice for ${names[at]}. Choices: ${options.join(', ')}`,
        );
      }
      return hit;
    };
    if (field instanceof PDFTextField) {
      const max = field.getMaxLength();
      if (max !== undefined && value.length > max) {
        throw new EditError(
          `${names[at]} takes at most ${max} characters, "${value}" is longer`,
        );
      }
      field.setText(value);
    } else if (field instanceof PDFCheckBox) {
      if (raw === true || YES.test(value.trim())) {
        field.check();
      } else {
        field.uncheck();
      }
    } else if (
      field instanceof PDFDropdown ||
      field instanceof PDFRadioGroup ||
      field instanceof PDFOptionList
    ) {
      if (!value.trim()) {
        continue;
      }
      try {
        field.select(choose(field.getOptions()));
      } catch (error) {
        notAChoice ??= error as EditError;
        continue;
      }
    } else {
      throw new EditError(`${names[at]} cannot be filled in here`);
    }
    changes.push(`${names[at]}: ${value}`);
  }
  if (!changes.length && notAChoice) {
    throw notAChoice;
  }
  if (!changes.length) {
    throw new EditError(
      `"fields" is empty. Give values like {"${names[0]}": "..."}. Fields: ${names.join(', ')}`,
    );
  }
  let saved: Uint8Array;
  try {
    saved = await doc.save();
  } catch {
    // A letter the form's own font lacks (Arabic, Chinese…): the value is
    // kept and the reader app draws it.
    form.acroForm.dict.set(
      lib().PDFName.of('NeedAppearances'),
      lib().PDFBool.True,
    );
    saved = await doc.save({updateFieldAppearances: false});
  }
  return {bytes: saved, changes};
}

export async function pdfAction(
  action: PdfActionName,
  files: Uint8Array[],
  options: {
    pages?: unknown;
    degrees?: unknown;
    fields?: Record<string, unknown>;
  } = {},
): Promise<{bytes: Uint8Array; changes: string[]}> {
  const {PDFDocument, degrees} = lib();
  if (action === 'fill_form') {
    return fill(files[0], options.fields ?? {});
  }
  if (action === 'merge') {
    if (files.length < 2) {
      throw new EditError('merging needs two or more PDF files');
    }
    const out = await PDFDocument.create();
    const counts: number[] = [];
    for (const bytes of files) {
      const doc = await open(bytes);
      const pages = await out.copyPages(doc, doc.getPageIndices());
      pages.forEach(page => out.addPage(page));
      counts.push(pages.length);
    }
    return {
      bytes: await out.save(),
      changes: [
        `joined ${files.length} files (${counts.join(' + ')} pages) into one of ${out.getPageCount()} pages`,
      ],
    };
  }
  const doc = await open(files[0]);
  const count = doc.getPageCount();
  const named =
    options.pages !== undefined && String(options.pages).trim() !== '';
  if (!named && action !== 'rotate') {
    throw new EditError(
      `say which pages, like "1-3,5"; this file has ${count}`,
    );
  }
  const pages = pageList(options.pages, count);
  const listed = `page${pages.length === 1 ? '' : 's'} ${pages.join(', ')}`;
  if (action === 'rotate') {
    const turn = Number(options.degrees ?? 90);
    if (!Number.isFinite(turn) || turn % 90 !== 0) {
      throw new EditError('"degrees" must be 90, 180 or 270');
    }
    for (const number of pages) {
      const page = doc.getPage(number - 1);
      const now = page.getRotation().angle;
      page.setRotation(degrees((((now + turn) % 360) + 360) % 360));
    }
    return {
      bytes: await doc.save(),
      changes: [`turned ${listed} by ${turn}°`],
    };
  }
  const keep =
    action === 'keep_pages'
      ? pages
      : Array.from({length: count}, (_, i) => i + 1).filter(
          page => !pages.includes(page),
        );
  if (!keep.length) {
    throw new EditError('that would leave no pages');
  }
  const out = await PDFDocument.create();
  (
    await out.copyPages(
      doc,
      keep.map(page => page - 1),
    )
  ).forEach(page => out.addPage(page));
  return {
    bytes: await out.save(),
    changes: [
      action === 'keep_pages'
        ? `kept ${listed} of ${count}`
        : `removed ${listed}; ${keep.length} left`,
    ],
  };
}
