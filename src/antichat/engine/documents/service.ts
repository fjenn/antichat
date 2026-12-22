/**
 * Files the assistant makes and changes. A change never touches the file it
 * starts from: the result is a new version beside it.
 */
import {asksForPage, asksForText, ordersFile} from './intent';
import type {FilesEngine} from '../files/engine';
import {newestVersions, type FileRow} from '../files/FilesStore';
import {
  cleanHeaders,
  parseDelimited,
  sniffDelimiter,
} from '../files/extract/csv';
import {decodeText, htmlToText} from '../files/extract/text';
import type {FileIo} from '../files/native';
import {createFile, type CreateFormat} from './create';
import type {Receipt} from './create/totals';
import type {PaperSize} from './create/docx';
import {EditError, editOffice, formatOf, outlineOffice} from './edit';
import {editPage, isPage, pageLines} from './edit/page';
import {csvToXlsx, isCsv, xlsxToCsv} from './edit/csv';
import {officeMarkdown, plainMarkdown} from './markdown';
import {safePage} from './view';
import {pdfAction, pdfFields, type PdfActionName, type PdfField} from './pdf';

export interface MadeResult {
  file: FileRow;
  changes: string[];
}

const PAGE: Record<PaperSize, {width: number; height: number; margin: number}> =
  {
    A4: {width: 595, height: 842, margin: 57},
    Letter: {width: 612, height: 792, margin: 57},
  };

/** Countries that print on Letter paper. */
export const paperFor = (locale?: string): PaperSize =>
  /[-_](?:US|CA|MX|PH|CL|CO|VE|GT|CR|PA|DO|PR|SV|HN|NI)\b/i.test(locale ?? '')
    ? 'Letter'
    : 'A4';

const FORMATS: Record<string, CreateFormat> = {
  docx: 'docx',
  doc: 'docx',
  word: 'docx',
  pdf: 'pdf',
  pptx: 'pptx',
  ppt: 'pptx',
  powerpoint: 'pptx',
  slides: 'pptx',
  xlsx: 'xlsx',
  xls: 'xlsx',
  excel: 'xlsx',
  csv: 'csv',
  html: 'html',
  htm: 'html',
  md: 'md',
  markdown: 'md',
  txt: 'txt',
  text: 'txt',
};

const MIME: Record<CreateFormat, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
  csv: 'text/csv',
  html: 'text/html',
  md: 'text/markdown',
  txt: 'text/plain',
};

export const stemOf = (name: string): string =>
  name.replace(/\.[A-Za-z0-9]{1,8}$/, '');

/** The format a message names, if it names one. */
const FORMAT_TESTS: Array<[CreateFormat, RegExp]> = [
  ['pdf', /\bpdfs?\b/i],
  ['csv', /\bcsv\b/i],
  [
    'xlsx',
    /\b(?:xlsx?|excel|spread\s?sheet|workbook|hoja de cálculo|feuille de calcul|planilha)\b/i,
  ],
  [
    'pptx',
    /\b(?:pptx?|power\s?point|slides?|slide\s?(?:show|deck)|deck|presentation|presentaci[oó]n|präsentation|présentation|apresentação|presentazione|presentatie)\b/i,
  ],
  [
    'docx',
    /\b(?:docx?|word[- ](?:handouts?|letter|report|copy|version|format|sheet|table|cv|doc|document|dokument|documento|file|datei|bestand)|(?:as|in|to|into|als|en|em) (?:ms |microsoft )?word|(?:documento|document|fichier|archivo|arquivo) (?:de )?word)\b/i,
  ],
];

/** The format a message names, if it names one. */
export const formatNamed = (text: string): CreateFormat | undefined =>
  namedFormats(text)[0];

/** Plain text only when no other format is named: "this text file as a PDF". */
function namedFormats(text: string): CreateFormat[] {
  if (asksForPage(text)) {
    return ['html'];
  }
  const named = FORMAT_TESTS.filter(([, test]) => test.test(text)).map(
    ([format]) => format,
  );
  return named.length || !asksForText(text)
    ? named
    : [/markdown|\.md\b/i.test(text) ? 'md' : 'txt'];
}

/**
 * The user's word on the format wins over the model's ("a Word file" that
 * came as .md), unless the message names several.
 */
export function formatWanted(
  asked: string,
  name: string,
): {format: CreateFormat; force: boolean} {
  const named = namedFormats(asked);
  const ending = /\.([A-Za-z]{2,10})$/.exec(name)?.[1]?.toLowerCase();
  const own = ending ? FORMATS[ending] : undefined;
  if (named.length === 1) {
    return {format: named[0], force: true};
  }
  // "A document where you put in the news": a Word file, not a .txt the
  // model picked. A text file is only made when one is asked for.
  if (
    !named.length &&
    // Slides or a sheet for "a document" too: the small model takes the
    // kind of the file before it.
    (own === 'txt' ||
      own === 'md' ||
      own === 'pptx' ||
      own === 'xlsx' ||
      own === 'csv') &&
    /(?<![\p{L}])(?:documents?|docs?|dokument|documento|fichier)(?![\p{L}])/iu.test(
      asked,
    )
  ) {
    return {format: 'docx', force: true};
  }
  return {format: own ?? named[0] ?? 'docx', force: false};
}

/** An order for a file in a format that none of these files has. */
export function otherFormat(
  asked: string,
  files: Array<{name: string}>,
): boolean {
  const {format, force} = formatWanted(asked, '');
  return (
    force &&
    (ordersFile(asked) || asksForText(asked)) &&
    !files.some(file => file.name.toLowerCase().endsWith(`.${format}`))
  );
}

/** A name from the first heading or line of a text. */
const TALK =
  /^(?:i|i['’](?:m|ve|ll|d)|here|sure|okay|ok|below|unfortunately|however|note)(?![\p{L}])/iu;
const lines = (text: string) =>
  text
    .split('\n')
    .map(part => part.trim().replace(/^(?:[-*+]|\d+[.)])\s+/, ''))
    .filter(part => part && !TALK.test(part.replace(/^[*_#>\s]+/, '')));

export function nameFor(text: string): string {
  const line =
    // A web page is named by its title, not by "<!DOCTYPE html>".
    /<title[^>]*>([^<]{2,80})<\/title>/i.exec(text)?.[1] ??
    /<h1[^>]*>([^<]{2,80})<\/h1>/i.exec(text)?.[1] ??
    // A bold line at the top is a title too, not the heading further down.
    /^\s*\*\*([^*\n]{3,80})\*\*\s*(?:\n|$)/.exec(text)?.[1] ??
    /^#{1,3}\s+(.+)$/m.exec(text)?.[1] ??
    // "I found several sources for…": talk is no name; a short line is a
    // better one than the start of a long one.
    lines(text).find(
      part => part.replace(/[*_`#>-]/g, '').trim().length <= 60,
    ) ??
    lines(text)[0] ??
    '';
  const plain = line
    .replace(/[*_`#|>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > 60
    ? plain.slice(0, 60).replace(/\s+\S*$/, '')
    : plain || 'Document';
}

/** A safe file name and its format, from whatever the model wrote. */
export function fileNameOf(
  said: string,
  fallback?: CreateFormat,
): {name: string; title: string; format: CreateFormat} {
  const last = said.trim().split(/[\\/]/).pop() ?? '';
  const ending = /\.([A-Za-z]{2,10})$/.exec(last)?.[1]?.toLowerCase();
  const format = (ending && FORMATS[ending]) || fallback;
  if (!format) {
    throw new EditError(
      `"name" needs one of these endings: .docx (Word), .pdf, .pptx (slides), .xlsx (Excel), .csv, .html (web page), .md, .txt. For example "${(ending ? stemOf(last) : last) || 'Letter'}.docx"`,
    );
  }
  const stem =
    (ending && FORMATS[ending] ? stemOf(last) : last)
      .replace(/[\u0000-\u001f<>:"|?*]+/g, ' ')
      // camping_packing_list: how models name files, not people.
      .replace(/(?<=[\p{L}\p{N}])_+(?=[\p{L}\p{N}])/gu, ' ')
      .replace(/\s+/g, ' ')
      // "launch notes pptx", "receipt excel": the kind of file once is enough.
      .replace(
        /(?<=\p{L}.*)[\s.]+(?:docx?|pptx?|xlsx?|pdf|csv|html?|md|txt|excel|powerpoint)$/iu,
        '',
      )
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 80) || 'Document';
  return {
    name: `${stem}.${format}`,
    title: stem.replace(/[_-]+/g, ' ').trim() || stem,
    format,
  };
}

const plain = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export interface DocumentServiceOptions {
  engine: Pick<FilesEngine, 'add' | 'store'>;
  io: FileIo;
  locale?: () => string | undefined;
}

/** Printers leave backgrounds out: white words on blue would be gone. */
const IN_COLOUR =
  '<style>*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}</style>';

export class DocumentService {
  private readonly outlines = new Map<string, string[]>();

  constructor(private readonly options: DocumentServiceOptions) {}

  private get store() {
    return this.options.engine.store;
  }

  /** Files of the chat as they are now: the newest version of each. */
  async files(sessionId: string | null): Promise<FileRow[]> {
    return newestVersions(await this.store.list(sessionId)).filter(
      file => file.status === 'ready',
    );
  }

  /** No file was named: the only one that has the words to be changed. */
  private async fileWith(
    sessionId: string | null,
    edits: unknown,
  ): Promise<string | undefined> {
    const words = (Array.isArray(edits) ? edits : [])
      .map(edit => (edit as {find?: unknown})?.find)
      .filter(
        (find): find is string => typeof find === 'string' && !!find.trim(),
      )
      .map(plain);
    const files = (await this.files(sessionId)).filter(
      file => !!formatOf(file.name),
    );
    if (!words.length || files.length < 2) {
      return undefined;
    }
    const having: string[] = [];
    for (const file of files) {
      const text = plain(await this.markdownOf(file).catch(() => ''));
      if (words.every(word => text.includes(word))) {
        having.push(file.name);
      }
    }
    return having.length === 1 ? having[0] : undefined;
  }

  /** The file a name means; without a name, the only one that fits. */
  async find(
    sessionId: string | null,
    said: unknown,
    fits: (file: FileRow) => boolean,
    kind: string,
  ): Promise<FileRow> {
    const files = await this.files(sessionId);
    const possible = files.filter(fits);
    const name = typeof said === 'string' ? said.trim() : '';
    if (name) {
      const wanted = plain(name);
      const hit =
        files.find(file => file.name === name) ??
        files.find(file => plain(file.name) === wanted) ??
        possible.find(file => plain(stemOf(file.name)) === wanted) ??
        possible.find(
          file =>
            plain(stemOf(file.name)) === plain(stemOf(name)) ||
            (wanted.length > 3 && plain(file.name).includes(wanted)),
        );
      if (hit && fits(hit)) {
        return hit;
      }
      if (hit) {
        throw new EditError(`"${hit.name}" is not ${kind}`);
      }
    }
    if (possible.length === 1) {
      return possible[0];
    }
    if (!possible.length) {
      throw new EditError(`this chat has no file that is ${kind}`);
    }
    throw new EditError(
      `${name ? `there is no file "${name}"` : 'say which file'}. Files: ${possible
        .map(file => file.name)
        .join(', ')}`,
    );
  }

  /** The file as numbered lines, or null when it has none. */
  async outline(file: FileRow): Promise<string[] | null> {
    if (isPage(file.name)) {
      return pageLines(await this.sourceOf(file));
    }
    const format = formatOf(file.name);
    if (!format) {
      return null;
    }
    let lines = this.outlines.get(file.id);
    if (!lines) {
      const bytes = await this.options.io.readBytes(file.uri);
      if (isCsv(file.name)) {
        try {
          lines = outlineOffice(csvToXlsx(bytes), format);
        } catch {
          return null;
        }
      } else {
        lines = outlineOffice(bytes, format);
      }
      if (this.outlines.size > 20) {
        this.outlines.clear();
      }
      this.outlines.set(file.id, lines);
    }
    return lines;
  }

  /** Form fields of a PDF (read once, then kept with the file). */
  async fields(file: FileRow): Promise<PdfField[]> {
    if (file.kind !== 'pdf') {
      return [];
    }
    if (!file.data.fields) {
      let fields: PdfField[] = [];
      try {
        fields = await pdfFields(await this.options.io.readBytes(file.uri));
      } catch {
        // Protected or odd: it can still be read, not filled in.
      }
      file.data.fields = fields;
      await this.store.patchData(file.id, {fields});
    }
    return file.data.fields;
  }

  /** A text file exactly as it was written. */
  async sourceOf(file: FileRow): Promise<string> {
    return decodeText(await this.options.io.readBytes(file.uri));
  }

  /** The text of a file, ready to become another kind of file. */
  async markdownOf(file: FileRow): Promise<string> {
    const {io} = this.options;
    const office = isCsv(file.name) ? undefined : formatOf(file.name);
    if (office) {
      return officeMarkdown(await io.readBytes(file.uri), office);
    }
    if (file.kind === 'csv') {
      const text = decodeText(await io.readBytes(file.uri));
      const rows = parseDelimited(text, {
        delimiter: sniffDelimiter(text),
      });
      const width = Math.max(0, ...rows.map(row => row.length));
      const line = (cells: string[]) =>
        `| ${Array.from({length: width}, (_, i) =>
          (cells[i] ?? '').replace(/\s+/g, ' ').replace(/\|/g, '\\|'),
        ).join(' | ')} |`;
      return [
        line(cleanHeaders(rows[0] ?? [], width)),
        `|${' --- |'.repeat(width)}`,
        ...rows.slice(1).map(line),
      ].join('\n');
    }
    if (file.kind === 'pdf' && !file.data.ocrPages) {
      const pages: string[] = [];
      for (let start = 0; ; start += 25) {
        const batch = await io.pdfPages(file.uri, start, 25);
        pages.push(...batch.pages);
        if (!batch.pages.length || pages.length >= batch.pageCount) {
          break;
        }
      }
      return plainMarkdown(pages);
    }
    if (isPage(file.name)) {
      return htmlToText(await this.sourceOf(file));
    }
    if (file.kind === 'pdf' || file.kind === 'image') {
      const pages =
        file.data.pages?.map(page => page.text) ??
        (await this.store.chunks(file.id)).map(chunk => chunk.text);
      return plainMarkdown(pages);
    }
    return decodeText(await io.readBytes(file.uri));
  }

  private async print(html: string, paper: PaperSize): Promise<Uint8Array> {
    const {io} = this.options;
    if (!io.printPdf) {
      throw new Error('This build cannot write PDF files');
    }
    return io.printPdf(html, PAGE[paper]);
  }

  private async save(
    sessionId: string | null,
    name: string,
    bytes: Uint8Array,
    changes: string[],
    before?: FileRow,
  ): Promise<MadeResult> {
    const {engine, io} = this.options;
    if (!io.writeBytes) {
      throw new Error('This build cannot write files');
    }
    const uri = await io.writeBytes(name, bytes);
    const versions = before ? await this.store.versions(before.rootId) : [];
    const {file} = await engine.add({
      uri,
      name,
      mimeType: MIME[FORMATS[name.split('.').pop()!] ?? 'txt'],
      sizeBytes: bytes.length,
      sessionId,
      made: {
        rootId: before?.rootId,
        version: Math.max(0, ...versions.map(file => file.version)) + 1,
        changes,
      },
    });
    return {file, changes};
  }

  async create(
    sessionId: string | null,
    request: {
      name: string;
      content: string;
      format?: CreateFormat;
      /** The user named the format: it replaces the ending of `name`. */
      force?: boolean;
      /** The user asked for a row with totals. */
      total?: boolean;
      /** The receipt or invoice a table is taken from. */
      receipt?: Receipt;
      /** A new log or tracker to fill in, from no file of the user's. */
      tracker?: boolean;
      /** An improvement of the one file there is, under its name. */
      again?: boolean;
    },
  ): Promise<MadeResult> {
    let {name, title, format} = fileNameOf(
      request.force
        ? `${stemOf(request.name)}.${request.format}`
        : request.name,
      request.format,
    );
    const files = await this.files(sessionId);
    if (request.again) {
      const same = files.filter(
        file => file.made && fileNameOf(file.name, 'txt').format === format,
      );
      if (same.length === 1) {
        ({name, title, format} = fileNameOf(same[0].name));
      }
    }
    const bytes = await createFile(request.content, {
      format,
      title,
      paper: paperFor(this.options.locale?.()),
      total: request.total,
      receipt: request.receipt,
      tracker: request.tracker,
      printPdf: (html, paper) => this.print(html, paper),
    });
    // The same name again is the same file, improved.
    const before = files.find(
      file => file.name.toLowerCase() === name.toLowerCase(),
    );
    return this.save(sessionId, name, bytes, [], before);
  }

  async edit(
    sessionId: string | null,
    request: {file?: unknown; edits: unknown},
  ): Promise<MadeResult> {
    const file = await this.find(
      sessionId,
      request.file || (await this.fileWith(sessionId, request.edits)),
      candidate => !!formatOf(candidate.name),
      'a Word, Excel or PowerPoint file',
    );
    const original = await this.options.io.readBytes(file.uri);
    const csv = isCsv(file.name);
    const opened = csv ? csvToXlsx(original) : original;
    const edited = editOffice(opened, formatOf(file.name)!, request.edits);
    const {changes} = edited;
    const bytes = csv
      ? xlsxToCsv(edited.bytes, opened, original)
      : edited.bytes;
    return this.save(sessionId, file.name, bytes, changes, file);
  }

  /** Changes the source of an HTML page. */
  async editPage(
    sessionId: string | null,
    request: {file: FileRow; edits: unknown},
    check: (before: string, after: string, missing: string[]) => void,
  ): Promise<MadeResult> {
    const before = await this.sourceOf(request.file);
    const {source, changes, missing} = editPage(before, request.edits);
    check(before, source, missing);
    return this.save(
      sessionId,
      request.file.name,
      new TextEncoder().encode(source),
      changes,
      request.file,
    );
  }

  /** An HTML page printed as it looks. */
  async printPage(
    sessionId: string | null,
    file: FileRow,
    name: string,
  ): Promise<MadeResult> {
    const paper = paperFor(this.options.locale?.());
    return this.save(
      sessionId,
      name,
      await this.print(
        safePage(`${await this.sourceOf(file)}${IN_COLOUR}`),
        paper,
      ),
      [],
    );
  }

  async pdf(
    sessionId: string | null,
    request: {
      action: PdfActionName;
      file?: unknown;
      files?: unknown[];
      pages?: unknown;
      degrees?: unknown;
      fields?: Record<string, unknown>;
      name?: string;
    },
  ): Promise<MadeResult> {
    const isPdf = (file: FileRow) => file.kind === 'pdf';
    const {io} = this.options;
    if (request.action === 'merge') {
      const named = request.files ?? [];
      const files =
        named.length > 1
          ? await Promise.all(
              named.map(name => this.find(sessionId, name, isPdf, 'a PDF')),
            )
          : (await this.files(sessionId)).filter(isPdf);
      const all: Uint8Array[] = [];
      for (const file of files) {
        all.push(await io.readBytes(file.uri));
      }
      const {bytes, changes} = await pdfAction('merge', all);
      const {name} = fileNameOf(request.name || 'Merged.pdf', 'pdf');
      return this.save(sessionId, name, bytes, changes);
    }
    const file = await this.find(
      sessionId,
      request.file ?? request.files?.[0],
      isPdf,
      'a PDF',
    );
    const {bytes, changes} = await pdfAction(
      request.action,
      [await io.readBytes(file.uri)],
      request,
    );
    return this.save(sessionId, file.name, bytes, changes, file);
  }

  /** Makes an older version the newest again (as a new version). */
  async restore(fileId: string): Promise<MadeResult> {
    const file = await this.store.get(fileId);
    if (!file) {
      throw new Error('The file is gone');
    }
    const result = await this.save(
      file.sessionId,
      file.name,
      await this.options.io.readBytes(file.uri),
      [`back to version ${file.version}`],
      file,
    );
    return result;
  }
}
