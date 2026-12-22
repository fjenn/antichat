/**
 * One text in, one file out. The model writes ordinary Markdown (or a
 * table); the file name's ending decides what becomes of it.
 */
import {OfficePackage} from '../edit/package';
import {XlsxEditor} from '../edit/xlsx';
import {levelled, tidy, titleOf} from './ast';
import {writeDocx, type PaperSize} from './docx';
import {closed, looksLikePage, pageIn} from '../edit/page';
import {pageHtml, webPage} from './html';
import {writePptx} from './pptx';
import {asTracker} from './tracker';
import {parseMarkdown, type Receipt} from './totals';
import {
  sheetsOf,
  SplitError,
  writeCsv,
  writeXlsx,
  type SheetData,
} from './xlsx';

export type CreateFormat =
  | 'docx'
  | 'pdf'
  | 'pptx'
  | 'xlsx'
  | 'csv'
  | 'html'
  | 'md'
  | 'txt';

/** The content does not fit the format; worded for the model. */
export class CreateError extends Error {}

/** "[... CV content here ...]": the model pointed at a text it never wrote. */
const STAND_IN =
  /\[\s*(?:\.{3}|…)[^\]\n]{3,80}\]|[[<](?:the )?(?:rest|remainder|remaining|full|complete|whole|original|same|previous|shortened|content|text)\b[^\]>\n]{0,60}\b(?:here|above|continues|unchanged|follows|as before|goes)[^\]>\n]{0,20}[\]>]/i;

export interface CreateOptions {
  format: CreateFormat;
  title: string;
  paper: PaperSize;
  /** The user asked for a row with totals. */
  total?: boolean;
  /** The receipt or invoice a table is taken from. */
  receipt?: Receipt;
  /** A new log or tracker to fill in, made from nothing: see tracker.ts. */
  tracker?: boolean;
  /** The phone's own HTML → PDF printing. */
  printPdf: (html: string, paper: PaperSize) => Promise<Uint8Array>;
}

/** Markdown as it reads in a plain text file: no #, ** or table rules. */
export function withoutMarks(text: string): string {
  return text
    .split('\n')
    .filter(line => !/^\s*\|(?:\s*:?-{2,}:?\s*\|)+\s*$/.test(line))
    .map(line => {
      const row = /^\s*\|(.*)\|\s*$/.exec(line);
      return (
        row
          ? row[1]
              .split(/(?<!\\)\|/)
              .map(cell => cell.trim())
              .join('\t')
          : line
      )
        .replace(/^\s{0,3}#{1,6}\s+/, '')
        .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, '$2')
        .replace(
          /(?<![*\p{L}\p{N}])\*(?=[^\s*])([^*\n]+?)(?<=\S)\*(?![*\p{L}\p{N}])/gu,
          '$1',
        )
        .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1 ($2)')
        .replace(/\\([|*_#])/g, '$1');
    })
    .join('\n');
}

export async function createFile(
  content: string,
  options: CreateOptions,
): Promise<Uint8Array> {
  const {format, paper} = options;
  if (!content.trim()) {
    throw new CreateError(
      '"content" is empty. Write the whole text of the file in it.',
    );
  }
  const standIn = STAND_IN.exec(content)?.[0].trim();
  if (standIn) {
    throw new CreateError(
      `"content" says ${standIn} where the text should be. Write the real, whole text there.`,
    );
  }
  if (format === 'xlsx' || format === 'csv') {
    let sheets: SheetData[];
    try {
      sheets = sheetsOf(content, options.total, options.receipt);
    } catch (error) {
      throw error instanceof SplitError
        ? new CreateError(error.message)
        : error;
    }
    if (!sheets.length) {
      throw new CreateError(
        'A spreadsheet needs rows and columns. Write "content" as a Markdown table: | Item | Price | with one row per line.',
      );
    }
    if (format === 'csv') {
      return writeCsv(sheets[0]);
    }
    const bytes = writeXlsx(options.tracker ? sheets.map(asTracker) : sheets, {
      title: options.title,
    });
    const pkg = OfficePackage.open(bytes);
    new XlsxEditor(pkg).finish();
    return pkg.save();
  }
  if (format === 'md' || format === 'txt') {
    const text = tidy(content);
    return new TextEncoder().encode(
      `${format === 'md' ? text : withoutMarks(text)}\n`,
    );
  }
  if (format === 'html' && looksLikePage(content)) {
    return new TextEncoder().encode(`${closed(pageIn(content))}\n`);
  }
  if (format === 'pptx') {
    return writePptx(content, {title: options.title});
  }
  const blocks = levelled(parseMarkdown(content));
  if (!blocks.length) {
    throw new CreateError(
      '"content" has no text. Write the whole text of the file in it.',
    );
  }
  const title = titleOf(blocks) ?? options.title;
  if (format === 'html') {
    return new TextEncoder().encode(webPage(blocks, title));
  }
  return format === 'docx'
    ? writeDocx(blocks, {title, paper})
    : options.printPdf(pageHtml(blocks, title), paper);
}
