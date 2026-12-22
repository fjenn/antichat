/** Edits in a Word file. Paragraph numbers are those of the outline. */
import {
  EditError,
  NS,
  OfficePackage,
  all,
  ancestor,
  clip,
  findLoosely,
  insertAfter,
  isEl,
  kid,
  kids,
  remove,
  replaceAcross,
  type XEl,
} from './package';

const DOC = 'word/document.xml';

interface Style {
  id: string;
  name: string;
}

const w = (node: XEl, name: string): string | null =>
  node.getAttributeNS(NS.w, name) || node.getAttribute(`w:${name}`) || null;

function make(near: XEl, name: string, value?: string): XEl {
  const el = near.ownerDocument.createElementNS(NS.w, `w:${name}`);
  if (value !== undefined) {
    el.setAttributeNS(NS.w, 'w:val', value);
  }
  return el;
}

/** The text of a paragraph, piece by piece (text boxes and deletions out). */
function pieces(p: XEl): Array<{text: string; set?: (value: string) => void}> {
  const out: Array<{text: string; set?: (value: string) => void}> = [];
  const walk = (node: any) => {
    for (let n = node.firstChild; n; n = n.nextSibling) {
      if (!isEl(n)) {
        continue;
      }
      const el = n;
      switch (el.localName) {
        case 't':
          out.push({
            text: el.textContent ?? '',
            set: value => {
              el.textContent = value;
              el.setAttribute('xml:space', 'preserve');
            },
          });
          break;
        case 'tab':
          if (el.parentNode.localName === 'r') {
            out.push({text: '\t'});
          }
          break;
        case 'br':
        case 'cr':
          out.push({text: '\n'});
          break;
        case 'noBreakHyphen':
          out.push({text: '-'});
          break;
        case 'p':
        case 'del':
        case 'pPr':
        case 'rPr':
        case 'txbxContent':
        case 'Fallback':
        case 'instrText':
          break;
        default:
          walk(el);
      }
    }
  };
  walk(p);
  return out;
}

export const paragraphText = (p: XEl): string =>
  pieces(p)
    .map(piece => piece.text)
    .join('');

/**
 * For every new line the old paragraph it comes from, if any: in order, by
 * the words they share.
 */
export function pairUp(
  old: string[],
  lines: string[],
): Array<number | undefined> {
  const words = (text: string) =>
    text
      .toLowerCase()
      // Chinese, Japanese and Thai have no spaces: each sign is a word.
      .match(
        /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]|[\p{L}\p{M}\p{N}]+/gu,
      ) ?? [];
  const a = old.map(words);
  const b = lines.map(words);
  const alike = (x: string[], y: string[]) => {
    if (!x.length || !y.length) {
      return 0;
    }
    const left = new Map<string, number>();
    x.forEach(word => left.set(word, (left.get(word) ?? 0) + 1));
    let same = 0;
    y.forEach(word => {
      const n = left.get(word) ?? 0;
      if (n) {
        same++;
        left.set(word, n - 1);
      }
    });
    const score = (2 * same) / (x.length + y.length);
    return score >= 0.5 ? score : 0;
  };
  const score = a.map(x => b.map(y => alike(x, y)));
  const best = Array.from({length: a.length + 1}, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      best[i][j] = Math.max(
        best[i + 1][j],
        best[i][j + 1],
        score[i][j] ? score[i][j] + best[i + 1][j + 1] : 0,
      );
    }
  }
  const out = new Array<number | undefined>(b.length).fill(undefined);
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (score[i][j] && best[i][j] === score[i][j] + best[i + 1][j + 1]) {
      out[j++] = i++;
    } else if (best[i][j] === best[i + 1][j]) {
      i++;
    } else {
      j++;
    }
  }
  return out;
}

export const letters = (text: string): number =>
  text.match(/[\p{L}\p{N}]/gu)?.length ?? 0;

/** "Make my summary shorter" answered with the new summary alone. */
export const LOSES =
  'rewrite replaces the whole document and this text is only a small part of it, so the rest would be lost. Change the one paragraph instead: {"action":"set_paragraph","paragraph":5,"text":"..."}. A short version of everything is a new file: create_file';

const bareLine = (text: string): string =>
  text
    .replace(/^\s*(?:#{1,6}|[-*•])\s+/, '')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/** " / " is how the outline shows a line break: it becomes one again. */
const withBreaks = (p: XEl, text: string): string =>
  !text.includes('\n') && paragraphText(p).includes('\n')
    ? text.replace(/ \/ /g, '\n')
    : text;

/**
 * How many paragraphs at the end are a signature: short, no full stop, under
 * real text. They belong to the document, not to its last section.
 */
export function closing(paragraphs: string[]): number {
  let count = 0;
  while (
    count < 3 &&
    count < paragraphs.length - 1 &&
    /^[^.!?:;|]{2,60}$/.test(paragraphs[paragraphs.length - 1 - count].trim())
  ) {
    count += 1;
  }
  const above = paragraphs[paragraphs.length - 1 - count] ?? '';
  return count && /[.!?]\s*$/.test(above) && above.length > 40 ? count : 0;
}

/**
 * Where a rewrite begins: the place of its first line in the document, when
 * nothing that stands before it is in the new text. 0: the whole document.
 */
export function startsAt(paragraphs: string[], text: string): number {
  const lines = text.split(/\n+/).map(bareLine).filter(Boolean);
  const at = paragraphs.findIndex(p => bareLine(p) === lines[0]);
  const known = new Set(lines);
  return at > 0 && !paragraphs.slice(0, at).some(p => known.has(bareLine(p)))
    ? at
    : 0;
}

export class DocxEditor {
  private readonly styles: Style[];

  constructor(readonly pkg: OfficePackage) {
    if (!pkg.has(DOC)) {
      throw new EditError('this is not a Word file');
    }
    this.styles = pkg.has('word/styles.xml')
      ? kids(pkg.read('word/styles.xml').documentElement, 'style')
          .filter(style => w(style, 'type') === 'paragraph')
          .map(style => ({
            id: w(style, 'styleId') ?? '',
            name: w(kid(style, 'name') ?? style, 'val') ?? '',
          }))
      : [];
    this.numbered = this.paragraphs();
  }

  /** As the model saw them: one edit does not renumber the next. */
  private readonly numbered: XEl[];

  private get body(): XEl {
    return kid(this.pkg.read(DOC).documentElement, 'body');
  }

  /** Paragraphs of the body, content controls included, tables not. */
  paragraphs(): XEl[] {
    const out: XEl[] = [];
    const walk = (parent: XEl) => {
      for (const el of kids(parent)) {
        if (el.localName === 'p') {
          out.push(el);
        } else if (el.localName === 'sdt') {
          walk(kid(el, 'sdtContent') ?? el);
        } else if (el.localName === 'ins') {
          walk(el);
        }
      }
    };
    walk(this.body);
    return out;
  }

  tables(): XEl[] {
    return all(this.body, 'tbl').filter(table => !ancestor(table, 'tbl'));
  }

  styleName(p: XEl): string {
    const id = w(kid(kid(p, 'pPr') ?? p, 'pStyle') ?? p, 'val');
    if (!id) {
      return 'Normal';
    }
    return this.styles.find(style => style.id === id)?.name ?? id;
  }

  private styleId(name: string): string | undefined {
    const want = name.toLowerCase().replace(/\s+/g, '');
    return this.styles.find(
      style =>
        style.name.toLowerCase().replace(/\s+/g, '') === want ||
        style.id.toLowerCase() === want,
    )?.id;
  }

  isList(p: XEl): boolean {
    return (
      !!kid(kid(p, 'pPr') ?? p, 'numPr') ||
      /^list (bullet|number|paragraph)/i.test(this.styleName(p))
    );
  }

  isHeading(p: XEl): boolean {
    return /^(heading \d|title|subtitle)/i.test(this.styleName(p));
  }

  paragraph(number: unknown): XEl {
    const list = this.numbered;
    const named =
      typeof number === 'string' && !/^\s*\d+\s*$/.test(number)
        ? list.findIndex(
            p =>
              this.isHeading(p) &&
              paragraphText(p).trim().toLowerCase() ===
                number.trim().toLowerCase(),
          )
        : -1;
    const n = named < 0 ? Number(number) : named + 1;
    if (!Number.isInteger(n) || n < 1 || n > list.length) {
      throw new EditError(
        `there is no paragraph ${number}; the last one is ${list.length}. New ones go in with add_paragraph, add_heading or add_bullets`,
      );
    }
    if (!list[n - 1].parentNode) {
      throw new EditError(`paragraph ${number} was already deleted`);
    }
    return list[n - 1];
  }

  private touch(): void {
    this.pkg.write(DOC);
  }

  // ------------------------------------------------------------- operations

  replaceText(o: {
    find: string;
    replace: string;
    all?: boolean;
    passage?: boolean;
    paragraph?: number;
    style?: string;
  }): void {
    let scope: XEl[];
    let parts = [DOC];
    if (o.paragraph !== undefined && o.paragraph !== null) {
      scope = [this.paragraph(o.paragraph)];
    } else if (o.style) {
      const want = o.style.toLowerCase();
      scope = this.paragraphs().filter(
        p => this.styleName(p).toLowerCase() === want,
      );
      if (!scope.length) {
        throw new EditError(`no paragraph has the style "${o.style}"`);
      }
    } else {
      scope = all(this.body, 'p');
      parts = [
        DOC,
        ...this.pkg.names(/^word\/(header|footer)\d*\.xml$/),
        ...this.pkg.names(/^word\/(footnotes|endnotes)\.xml$/),
      ];
    }
    const quoted = letters(o.find);
    if (o.passage && quoted > 400 && letters(o.replace) < quoted * 0.12) {
      throw new EditError(LOSES);
    }
    if (
      /\S\s*\n\s*\S/.test(o.find) &&
      this.replaceLines(o.find, o.replace, o.passage)
    ) {
      return;
    }
    let count = 0;
    for (const part of parts) {
      const list =
        part === DOC ? scope : all(this.pkg.read(part).documentElement, 'p');
      for (const p of list) {
        const nodes = pieces(p);
        const exact = findLoosely(nodes.map(n => n.text).join(''), o.find);
        if (exact === undefined) {
          continue;
        }
        const n = replaceAcross(nodes, exact, o.replace, !!o.all);
        if (n) {
          this.pkg.write(part);
          count += n;
        }
        if (count && !o.all) {
          return;
        }
      }
    }
    const numbered =
      /^\s*\d+\s+(?:\[(?:heading \d[^\]]*|title|subtitle|bullet)\]\s*)?/i;
    if (!count && numbered.test(o.find)) {
      // The number in front is the outline's, not the document's.
      this.replaceText({
        ...o,
        find: o.find.replace(numbered, ''),
        replace: o.replace.replace(numbered, ''),
      });
      return;
    }
    if (!count && / \/ /.test(o.find)) {
      // The outline shows a line break inside a paragraph as " / ".
      this.replaceText({
        ...o,
        find: o.find.replace(/ \/ /g, '\n'),
        replace: o.replace.replace(/ \/ /g, '\n'),
      });
      return;
    }
    if (!count) {
      throw new EditError(`the text "${clip(o.find)}" is not in the document`);
    }
  }

  /**
   * Several paragraphs at once: every line of `find` is a paragraph, in
   * order. Lines that stay in place keep their look.
   */
  private replaceLines(
    find: string,
    replace: string,
    passage = false,
  ): boolean {
    const bare = (text: string) =>
      text
        .replace(
          /^\s*\d+\s+(?:\[(?:heading \d[^\]]*|title|subtitle|bullet)\]\s*)?/i,
          '',
        )
        .replace(/^\s*(?:#{1,6}|[-*•])\s+/, '')
        .replace(/\s+/g, ' ')
        .trim();
    const lines = (text: string) =>
      text.split(/\n+/).filter(line => line.trim());
    const wanted = lines(find).map(bare);
    const list = this.paragraphs().filter(p => paragraphText(p).trim());
    const shown = list.map(p => bare(paragraphText(p)));
    const plain = list.map(p => paragraphText(p).replace(/\s+/g, ' ').trim());
    const start = list.findIndex((_, i) =>
      wanted.every(
        (line, k) => line && (shown[i + k] === line || plain[i + k] === line),
      ),
    );
    if (start < 0) {
      return false;
    }
    const old = list.slice(start, start + wanted.length);
    const next = lines(replace);
    // A quoted passage with its heading, and new words for the text alone.
    while (
      passage &&
      old.length > 1 &&
      this.isHeading(old[0]) &&
      !next.some(line => bare(line) === bare(paragraphText(old[0])))
    ) {
      old.shift();
    }
    this.swap(old, next);
    return true;
  }

  /**
   * Puts `lines` (plain or Markdown) in the place of `old` paragraphs. A line
   * that is an old paragraph, reworded or not, keeps that paragraph's look.
   */
  private swap(old: XEl[], lines: string[]): void {
    this.touch();
    let read = lines.map(line => {
      const heading = /^\s*(#{1,6})\s+(.*)$/.exec(line);
      const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
      const text = (heading?.[2] ?? bullet?.[1] ?? line.trim()).replace(
        /\*\*(.+?)\*\*/g,
        '$1',
      );
      return {level: heading?.[1].length, bullet: !!bullet, text};
    });
    const texts = old.map(paragraphText);
    let pairs = pairUp(
      texts,
      read.map(line => line.text),
    );
    // A translation shares few words, but it has the same lines: each one
    // takes the place, and so the look, of the line it stands for.
    const owner = texts.flatMap((text, k) =>
      text
        .split('\n')
        .filter(part => part.trim())
        .map(() => k),
    );
    const marked = read.some(line => line.level);
    const bullets = read.some(line => line.bullet);
    if (
      owner.length === read.length &&
      read.every(
        (line, i) =>
          (pairs[i] === undefined || pairs[i] === owner[i]) &&
          (marked ? !!line.level === this.isHeading(old[owner[i]]) : true) &&
          (bullets ? line.bullet === this.isList(old[owner[i]]) : true),
      )
    ) {
      read = old.map((_, k) => {
        const mine = read.filter((line, i) => owner[i] === k);
        return {...mine[0], text: mine.map(line => line.text).join('\n')};
      });
      pairs = old.map((_, k) => k);
    }
    const kept = new Set(pairs.filter(i => i !== undefined));
    // Headings written without "#": a new short line among them is one too.
    let title: XEl | undefined;
    const reused = new Set<XEl>();
    const next = old[0];
    let anchor: XEl | undefined;
    let free = 0;
    read.forEach(({level, bullet, text}, i) => {
      const pair = pairs[i];
      let here: XEl | undefined;
      if (pair !== undefined) {
        here = old[pair];
        free = pair + 1;
      } else if (free < old.length && !kept.has(free)) {
        here = old[free++];
      }
      const below = read[i + 1];
      const titled =
        text.split(/\s+/).length <= 8 &&
        !/[.!?:;,。！？]$/.test(text) &&
        (below?.text.length ?? 0) > text.length;
      const fits =
        here &&
        (pair !== undefined
          ? (!level || this.isHeading(here)) && (!bullet || this.isList(here))
          : (level
              ? this.isHeading(here)
              : !this.isHeading(here) ||
                here === old[0] ||
                // "Experience" written as "Work history", without a "#".
                (!bullet && (titled || !!below?.bullet))) &&
            bullet === this.isList(here));
      if (here && fits) {
        if (pair !== undefined) {
          this.reword(here, text);
          if (
            !level &&
            this.isHeading(here) &&
            /\d/.test(this.styleName(here))
          ) {
            title = here;
          }
        } else {
          this.setText(here, text);
          reused.add(here);
        }
        anchor = here;
        return;
      }
      const isTitle = !level && !bullet && title && titled;
      const node = bullet
        ? this.bullet(text)
        : isTitle
          ? this.like(title!, text)
          : this.build(text, level ? `Heading ${level}` : undefined);
      if (here) {
        // Its place is taken by the new kind of paragraph.
        insertAfter(node, here);
        remove(here);
      } else if (anchor) {
        insertAfter(node, anchor);
      } else {
        next.parentNode!.insertBefore(node, next);
      }
      anchor = node;
    });
    old.forEach((p, i) => {
      if (!kept.has(i) && !reused.has(p) && p.parentNode) {
        remove(p);
      }
    });
  }

  /** Changes only the words that differ, so the others keep their look. */
  private reword(p: XEl, given: string): void {
    const text = withBreaks(p, given);
    const nodes = pieces(p);
    const was = nodes.map(node => node.text).join('');
    if (was.trim() === text.trim()) {
      return;
    }
    let start = 0;
    while (start < was.length && was[start] === text[start]) {
      start++;
    }
    let end = 0;
    while (
      end < Math.min(was.length, text.length) - start &&
      was[was.length - 1 - end] === text[text.length - 1 - end]
    ) {
      end++;
    }
    // Whole words, and never an empty piece.
    while (start > 0 && !/\s/.test(was[start - 1])) {
      start--;
    }
    while (end > 0 && !/\s/.test(was[was.length - end])) {
      end--;
    }
    if (start === was.length - end && start > 0) {
      start--;
    }
    const find = was.slice(start, was.length - end);
    const put = text.slice(start, text.length - end);
    if (find.split('\n').length !== put.split('\n').length) {
      // A line break comes or goes: it must not end up inside a name.
      this.setText(p, text);
      return;
    }
    if (!replaceAcross(nodes, find, put, false, start)) {
      this.setText(p, text);
    }
  }

  /** The whole text anew, in this document's own styles. */
  rewrite(o: {text: string; section?: string}): void {
    if (this.tables().length && !o.section) {
      throw new EditError(
        'this document has tables; change its paragraphs one by one with set_paragraph',
      );
    }
    const old = this.paragraphs().filter(
      p => paragraphText(p).trim() && !all(p, 'sectPr').length,
    );
    const lines = o.text.split(/\n+/).filter(line => line.trim());
    if (lines.length === 1 && old.length > 3) {
      throw new EditError(
        'rewrite replaces the whole document, so it needs the whole new text; for one paragraph use set_paragraph',
      );
    }
    if (!old.length) {
      this.addParagraph({text: o.text});
      return;
    }
    const texts = old.map(paragraphText);
    const start = startsAt(texts, o.text);
    if (start) {
      // One section written anew: what stands around it stays.
      if (!this.isHeading(old[start])) {
        // A letter from "Dear …" on: the date and address above it stay.
        if (
          start <= 8 &&
          lines.length > 2 &&
          letters(o.text) > letters(texts.slice(start).join('')) * 0.3
        ) {
          this.swap(old.slice(start), lines);
          return;
        }
        throw new EditError(LOSES);
      }
      const known = new Set(lines.map(bareLine));
      let last = start;
      texts.forEach((text, i) => {
        if (i > start && known.has(bareLine(text))) {
          last = i;
        }
      });
      const next = old.findIndex((p, i) => i > last && this.isHeading(p));
      const end = next < 0 ? old.length : next;
      const signed =
        next < 0 && !this.isList(old[end - 1])
          ? closing(texts.slice(start + 1))
          : 0;
      this.swap(
        old.slice(start, Math.max(start + 1, last + 1, end - signed)),
        lines,
      );
      return;
    }
    if (o.section && bareLine(texts[0] ?? '') !== bareLine(o.section)) {
      throw new EditError(`there is no heading "${clip(o.section)}"`);
    }
    const before = letters(texts.join(''));
    if (before > 400 && letters(o.text) < before * 0.12) {
      throw new EditError(LOSES);
    }
    this.swap(old, lines);
  }

  /** New words for one paragraph; it keeps its style and first run's look. */
  setParagraph(o: {paragraph: number; text: string; below?: boolean}): void {
    let p = this.paragraph(o.paragraph);
    if (o.below && this.isHeading(p)) {
      const all = this.paragraphs();
      const under = all
        .slice(all.indexOf(p) + 1)
        .find(next => paragraphText(next).trim());
      if (!under || this.isHeading(under)) {
        throw new EditError(
          `there is no text under paragraph ${o.paragraph}; add it with add_paragraph and "after": ${o.paragraph}`,
        );
      }
      p = under;
    }
    this.setText(p, o.text);
    this.touch();
  }

  private setText(p: XEl, given: string): void {
    const text = withBreaks(p, given);
    const runs = kids(p, 'r').filter(
      run => kid(run, 't') && !kid(run, 'drawing') && !kid(run, 'fldChar'),
    );
    const longest = runs.reduce<XEl | undefined>(
      (best, run) =>
        !best || run.textContent.length > best.textContent.length ? run : best,
      undefined,
    );
    const rPr = longest && kid(longest, 'rPr')?.cloneNode(true);
    // Pictures, bookmarks and section breaks of the paragraph stay.
    for (const child of kids(p)) {
      const keeps =
        child.localName === 'pPr' ||
        /^(bookmark|comment)/.test(child.localName) ||
        all(child, 'drawing').length > 0 ||
        kid(child, 'drawing');
      if (!keeps) {
        remove(child);
      }
    }
    p.appendChild(this.run(p, text, rPr));
  }

  private run(near: XEl, text: string, rPr?: XEl): XEl {
    const run = make(near, 'r');
    if (rPr) {
      run.appendChild(rPr);
    }
    text.split('\n').forEach((line, index) => {
      if (index) {
        run.appendChild(make(near, 'br'));
      }
      line.split('\t').forEach((piece, i) => {
        if (i) {
          run.appendChild(make(near, 'tab'));
        }
        const t = make(near, 't');
        t.setAttribute('xml:space', 'preserve');
        t.textContent = piece;
        run.appendChild(t);
      });
    });
    return run;
  }

  /** A paragraph that looks like the running text of this document. */
  private plainModel(): XEl | undefined {
    const plain = this.paragraphs().filter(
      p =>
        paragraphText(p).trim() &&
        !this.isHeading(p) &&
        !this.isList(p) &&
        !kid(kid(p, 'pPr') ?? p, 'sectPr'),
    );
    const count = new Map<string, number>();
    plain.forEach(p => {
      const name = this.styleName(p);
      count.set(name, (count.get(name) ?? 0) + paragraphText(p).length);
    });
    const usual = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    return plain.filter(p => this.styleName(p) === usual).pop();
  }

  private like(model: XEl, text: string): XEl {
    const p = model.cloneNode(true);
    all(p, 'sectPr').forEach(remove);
    kids(p)
      .filter(child => /^(bookmark|comment)/.test(child.localName))
      .forEach(remove);
    kids(p)
      .filter(child => all(child, 'drawing').length)
      .forEach(remove);
    ['w14:paraId', 'w14:textId'].forEach(name => p.removeAttribute(name));
    this.setText(p, text);
    return p;
  }

  private build(text: string, style?: string): XEl {
    const body = this.body;
    if (style) {
      const id = this.styleId(style);
      const level = /^heading\s*(\d)/i.exec(style)?.[1];
      const sample = this.paragraphs()
        .filter(
          p =>
            paragraphText(p).trim() &&
            this.styleName(p).toLowerCase() === style.toLowerCase(),
        )
        .pop();
      if (sample) {
        return this.like(sample, text);
      }
      const p = make(body, 'p');
      if (id) {
        const pPr = make(body, 'pPr');
        pPr.appendChild(make(body, 'pStyle', id));
        p.appendChild(pPr);
        p.appendChild(this.run(body, text));
        return p;
      }
      if (level) {
        // No heading styles in this file: bold and a little larger.
        const rPr = make(body, 'rPr');
        rPr.appendChild(make(body, 'b'));
        rPr.appendChild(make(body, 'sz', level === '1' ? '32' : '26'));
        p.appendChild(this.run(body, text, rPr));
        return p;
      }
    }
    const model = this.plainModel();
    if (model) {
      return this.like(model, text);
    }
    const p = make(body, 'p');
    p.appendChild(this.run(body, text));
    return p;
  }

  private bullet(text: string): XEl {
    const list = this.paragraphs().filter(
      p => this.isList(p) && paragraphText(p).trim(),
    );
    const bullets = list.filter(p => /bullet/i.test(this.styleName(p)));
    const model = (bullets.length ? bullets : list).pop();
    if (model) {
      return this.like(model, text);
    }
    return this.styleId('List Bullet')
      ? this.build(text, 'List Bullet')
      : this.build(`•  ${text}`);
  }

  /** What the edit before put in, and after which paragraph. */
  private added?: {after: number; count: number; node: XEl};

  /** Puts new paragraphs after paragraph `after`, else at the end. */
  private place(nodes: XEl[], after?: unknown): void {
    this.touch();
    const at = Number(after);
    const given = after !== undefined && after !== null && after !== '';
    const added = this.added;
    if (
      added?.node.parentNode &&
      (!given || (at >= added.after && at <= added.after + added.count))
    ) {
      // A heading and then its text: the second goes under the first.
      let anchor = added.node;
      for (const node of nodes) {
        insertAfter(node, anchor);
        anchor = node;
      }
      added.node = anchor;
      added.count += nodes.length;
      return;
    }
    if (given && at > 0 && nodes.length) {
      this.added = {
        after: at,
        count: nodes.length,
        node: nodes[nodes.length - 1],
      };
    }
    if (given && at === 0) {
      const top = this.body.firstChild;
      nodes.forEach(node => this.body.insertBefore(node, top));
      return;
    }
    if (after !== undefined && after !== null && after !== '') {
      let anchor = this.paragraph(after);
      for (const node of nodes) {
        insertAfter(node, anchor);
        anchor = node;
      }
      return;
    }
    const body = this.body;
    const section = kids(body, 'sectPr').pop() ?? null;
    nodes.forEach(node => body.insertBefore(node, section));
  }

  addParagraph(o: {text: string; style?: string; after?: number}): void {
    const blocks = o.text.split(/\n{2,}/).filter(block => block.trim());
    this.place(
      blocks.map(block => this.build(block, o.style)),
      o.after,
    );
  }

  addHeading(o: {text: string; level?: number; after?: number}): void {
    let level = Math.min(6, Math.max(1, Number(o.level) || 0));
    if (!o.level) {
      // The level this document uses for its sections.
      const used = this.paragraphs()
        .map(p => /^heading (\d)/i.exec(this.styleName(p))?.[1])
        .filter(Boolean)
        .map(Number);
      // One heading of the top level is the title, not a section.
      const top = Math.min(...used);
      const below = used.filter(one => one !== top);
      level = !used.length
        ? 1
        : used.indexOf(top) === used.lastIndexOf(top) &&
            used[0] === top &&
            below.length
          ? Math.min(...below)
          : top;
    }
    this.place([this.build(o.text, `Heading ${level}`)], o.after);
  }

  addBullets(o: {items: string[]; after?: number}): void {
    this.place(
      o.items.map(item => this.bullet(String(item))),
      o.after,
    );
  }

  deleteParagraph(o: {paragraph: number}): void {
    const p = this.paragraph(o.paragraph);
    if (all(p, 'sectPr').length) {
      this.setText(p, '');
    } else {
      remove(p);
    }
    this.touch();
  }

  setCell(o: {
    table?: number;
    row: number;
    column: number;
    text: string;
  }): void {
    const table = this.tables()[(Number(o.table) || 1) - 1];
    const cell =
      table && kids(kids(table, 'tr')[o.row - 1], 'tc')[o.column - 1];
    if (!cell) {
      throw new EditError(
        `there is no cell at table ${o.table ?? 1}, row ${o.row}, column ${o.column}`,
      );
    }
    const [first, ...rest] = kids(cell, 'p');
    rest.forEach(remove);
    this.setText(first, String(o.text));
    this.touch();
  }

  addTableRow(o: {table?: number; values: unknown[]}): void {
    const table = this.tables()[(Number(o.table) || 1) - 1];
    const last = table && kids(table, 'tr').pop();
    if (!last) {
      throw new EditError(`there is no table ${o.table ?? 1} in the document`);
    }
    const row = last.cloneNode(true);
    ['w14:paraId', 'w14:textId'].forEach(name => row.removeAttribute(name));
    kids(row, 'tc').forEach((cell, index) => {
      const [first, ...rest] = kids(cell, 'p');
      rest.forEach(remove);
      this.setText(first, String(o.values[index] ?? ''));
    });
    insertAfter(row, last);
    this.touch();
  }

  outline(limit = 200): string[] {
    const out: string[] = [];
    this.paragraphs().forEach((p, index) => {
      const text = paragraphText(p);
      if (text.trim()) {
        const tag = this.isHeading(p)
          ? ` [${this.styleName(p)}]`
          : this.isList(p)
            ? ' [bullet]'
            : '';
        out.push(`${index + 1}${tag} ${text.replace(/\n/g, ' / ')}`);
      }
    });
    this.tables().forEach((table, index) => {
      kids(table, 'tr')
        .slice(0, 30)
        .forEach((row, r) => {
          const cells = kids(row, 'tc').map(cell =>
            clip(kids(cell, 'p').map(paragraphText).join(' '), 40),
          );
          out.push(`table ${index + 1} row ${r + 1}: ${cells.join(' | ')}`);
        });
    });
    return out.slice(0, limit);
  }
}
