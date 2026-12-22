/**
 * Markdown → slides, with PptxGenJS (the Mac app's `bridge-pptx.js`, which
 * made 20 of 20 test decks). `#` is the title slide, every `##` a slide.
 * The text sits in real placeholders, so the deck can be edited later.
 */
import type PptxGenJS from 'pptxgenjs';

import {textOf, type Block, type Run} from './ast';
import {parseMarkdown} from './totals';

const W = 13.333;
const H = 7.5;
/** On every phone and computer; Calibri becomes Times on an iPhone. */
const FONT = 'Arial';
const LOOK = {
  accent: '2F6FED',
  ink: '111827',
  body: '374151',
  muted: '6B7280',
};
/** More than this on one slide can't be read from a chair. */
const MAX_LINES = 8;
const MAX_ROWS = 9;

interface Line {
  runs: Run[];
  depth: number;
  ordered?: boolean;
}

export interface Slide {
  title: string;
  subtitle?: string;
  lines: Line[];
  table?: Extract<Block, {type: 'table'}>;
  notes: string;
  cover: boolean;
}

/** The slides a Markdown text describes; long ones are split. */
export function slidesOf(markdown: string): Slide[] {
  const blocks = parseMarkdown(markdown);
  const headings = blocks.flatMap(block =>
    block.type === 'heading' ? [block] : [],
  );
  const ones = headings.filter(block => block.level === 1).length;
  // Some models write every slide as "#", some "### Slide 1: …". One "#" is
  // the title of the whole deck.
  const numbered = headings.find(block =>
    /^slide\s*\d/i.test(textOf(block.runs)),
  );
  const slideLevel =
    numbered?.level ??
    (ones > 1
      ? 1
      : Math.min(
          ...headings.map(block => block.level).filter(level => level > 1),
          7,
        ));
  const slides: Slide[] = [];
  let current: Slide | null = null;
  const open = (title: string, cover: boolean): Slide => {
    current = {title, lines: [], notes: '', cover};
    slides.push(current);
    return current;
  };
  const lines = (list: Extract<Block, {type: 'list'}>, depth: number): Line[] =>
    list.items.flatMap(item =>
      item.flatMap(child =>
        child.type === 'paragraph'
          ? [{runs: child.runs, depth, ordered: list.ordered}]
          : child.type === 'list'
            ? lines(child, depth + 1)
            : [],
      ),
    );
  for (const block of blocks) {
    if (block.type === 'heading') {
      const title = textOf(block.runs)
        .replace(/^slide\s*\d+\s*[:.–-]\s*/i, '')
        .replace(/^(?:slide )?title\s*[:–-]\s*/i, '')
        .trim();
      if (block.level < slideLevel || (slides.length === 0 && ones > 1)) {
        open(title, slides.length === 0);
      } else if (block.level === slideLevel) {
        open(title, false);
      } else {
        (current ?? open('', false)).lines.push({
          runs: [{text: title, bold: true}],
          depth: -1,
        });
      }
      continue;
    }
    if (block.type === 'rule') {
      continue;
    }
    const slide: Slide = current ?? open('', false);
    if (block.type === 'list') {
      slide.lines.push(...lines(block, 0));
    } else if (block.type === 'table') {
      slide.table = block;
    } else if (block.type === 'paragraph') {
      const text = textOf(block.runs).trim();
      const note = /^(speaker )?notes?\s*:\s*/i.exec(text);
      if (note) {
        slide.notes += `${slide.notes ? '\n' : ''}${text.slice(note[0].length)}`;
      } else if (slide.cover && !slide.subtitle) {
        slide.subtitle = text;
      } else {
        slide.lines.push({runs: block.runs, depth: -1});
      }
    } else if (block.type === 'quote') {
      block.children.forEach(child => {
        if (child.type === 'paragraph') {
          slide.lines.push({
            runs: child.runs.map(run => ({...run, italic: true})),
            depth: -1,
          });
        }
      });
    } else if (block.type === 'code') {
      block.text
        .split('\n')
        .forEach(text => slide.lines.push({runs: [{text}], depth: -1}));
    }
  }
  if (ones > 1 && slides[0]?.cover && slides[0].lines.length) {
    // Every slide is a "#" here, and the first has points like the others.
    slides[0].cover = false;
  }
  const [first] = slides;
  if (
    slides.length >= 3 &&
    !first.cover &&
    !first.table &&
    first.title &&
    first.lines.length <= 1 &&
    first.lines.every(
      line => line.depth < 0 && textOf(line.runs).trim().length <= 180,
    )
  ) {
    // A title and one sentence open the deck.
    first.cover = true;
    first.subtitle = first.lines.map(line => textOf(line.runs).trim())[0];
    first.lines = [];
  }
  return slides.flatMap(split);
}

/** A name that says nothing about the deck: no title slide of its own. */
const GENERIC =
  /^(?:(?:my|new|the)\s+)?(?:document|presentation|slides?|deck|untitled|powerpoint|pptx|file|präsentation|presentaci[oó]n|apresenta[cç][aã]o|presentazione|presentatie)(?:\s*\d+)?$/i;

/**
 * Every deck opens with a title slide. When the model went straight to the
 * points, the deck gets one named like the file; nothing is made up for it.
 * It is not one of the slides the user counted ("5 slides" are 5 of points).
 */
export function withCover(slides: Slide[], title: string): Slide[] {
  const name = title.replace(/\s+/g, ' ').trim();
  if (!slides.length || slides[0].cover || !name || GENERIC.test(name)) {
    return slides;
  }
  const cover: Slide = {
    title:
      name === name.toLowerCase()
        ? name[0].toUpperCase() + name.slice(1)
        : name,
    lines: [],
    notes: '',
    cover: true,
  };
  return [cover, ...slides];
}

function split(slide: Slide): Slide[] {
  if (slide.cover) {
    // A cover holds a title and one line; anything else gets its own slide.
    return slide.lines.length || slide.table
      ? [
          {...slide, lines: [], table: undefined},
          ...split({
            title: slide.title,
            lines: slide.lines,
            table: slide.table,
            notes: '',
            cover: false,
          }),
        ]
      : [slide];
  }
  const out: Slide[] = [];
  for (let i = 0; i < slide.lines.length; i += MAX_LINES) {
    out.push({
      ...slide,
      table: undefined,
      lines: slide.lines.slice(i, i + MAX_LINES),
      notes: i === 0 ? slide.notes : '',
    });
  }
  if (slide.table) {
    const {rows} = slide.table;
    for (let i = 0; i < Math.max(1, rows.length); i += MAX_ROWS) {
      out.push({
        ...slide,
        lines: [],
        table: {...slide.table, rows: rows.slice(i, i + MAX_ROWS)},
        notes: out.length === 0 ? slide.notes : '',
      });
    }
  }
  return out.length ? out : [slide];
}

/** The largest text that fills a slide without running off it. */
function fit(lines: Line[]): {size: number; gap: number} {
  const height = (H - 2.6) * 72;
  for (const [size, gap] of [
    [28, 18],
    [26, 16],
    [24, 14],
    [22, 12],
    [20, 10],
    [18, 8],
  ]) {
    const perLine = ((W - 1.9) * 72) / (size * 0.54);
    const used = lines.reduce((sum, line) => {
      const rows = Math.ceil(textOf(line.runs).length / perLine) || 1;
      return sum + rows * size * 1.2 + gap;
    }, 0);
    if (used <= height * 0.94) {
      return {size, gap};
    }
  }
  return {size: 16, gap: 6};
}

export async function writePptx(
  markdown: string,
  options: {title: string},
): Promise<Uint8Array> {
  const module = require('pptxgenjs');
  const Pptx = (module.default ?? module) as typeof PptxGenJS;
  const pptx = new Pptx();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'AntiChat';
  pptx.company = 'AntiChat';
  pptx.title = options.title;

  const number = {
    x: W - 1.1,
    y: H - 0.6,
    w: 0.7,
    h: 0.3,
    color: LOOK.muted,
    fontFace: FONT,
    fontSize: 11,
    align: 'right' as const,
  };
  pptx.defineSlideMaster({
    title: 'Cover',
    background: {color: 'FFFFFF'},
    objects: [
      {rect: {x: 0, y: 0, w: 0.28, h: H, fill: {color: LOOK.accent}}},
      {
        placeholder: {
          options: {
            name: 'title',
            type: 'title',
            x: 1.1,
            y: 2.1,
            w: W - 2.2,
            h: 1.7,
            fontFace: FONT,
            fontSize: 44,
            bold: true,
            color: LOOK.ink,
            align: 'left',
            valign: 'bottom',
            margin: 0,
          },
          text: '',
        },
      },
      {
        placeholder: {
          options: {
            name: 'body',
            type: 'body',
            x: 1.1,
            y: 4.0,
            w: W - 2.2,
            h: 1.2,
            fontFace: FONT,
            fontSize: 22,
            color: LOOK.muted,
            align: 'left',
            valign: 'top',
            margin: 0,
          },
          text: '',
        },
      },
    ],
  });
  const rule = {
    rect: {x: 0.7, y: 1.42, w: 0.9, h: 0.06, fill: {color: LOOK.accent}},
  };
  const heading = {
    placeholder: {
      options: {
        name: 'title',
        type: 'title',
        x: 0.7,
        y: 0.45,
        w: W - 1.4,
        h: 0.9,
        fontFace: FONT,
        fontSize: 32,
        bold: true,
        color: LOOK.ink,
        align: 'left',
        valign: 'bottom',
        margin: 0,
      },
      text: '',
    },
  } as const;
  pptx.defineSlideMaster({
    title: 'Content',
    background: {color: 'FFFFFF'},
    slideNumber: number,
    objects: [
      rule,
      heading,
      {
        placeholder: {
          options: {
            name: 'body',
            type: 'body',
            x: 0.7,
            y: 1.75,
            w: W - 1.4,
            h: H - 2.6,
            fontFace: FONT,
            fontSize: 20,
            color: LOOK.body,
            align: 'left',
            valign: 'top',
            margin: 0,
          },
          text: '',
        },
      },
    ],
  });
  // A table brings its own box: an empty text field would stay behind it.
  pptx.defineSlideMaster({
    title: 'Table',
    background: {color: 'FFFFFF'},
    slideNumber: number,
    objects: [rule, heading],
  });

  for (const slide of withCover(slidesOf(markdown), options.title)) {
    const page = pptx.addSlide({
      masterName: slide.cover ? 'Cover' : slide.table ? 'Table' : 'Content',
    });
    page.addText(slide.title || options.title, {placeholder: 'title'});
    if (slide.cover) {
      page.addText(slide.subtitle ?? '', {placeholder: 'body'});
    } else if (slide.table) {
      const {table} = slide;
      const border = {type: 'solid' as const, pt: 0.75, color: 'D0D5DD'};
      const cell = (runs: Run[], c: number, head: boolean) => ({
        text: textOf(runs),
        options: {
          bold: head || runs.some(run => run.bold) || undefined,
          color: head ? LOOK.ink : LOOK.body,
          fill: {color: head ? 'F2F4F7' : 'FFFFFF'},
          align: table.align[c] ?? ('left' as const),
          border: [border, border, border, border] as any,
        },
      });
      page.addTable(
        [
          table.header.map((runs, c) => cell(runs, c, true)),
          ...table.rows.map(row => row.map((runs, c) => cell(runs, c, false))),
        ],
        {
          x: 0.7,
          y: 1.75,
          w: W - 1.4,
          fontFace: FONT,
          fontSize: 16,
          valign: 'middle',
          margin: 0.09,
        },
      );
    } else if (slide.lines.length) {
      const {size, gap} = fit(slide.lines);
      page.addText(
        slide.lines.flatMap(line =>
          line.runs.map((run, index) => ({
            text: run.text.replace(/\n/g, ' '),
            options: {
              bold: run.bold,
              italic: run.italic,
              fontSize: line.depth > 0 ? size - 2 : size,
              breakLine: index === line.runs.length - 1,
              ...(run.link ? {hyperlink: {url: run.link}} : {}),
              ...(index === 0 || line.depth >= 0
                ? line.depth >= 0
                  ? {
                      bullet: line.ordered
                        ? {type: 'number' as const, indent: 20}
                        : {indent: 18},
                      indentLevel: line.depth,
                    }
                  : {bullet: false}
                : {}),
              paraSpaceAfter: gap,
            },
          })),
        ),
        {placeholder: 'body'},
      );
    }
    if (slide.notes) {
      page.addNotes(slide.notes);
    }
  }
  return (await pptx.write({outputType: 'uint8array'})) as Uint8Array;
}
