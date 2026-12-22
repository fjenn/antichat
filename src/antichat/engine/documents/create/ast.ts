/**
 * Markdown as the small block tree every writer draws from (the Mac app's
 * `DocumentAST`, parsed by `marked` instead of swift-markdown). Raw HTML
 * stays text; it is never interpreted.
 */
import type {Token, Tokens} from 'marked';

export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  strike?: boolean;
  link?: string;
}

export type Block =
  | {type: 'heading'; level: number; runs: Run[]; rtl: boolean}
  | {type: 'paragraph'; runs: Run[]; rtl: boolean}
  | {
      type: 'list';
      ordered: boolean;
      start: number;
      items: Block[][];
    }
  | {
      type: 'table';
      header: Run[][];
      rows: Run[][][];
      align: Array<'left' | 'center' | 'right' | null>;
    }
  | {type: 'code'; text: string}
  | {type: 'quote'; children: Block[]}
  | {type: 'rule'};

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  nbsp: '\u00a0',
};
const decode = (text: string): string =>
  text.replace(
    /&(amp|lt|gt|quot|#39|nbsp);/g,
    (_, name: string) => ENTITIES[name],
  );

type Look = Omit<Run, 'text'>;

function runsOf(tokens: Token[] | undefined, look: Look = {}): Run[] {
  const out: Run[] = [];
  const add = (text: string, extra: Look = {}) => {
    if (!text) {
      return;
    }
    const run: Run = {text, ...look, ...extra};
    const last = out[out.length - 1];
    if (
      last &&
      last.bold === run.bold &&
      last.italic === run.italic &&
      last.code === run.code &&
      last.strike === run.strike &&
      last.link === run.link
    ) {
      last.text += text;
    } else {
      out.push(run);
    }
  };
  for (const token of tokens ?? []) {
    switch (token.type) {
      case 'strong':
        out.push(...runsOf(token.tokens, {...look, bold: true}));
        break;
      case 'em':
        out.push(...runsOf(token.tokens, {...look, italic: true}));
        break;
      case 'del':
        out.push(...runsOf(token.tokens, {...look, strike: true}));
        break;
      case 'codespan':
        add(decode(token.text), {code: true});
        break;
      case 'br':
        add('\n');
        break;
      case 'link':
        out.push(
          ...runsOf(
            token.tokens,
            /^(https?|mailto|tel):/i.test(token.href)
              ? {...look, link: token.href}
              : look,
          ),
        );
        break;
      case 'image':
        add(token.text || '');
        break;
      case 'html':
        // Models write <br> inside table cells.
        add(/^<br\s*\/?>$/i.test(token.raw.trim()) ? '\n' : token.raw);
        break;
      case 'checkbox':
        break;
      case 'escape':
        add(token.text);
        break;
      default:
        if ('tokens' in token && token.tokens?.length) {
          out.push(...runsOf(token.tokens, look));
        } else {
          add(
            decode(('text' in token ? token.text : token.raw) ?? '').replace(
              /\n/g,
              ' ',
            ),
          );
        }
    }
  }
  return out;
}

export const textOf = (runs: Run[]): string =>
  runs.map(run => run.text).join('');

/** The first strong character is Hebrew or Arabic. */
export function isRtl(text: string): boolean {
  const first = /[\p{L}]/u.exec(text)?.[0];
  return !!first && /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(first);
}

function blocksOf(tokens: Token[]): Block[] {
  const out: Block[] = [];
  for (const token of tokens) {
    switch (token.type) {
      case 'heading': {
        const runs = runsOf(token.tokens);
        out.push({
          type: 'heading',
          level: token.depth,
          runs,
          rtl: isRtl(textOf(runs)),
        });
        break;
      }
      case 'paragraph':
      case 'text': {
        const runs = runsOf(
          'tokens' in token && token.tokens ? token.tokens : [token],
        );
        if (textOf(runs).trim()) {
          out.push({type: 'paragraph', runs, rtl: isRtl(textOf(runs))});
        }
        break;
      }
      case 'list': {
        const list = token as Tokens.List;
        out.push({
          type: 'list',
          ordered: list.ordered,
          start: Number(list.start) || 1,
          items: list.items.map(item => {
            const children = blocksOf(item.tokens);
            if (item.task && children[0]?.type === 'paragraph') {
              children[0].runs.unshift({text: item.checked ? '☑ ' : '☐ '});
            }
            return children;
          }),
        });
        break;
      }
      case 'table': {
        const table = token as Tokens.Table;
        out.push({
          type: 'table',
          header: table.header.map(cell => runsOf(cell.tokens)),
          rows: table.rows.map(row => row.map(cell => runsOf(cell.tokens))),
          align: table.align,
        });
        break;
      }
      case 'code':
        out.push({type: 'code', text: token.text});
        break;
      case 'blockquote':
        out.push({type: 'quote', children: blocksOf(token.tokens ?? [])});
        break;
      case 'hr':
        out.push({type: 'rule'});
        break;
      case 'html':
        if (token.raw.trim() && !/^<!--/.test(token.raw.trim())) {
          out.push({
            type: 'paragraph',
            runs: [{text: token.raw.trim()}],
            rtl: false,
          });
        }
        break;
      default:
        break;
    }
  }
  return out;
}

export function parseMarkdown(markdown: string): Block[] {
  const {Marked} = require('marked') as typeof import('marked');
  const text = tidy(markdown);
  return blocksOf(
    new Marked({gfm: true, breaks: !hardWrapped(text)}).lexer(text),
  );
}

/**
 * A single line break is meant as one (an address, the lines of a CV entry),
 * unless the text was wrapped at a fixed width.
 */
function hardWrapped(text: string): boolean {
  const lines = text.split('\n');
  const wraps = lines.filter(
    (line, i) => line.length >= 60 && /^\p{Ll}/u.test(lines[i + 1] ?? ''),
  );
  return wraps.length >= 2 && lines.every(line => line.length <= 120);
}

/**
 * Section titles written as a line in bold instead of a heading. One such
 * line may be emphasis; two or more are how the model structured the text.
 */
function boldTitles(blocks: Block[]): Block[] {
  const titleIn = (block: Block): string | null => {
    const first = block.type === 'paragraph' ? block.runs[0] : undefined;
    const title = first?.bold && !first.link ? first.text.trim() : '';
    const next = block.type === 'paragraph' ? block.runs[1] : undefined;
    return title &&
      title.length <= 60 &&
      !/[\n.!?,;]/.test(title) &&
      (!next || /^\s*\n/.test(next.text))
      ? title
      : null;
  };
  if (blocks.filter(titleIn).length < 2) {
    return blocks;
  }
  let level = 1;
  return blocks.flatMap((block): Block[] => {
    if (block.type === 'heading') {
      level = block.level;
    }
    const title = titleIn(block);
    if (!title || block.type !== 'paragraph') {
      return [block];
    }
    const rest = block.runs
      .slice(1)
      .map((run, i) =>
        i ? run : {...run, text: run.text.replace(/^\s*\n/, '')},
      )
      .filter(run => run.text);
    return [
      {
        type: 'heading',
        level: Math.min(6, level + 1),
        runs: [{text: title.replace(/:$/, '')}],
        rtl: block.rtl,
      },
      ...(rest.length ? [{...block, runs: rest}] : []),
    ];
  });
}

/**
 * Models start at any heading level. One top heading is the title (level 1);
 * several equal ones are chapters (level 2).
 */
export function levelled(input: Block[]): Block[] {
  const blocks = boldTitles(input);
  const levels = blocks.flatMap(b => (b.type === 'heading' ? [b.level] : []));
  const top = Math.min(...levels);
  const shift =
    top -
    (levels[0] === top && levels.filter(l => l === top).length === 1 ? 1 : 2);
  return shift <= 0
    ? blocks
    : blocks.map(b =>
        b.type === 'heading' ? {...b, level: b.level - shift} : b,
      );
}

/** What models wrap around a document that is not part of it. */
function tidy(markdown: string): string {
  let text = markdown.replace(/\r\n?/g, '\n').trim();
  const fence = /^```(?:markdown|md|csv|text)?\n([\s\S]*?)\n```$/i.exec(text);
  if (fence) {
    text = fence[1];
  }
  // A call written with escaped line breaks only.
  if (!text.includes('\n') && text.includes('\\n')) {
    text = text.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
  }
  return text;
}
export {tidy};

/** The document's own title: its first level-1 heading, else its first. */
export function titleOf(blocks: Block[]): string | undefined {
  const headings = blocks.filter(block => block.type === 'heading');
  const pick = headings.find(block => block.level === 1) ?? headings[0];
  return pick ? textOf(pick.runs).trim() : undefined;
}
