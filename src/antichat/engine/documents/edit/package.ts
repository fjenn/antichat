/**
 * An Office file as what it is: a zip of XML parts. Only the parts an edit
 * touches are parsed and written again; every other part keeps its bytes,
 * so formatting, images, charts and macros-free extras survive untouched.
 */
import {DOMParser, XMLSerializer} from '@xmldom/xmldom';
import {strFromU8, strToU8, unzipSync, zipSync} from 'fflate';

export type XDoc = any;
export type XEl = any;

/** A failed edit, worded for the model: what went wrong and what exists. */
export class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditError';
  }
}

export const NS = {
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  s: 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
  rels: 'http://schemas.openxmlformats.org/package/2006/relationships',
  types: 'http://schemas.openxmlformats.org/package/2006/content-types',
} as const;

const REL_BASE =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';

/** Unpacked size one file may have (a zip bomb stops here). */
const MAX_UNPACKED = 200 * 1024 * 1024;

export const isEl = (node: any): boolean => node?.nodeType === 1;

export function kids(parent: XEl, localName?: string): XEl[] {
  const out: XEl[] = [];
  for (let n = parent?.firstChild; n; n = n.nextSibling) {
    if (isEl(n) && (!localName || n.localName === localName)) {
      out.push(n);
    }
  }
  return out;
}

export const kid = (parent: XEl, localName: string): XEl | undefined =>
  kids(parent, localName)[0];

/** All descendants with that local name, in document order. */
export function all(root: XEl, localName: string): XEl[] {
  const out: XEl[] = [];
  const walk = (node: any) => {
    for (let n = node?.firstChild; n; n = n.nextSibling) {
      if (isEl(n)) {
        if (n.localName === localName) {
          out.push(n);
        }
        walk(n);
      }
    }
  };
  walk(root);
  return out;
}

export function ancestor(node: any, localName: string): XEl | undefined {
  for (let n = node?.parentNode; n; n = n.parentNode) {
    if (n.localName === localName) {
      return n;
    }
  }
  return undefined;
}

export function remove(node: any): void {
  node.parentNode?.removeChild(node);
}

export function insertAfter(node: any, reference: any): void {
  reference.parentNode.insertBefore(node, reference.nextSibling);
}

export function resolvePath(base: string, target: string): string {
  if (target.startsWith('/')) {
    return target.slice(1);
  }
  const parts = base.split('/').slice(0, -1);
  for (const piece of target.split('/')) {
    if (piece === '..') {
      parts.pop();
    } else if (piece !== '.') {
      parts.push(piece);
    }
  }
  return parts.join('/');
}

const relsPath = (part: string): string =>
  part.replace(/([^/]*)$/, '_rels/$1.rels');

export interface Relationship {
  id: string;
  type: string;
  target: string;
}

export class OfficePackage {
  private readonly docs = new Map<string, XDoc>();
  private readonly dirty = new Set<string>();

  private constructor(readonly parts: Record<string, Uint8Array>) {}

  static open(bytes: Uint8Array): OfficePackage {
    // An encrypted Office file is an OLE container, not a zip.
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
      throw new EditError('the file is protected with a password');
    }
    let total = 0;
    try {
      return new OfficePackage(
        unzipSync(bytes, {
          filter: file => {
            total += file.originalSize;
            if (total > MAX_UNPACKED) {
              throw new EditError('the file is too large to edit on a phone');
            }
            return true;
          },
        }),
      );
    } catch (error) {
      if (error instanceof EditError) {
        throw error;
      }
      throw new EditError('the file is damaged and could not be opened');
    }
  }

  has(path: string): boolean {
    return path in this.parts;
  }

  names(pattern: RegExp): string[] {
    return Object.keys(this.parts).filter(name => pattern.test(name));
  }

  /** A part for reading. */
  read(path: string): XDoc {
    let doc = this.docs.get(path);
    if (!doc) {
      const bytes = this.parts[path];
      if (!bytes) {
        throw new EditError(`the file has no part ${path}`);
      }
      const source = strFromU8(bytes).replace(/^\uFEFF/, '');
      doc = new DOMParser({
        onError: (level: string, message: string) => {
          if (level !== 'warning') {
            throw new EditError(`the file is damaged (${path}: ${message})`);
          }
        },
      }).parseFromString(source, 'text/xml');
      this.docs.set(path, doc);
    }
    return doc;
  }

  /** A part that is going to change. */
  write(path: string): XDoc {
    const doc = this.read(path);
    this.dirty.add(path);
    return doc;
  }

  add(path: string, xml: string, contentType: string): XDoc {
    this.parts[path] = strToU8(xml);
    const types = this.write('[Content_Types].xml').documentElement;
    const entry = types.ownerDocument.createElementNS(NS.types, 'Override');
    entry.setAttribute('PartName', `/${path}`);
    entry.setAttribute('ContentType', contentType);
    types.appendChild(entry);
    return this.read(path);
  }

  drop(path: string): void {
    delete this.parts[path];
    this.docs.delete(path);
    this.dirty.delete(path);
    const types = this.write('[Content_Types].xml').documentElement;
    kids(types, 'Override')
      .filter(entry => entry.getAttribute('PartName') === `/${path}`)
      .forEach(remove);
  }

  relationships(part: string): Relationship[] {
    const path = relsPath(part);
    if (!this.has(path)) {
      return [];
    }
    return kids(this.read(path).documentElement, 'Relationship')
      .filter(rel => rel.getAttribute('TargetMode') !== 'External')
      .map(rel => ({
        id: rel.getAttribute('Id') ?? '',
        type: (rel.getAttribute('Type') ?? '').split('/').pop() ?? '',
        target: resolvePath(part, rel.getAttribute('Target') ?? ''),
      }));
  }

  addRelationship(part: string, type: string, target: string): string {
    const path = relsPath(part);
    if (!this.has(path)) {
      this.parts[path] = strToU8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${NS.rels}"/>`,
      );
    }
    const root = this.write(path).documentElement;
    const used = new Set(kids(root).map(rel => rel.getAttribute('Id')));
    let n = used.size + 1;
    while (used.has(`rId${n}`)) {
      n++;
    }
    const rel = root.ownerDocument.createElementNS(NS.rels, 'Relationship');
    rel.setAttribute('Id', `rId${n}`);
    rel.setAttribute('Type', REL_BASE + type);
    rel.setAttribute('Target', target);
    root.appendChild(rel);
    return `rId${n}`;
  }

  dropRelationship(part: string, id: string): void {
    kids(this.write(relsPath(part)).documentElement, 'Relationship')
      .filter(rel => rel.getAttribute('Id') === id)
      .forEach(remove);
  }

  /** Parts this session changed (tests and the checker). */
  changed(): string[] {
    return [...this.dirty];
  }

  save(): Uint8Array {
    const serializer = new XMLSerializer();
    for (const path of this.dirty) {
      let text = serializer.serializeToString(this.docs.get(path));
      if (!text.startsWith('<?xml')) {
        text = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${text}`;
      }
      this.parts[path] = strToU8(text);
    }
    this.dirty.clear();
    return zipSync(this.parts, {level: 6});
  }
}

/**
 * Replaces `find` in a list of text nodes that together read as one line.
 * The new text goes into the node the match starts in; only the matched
 * characters leave the others, so each keeps its own formatting. With
 * `every` false only the first match (from `at`) is replaced. Returns the count.
 * (Port of the Mac app's `_ac_replace_in_runs`.)
 */
export function replaceAcross(
  nodes: Array<{text: string; set?: (value: string) => void}>,
  find: string,
  replacement: string,
  every: boolean,
  at?: number,
): number {
  const full = nodes.map(node => node.text).join('');
  if (!find || !full.includes(find)) {
    return 0;
  }
  const starts: number[] = [];
  for (let next = full.indexOf(find, at); next !== -1; ) {
    starts.push(next);
    if (!every) {
      break;
    }
    next = full.indexOf(find, next + find.length);
  }
  const texts = nodes.map(node => node.text);
  const bounds: number[] = [];
  let position = 0;
  texts.forEach(text => {
    bounds.push(position);
    position += text.length;
  });
  const changed = new Set<number>();
  let done = 0;
  for (const start of starts.reverse()) {
    const end = start + find.length;
    const touched = texts
      .map((text, i) => i)
      .filter(
        i =>
          nodes[i].text.length > 0 &&
          bounds[i] + nodes[i].text.length > start &&
          bounds[i] < end,
      );
    const first = touched.find(i => nodes[i].set);
    if (first === undefined) {
      continue;
    }
    for (const i of touched) {
      if (!nodes[i].set) {
        continue;
      }
      const low = Math.max(start - bounds[i], 0);
      const high = Math.min(end - bounds[i], nodes[i].text.length);
      texts[i] =
        texts[i].slice(0, low) +
        (i === first ? replacement : '') +
        texts[i].slice(high);
      changed.add(i);
    }
    done++;
  }
  changed.forEach(i => nodes[i].set!(texts[i]));
  return done;
}

/**
 * The words the model quotes are often not the exact characters of the file
 * (curly quotes, double spaces, case). Finds what it meant, or undefined.
 */
export function findLoosely(
  haystack: string,
  needle: string,
): string | undefined {
  if (!needle.trim()) {
    return undefined;
  }
  if (haystack.includes(needle)) {
    return needle;
  }
  const pattern = needle
    .trim()
    .split(/\s+/)
    .map(word =>
      word
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/['‘’]/g, "['‘’]")
        .replace(/["“”„]/g, '["“”„]')
        .replace(/[-–—]/g, '[-–—]'),
    )
    .join('[\\s\\u00a0]+');
  return (
    new RegExp(pattern).exec(haystack)?.[0] ??
    new RegExp(pattern, 'i').exec(haystack)?.[0]
  );
}

export const clip = (text: string, length = 60): string => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length <= length ? line : `${line.slice(0, length - 1)}…`;
};
