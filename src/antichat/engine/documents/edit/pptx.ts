/** Edits in a PowerPoint file. Slides count from 1, as people count them. */
import {
  EditError,
  NS,
  OfficePackage,
  all,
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

const PRES = 'ppt/presentation.xml';
const SLIDE_TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.slide+xml';

const make = (near: XEl, name: string): XEl =>
  near.ownerDocument.createElementNS(NS.a, `a:${name}`);

function pieces(p: XEl): Array<{text: string; set?: (value: string) => void}> {
  const out: Array<{text: string; set?: (value: string) => void}> = [];
  for (let n = p.firstChild; n; n = n.nextSibling) {
    if (!isEl(n)) {
      continue;
    }
    if (n.localName === 'br') {
      out.push({text: '\n'});
    } else if (n.localName === 'r' || n.localName === 'fld') {
      const t = kid(n, 't');
      if (t) {
        out.push({
          text: t.textContent ?? '',
          set: value => {
            t.textContent = value;
          },
        });
      }
    }
  }
  return out;
}

const textOf = (p: XEl): string =>
  pieces(p)
    .map(piece => piece.text)
    .join('');

/** New words for a paragraph; level, bullet and first run's look stay. */
function setText(p: XEl, text: string): void {
  const rPr = kid(kid(p, 'r') ?? p, 'rPr');
  const end = kid(p, 'endParaRPr');
  kids(p)
    .filter(el => ['r', 'br', 'fld'].includes(el.localName))
    .forEach(remove);
  const run = make(p, 'r');
  if (rPr) {
    run.appendChild(rPr.cloneNode(true));
  } else if (end) {
    const copy = make(p, 'rPr');
    for (let i = 0; i < end.attributes.length; i++) {
      copy.setAttribute(end.attributes[i].name, end.attributes[i].value);
    }
    kids(end).forEach(child => copy.appendChild(child.cloneNode(true)));
    run.appendChild(copy);
  }
  const t = make(p, 't');
  t.textContent = text;
  run.appendChild(t);
  p.insertBefore(run, end ?? null);
}

const placeholder = (shape: XEl): {type: string; idx: string} | undefined => {
  const ph = all(kid(shape, 'nvSpPr') ?? shape, 'ph')[0];
  return (
    ph && {
      type: ph.getAttribute('type') || 'body',
      idx: ph.getAttribute('idx') || '0',
    }
  );
};

const FURNITURE = ['dt', 'ftr', 'sldNum', 'hdr'];
const isTitle = (shape: XEl): boolean =>
  ['title', 'ctrTitle'].includes(placeholder(shape)?.type ?? '');

export class PptxEditor {
  constructor(readonly pkg: OfficePackage) {
    if (!pkg.has(PRES)) {
      throw new EditError('this is not a PowerPoint file');
    }
  }

  slides(): string[] {
    const rels = this.pkg.relationships(PRES);
    const list = kid(this.pkg.read(PRES).documentElement, 'sldIdLst');
    return kids(list ?? {}, 'sldId')
      .map(id => id.getAttributeNS(NS.r, 'id') || id.getAttribute('r:id'))
      .map(id => rels.find(rel => rel.id === id)?.target)
      .filter((path): path is string => !!path);
  }

  /** As the model saw them: one edit does not renumber the next. */
  private seen?: string[];

  private slide(number: unknown): string {
    const now = this.slides();
    this.seen = this.seen ?? now;
    const seen = this.seen;
    const list = [...seen, ...now.filter(path => !seen.includes(path))];
    const n = Number(number);
    if (!Number.isInteger(n) || n < 1 || n > list.length) {
      throw new EditError(
        `there is no slide ${number}; the deck has ${list.length} slides`,
      );
    }
    if (!now.includes(list[n - 1])) {
      throw new EditError(`slide ${number} was already deleted`);
    }
    return list[n - 1];
  }

  private shapes(path: string): XEl[] {
    return all(this.pkg.read(path).documentElement, 'sp').filter(shape =>
      kid(shape, 'txBody'),
    );
  }

  private title(path: string): XEl | undefined {
    return this.shapes(path).find(isTitle);
  }

  /** The slide's main text: its text placeholder, else its longest box. */
  private bodyOf(path: string): XEl | undefined {
    const others = this.shapes(path).filter(
      shape =>
        !isTitle(shape) && !FURNITURE.includes(placeholder(shape)?.type ?? ''),
    );
    const main = others.find(shape => placeholder(shape));
    const size = (shape: XEl) =>
      kids(kid(shape, 'txBody'), 'p').map(textOf).join('').length;
    return kid(
      main ?? [...others].sort((a, b) => size(b) - size(a))[0] ?? {},
      'txBody',
    );
  }

  private lines(body: XEl | undefined): string[] {
    return body
      ? kids(body, 'p')
          .map(textOf)
          .filter(line => line.trim())
      : [];
  }

  setTitle(o: {slide: number; text: string}): void {
    const path = this.slide(o.slide);
    const shape = this.title(path);
    if (!shape) {
      throw new EditError(`slide ${o.slide} has no title`);
    }
    const [first, ...rest] = kids(kid(shape, 'txBody'), 'p');
    rest.forEach(remove);
    setText(first, o.text);
    this.pkg.write(path);
  }

  /** Replaces the whole text of a slide; one paragraph per line. */
  setBody(o: {slide: number; text: string | string[]}): void {
    const path = this.slide(o.slide);
    const body = this.bodyOf(path);
    if (!body) {
      throw new EditError(`slide ${o.slide} has no text besides its title`);
    }
    const lines = (Array.isArray(o.text) ? o.text : String(o.text).split('\n'))
      .map(line => String(line).trim())
      .filter(Boolean);
    const old = kids(body, 'p');
    const models = old.filter(p => textOf(p).trim());
    const model = (index: number) =>
      (models[index] ?? models[models.length - 1] ?? old[0]).cloneNode(true);
    const fresh = (lines.length ? lines : ['']).map((line, index) => {
      const p = model(index);
      setText(p, line);
      return p;
    });
    old.forEach(remove);
    fresh.forEach(p => body.appendChild(p));
    this.pkg.write(path);
  }

  addBullet(o: {slide: number; text: string}): void {
    const path = this.slide(o.slide);
    const body = this.bodyOf(path);
    if (!body) {
      throw new EditError(`slide ${o.slide} has no text to add a bullet to`);
    }
    const list = kids(body, 'p');
    const last = list.filter(p => textOf(p).trim()).pop();
    if (last) {
      const p = last.cloneNode(true);
      setText(p, o.text);
      insertAfter(p, last);
    } else {
      setText(list[0], o.text);
    }
    this.pkg.write(path);
  }

  addSlide(o: {title: string; bullets?: string[]; after?: number}): void {
    const slides = this.slides();
    this.seen = this.seen ?? slides;
    const layouts = this.pkg
      .names(/^ppt\/slideLayouts\/slideLayout\d+\.xml$/)
      .sort(
        (a, b) =>
          Number(/(\d+)\.xml/.exec(a)![1]) - Number(/(\d+)\.xml/.exec(b)![1]),
      );
    const type = (path: string) =>
      this.pkg.read(path).documentElement.getAttribute('type') ?? '';
    const bullets = (o.bullets ?? []).map(String).filter(Boolean);
    // The layout other slides of this deck use, when it has what is needed.
    const placeholders = (path: string) =>
      all(this.pkg.read(path).documentElement, 'sp')
        .map(shape => ({shape, ph: placeholder(shape)}))
        .filter(item => item.ph && !FURNITURE.includes(item.ph.type));
    const bodies = (path: string) =>
      placeholders(path).filter(
        item =>
          !isTitle(item.shape) &&
          ['body', 'obj', 'subTitle'].includes(item.ph!.type),
      );
    // Also without points: an empty text area does not show, and a point
    // added later has its place.
    const want = ['obj', 'tx', 'titleOnly', 'secHead'];
    const master = this.pkg
      .relationships(
        slides.length ? this.layoutOf(slides[slides.length - 1]) : layouts[0],
      )
      .find(rel => rel.type === 'slideMaster')?.target;
    const mine = layouts.filter(
      path =>
        !master ||
        this.pkg.relationships(path).some(rel => rel.target === master),
    );
    const layout =
      want.map(t => mine.find(path => type(path) === t)).find(Boolean) ??
      mine.find(
        path =>
          placeholders(path).some(i => isTitle(i.shape)) &&
          bodies(path).length > 0,
      ) ??
      mine[0];
    if (!layout) {
      throw new EditError(
        'this deck has no slide layouts to build a slide from',
      );
    }
    const escape = (text: string) =>
      text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let id = 2;
    const shape = (
      name: string,
      ph: {type: string; idx: string},
      lines: string[],
    ) => {
      const attributes =
        (ph.type !== 'body' && ph.type !== 'obj'
          ? ` type="${ph.type}"`
          : ph.type === 'body'
            ? ' type="body"'
            : '') + (ph.idx !== '0' ? ` idx="${ph.idx}"` : '');
      const body = lines.length
        ? lines
            .map(
              line =>
                `<a:p><a:r><a:rPr/><a:t>${escape(line)}</a:t></a:r></a:p>`,
            )
            .join('')
        : '<a:p/>';
      return `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="${name} ${id - 2}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph${attributes}/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${body}</p:txBody></p:sp>`;
    };
    const title = placeholders(layout).find(item => isTitle(item.shape));
    const body = bodies(layout)[0];
    const xml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sld xmlns:a="${NS.a}" xmlns:r="${NS.r}" xmlns:p="${NS.p}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>` +
      (title ? shape('Title', title.ph!, [o.title]) : '') +
      (body ? shape('Content', body.ph!, bullets) : '') +
      '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
    const numbers = this.pkg
      .names(/^ppt\/slides\/slide\d+\.xml$/)
      .map(path => Number(/(\d+)\.xml$/.exec(path)![1]));
    const name = `slide${Math.max(0, ...numbers) + 1}.xml`;
    const path = `ppt/slides/${name}`;
    this.pkg.add(path, xml, SLIDE_TYPE);
    this.pkg.addRelationship(
      path,
      'slideLayout',
      `../slideLayouts/${layout.split('/').pop()}`,
    );
    const rel = this.pkg.addRelationship(PRES, 'slide', `slides/${name}`);
    const root = this.pkg.write(PRES).documentElement;
    let list = kid(root, 'sldIdLst');
    if (!list) {
      list = root.ownerDocument.createElementNS(NS.p, 'p:sldIdLst');
      insertAfter(list, kid(root, 'sldMasterIdLst'));
    }
    const entries = kids(list, 'sldId');
    const entry = root.ownerDocument.createElementNS(NS.p, 'p:sldId');
    entry.setAttribute(
      'id',
      String(
        Math.max(255, ...entries.map(e => Number(e.getAttribute('id')))) + 1,
      ),
    );
    entry.setAttributeNS(NS.r, 'r:id', rel);
    const after =
      o.after !== undefined ? entries[Number(o.after) - 1] : undefined;
    if (after) {
      insertAfter(entry, after);
    } else if (Number(o.after) === 0 && entries[0]) {
      list.insertBefore(entry, entries[0]);
    } else {
      list.appendChild(entry);
    }
  }

  private layoutOf(slide: string): string {
    return (
      this.pkg.relationships(slide).find(rel => rel.type === 'slideLayout')
        ?.target ?? ''
    );
  }

  deleteSlide(o: {slide: number}): void {
    const path = this.slide(o.slide);
    if (this.slides().length === 1) {
      throw new EditError('the only slide of a deck cannot be deleted');
    }
    const rel = this.pkg.relationships(PRES).find(r => r.target === path)!;
    const root = this.pkg.write(PRES).documentElement;
    kids(kid(root, 'sldIdLst'), 'sldId')
      .filter(
        e =>
          (e.getAttributeNS(NS.r, 'id') || e.getAttribute('r:id')) === rel.id,
      )
      .forEach(remove);
    // Named sections list slides by id; an entry without its slide is an error.
    const ids = new Set(
      kids(kid(root, 'sldIdLst'), 'sldId').map(e => e.getAttribute('id')),
    );
    all(root, 'sldId')
      .filter(
        e =>
          e.parentNode.parentNode.localName === 'section' &&
          !ids.has(e.getAttribute('id')),
      )
      .forEach(remove);
    this.pkg.dropRelationship(PRES, rel.id);
    this.pkg.drop(path);
    delete this.pkg.parts[path.replace(/([^/]*)$/, '_rels/$1.rels')];
  }

  replaceText(o: {
    find: string;
    replace: string;
    all?: boolean;
    slide?: number;
  }): void {
    let count = 0;
    for (const path of o.slide ? [this.slide(o.slide)] : this.slides()) {
      for (const p of all(this.pkg.read(path).documentElement, 'p')) {
        if (p.namespaceURI !== NS.a) {
          continue;
        }
        const nodes = pieces(p);
        const exact = findLoosely(nodes.map(n => n.text).join(''), o.find);
        const n =
          exact === undefined
            ? 0
            : replaceAcross(nodes, exact, o.replace, !!o.all);
        if (n) {
          const beside = kids(p.parentNode, 'p').length;
          if (beside > 1 && !pieces(p).some(piece => piece.text.trim())) {
            // No empty bullet stays behind.
            remove(p);
          }
          this.pkg.write(path);
          count += n;
        }
        if (count && !o.all) {
          return;
        }
      }
    }
    if (!count) {
      throw new EditError(
        `the text "${clip(o.find)}" is not in the presentation`,
      );
    }
  }

  titleText(path: string): string {
    const shape = this.title(path);
    return shape ? this.lines(kid(shape, 'txBody')).join(' ') : '';
  }

  bodyLines(path: string): string[] {
    return this.shapes(path)
      .filter(
        shape =>
          !isTitle(shape) &&
          !FURNITURE.includes(placeholder(shape)?.type ?? ''),
      )
      .flatMap(shape => this.lines(kid(shape, 'txBody')));
  }

  outline(): string[] {
    return this.slides().flatMap((path, index) => [
      `slide ${index + 1}: ${this.titleText(path) || '(no title)'}`,
      ...this.bodyLines(path).map(line => `  - ${line}`),
    ]);
  }
}
