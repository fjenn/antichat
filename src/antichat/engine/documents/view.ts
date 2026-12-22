/**
 * What the in-app viewer shows. A file's own page (HTML) is shown as it is,
 * behind a policy that keeps it away from the network; everything else is
 * laid out here for a phone screen.
 */
import {parseMarkdown, textOf, type Block} from './create/ast';
import {blockHtml, escape} from './create/html';
import {isTotalRow} from './create/totals';

export type ViewKind = 'sheet' | 'slides' | 'text' | 'plain' | 'page';

export const viewKindOf = (name: string): ViewKind =>
  /\.(?:xlsx|csv|tsv)$/i.test(name)
    ? 'sheet'
    : /\.pptx$/i.test(name)
      ? 'slides'
      : /\.html?$/i.test(name)
        ? 'page'
        : /\.(?:txt|log)$/i.test(name)
          ? 'plain'
          : 'text';

/**
 * Nothing is loaded and nothing is sent: a page has to bring its styles,
 * scripts and pictures along. No frames, no forms, no base address.
 */
const POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'unsafe-eval'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'; frame-src 'none'";

const POLICY_TAG = `<meta http-equiv="Content-Security-Policy" content="${POLICY}">`;

/**
 * A page from a file, ready for the viewer. The policy comes before the first
 * word of the page, so nothing in it can run earlier or comment it out.
 */
export function safePage(html: string): string {
  const body = html
    .replace(/^\uFEFF/, '')
    .replace(/^\s*(?:<!--[\s\S]*?-->\s*)*<!doctype[^>]*>/i, '');
  const viewport = /<meta[^>]+name\s*=\s*["']?viewport/i.test(body)
    ? ''
    : '<meta name="viewport" content="width=device-width, initial-scale=1">';
  return `<!DOCTYPE html>${POLICY_TAG}<meta charset="utf-8">${viewport}${body}`;
}

const NUMBER = /^-?\d+(?:\.\d+)?$/;
const ANY_NUMBER = /^[-–(]?\s?[$€£¥₹]?\s?-?\d[\d.,' ]*\s?(?:%|[$€£¥₹])?\)?$/;
const MONEY =
  /price|cost|amount|total|sum|€|\$|£|eur|usd|gbp|preis|betrag|kosten|summe|precio|importe|coste|prix|montant|coût|prezzo|importo|costo|preço|valor|custo|prijs|bedrag/i;
/** More rows than anybody scrolls through; the file has them all. */
export const MOST_ROWS = 1000;

function sheetTable(block: Extract<Block, {type: 'table'}>): string {
  const header = block.header.map(textOf);
  const all = block.rows.map(row => row.map(textOf));
  const rows = all.slice(0, MOST_ROWS);
  const columns = header.map((name, c) => {
    const cells = rows.map(row => (row[c] ?? '').trim()).filter(Boolean);
    const numbers = cells.filter(cell => ANY_NUMBER.test(cell));
    const decimals = Math.max(
      0,
      ...cells
        .filter(cell => NUMBER.test(cell))
        .map(cell => cell.split('.')[1]?.length ?? 0),
    );
    return {
      right: cells.length > 0 && numbers.length * 2 > cells.length,
      // 7.8 under 12.45 reads badly: the same number of decimals in a column.
      decimals: decimals > 2 ? 0 : decimals && MONEY.test(name) ? 2 : decimals,
    };
  });
  const cell = (tag: string, text: string, c: number) => {
    const {right, decimals} = columns[c];
    const shown =
      tag === 'td' && decimals && NUMBER.test(text.trim())
        ? Number(text).toFixed(decimals)
        : text;
    // A date or a name stays on one line; longer text may wrap.
    const look = right
      ? ' class="n"'
      : text.length <= 14
        ? ' class="s"'
        : text.length > 40
          ? ' class="l"'
          : '';
    return `<${tag} dir="auto"${look}>${escape(shown)}</${tag}>`;
  };
  const line = (tag: string, row: string[]) =>
    header.map((_, c) => cell(tag, row[c] ?? '', c)).join('');
  return `<div class="wide"><table${header.length > 3 ? ' class="many"' : ''}><thead><tr>${line('th', header)}</tr></thead><tbody>${rows
    .map(
      (row, r) =>
        `<tr${r === all.length - 1 && isTotalRow(row) ? ' class="sum"' : ''}>${line('td', row)}</tr>`,
    )
    .join('')}</tbody></table></div>${
    all.length > rows.length ? `<p class="more">… ${all.length}</p>` : ''
  }`;
}

const STYLE = `*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;padding:16px 14px 40px;font:17px/1.5 -apple-system,Roboto,"Noto Sans",sans-serif;color:var(--text);background:var(--back);overflow-wrap:break-word}
h1{font-size:26px;line-height:1.2;margin:8px 0 12px}
h2{font-size:21px;line-height:1.25;margin:24px 0 8px}
h3{font-size:18px;margin:20px 0 6px}
h4,h5,h6{font-size:17px;margin:16px 0 4px}
p{margin:0 0 12px}
ul,ol{margin:0 0 12px;padding-inline-start:24px}
li{margin:0 0 6px}
a{color:inherit}
hr{border:0;border-top:1px solid var(--line);margin:20px 0}
pre{background:var(--soft);border-radius:10px;padding:12px;font:14px/1.45 Menlo,"Roboto Mono",monospace;white-space:pre-wrap}
blockquote{margin:0 0 12px;padding-inline-start:12px;border-inline-start:3px solid var(--line)}
.wide{overflow-x:auto;margin:4px 0 20px;border:1px solid var(--line);border-radius:12px}
table{border-collapse:collapse;min-width:100%;font-size:15px;line-height:1.35}
th,td{padding:11px 9px;text-align:start;vertical-align:top;border-bottom:1px solid var(--line);min-width:56px;max-width:62vw}
th+th,td+td{border-inline-start:1px solid var(--line)}
tr:last-child td{border-bottom:0}
th{background:var(--soft);font-weight:600}
.many{font-size:14px}
.many th,.many td{padding:10px 8px;white-space:nowrap}
.many td.l{white-space:normal;min-width:220px}
.many tr>:first-child{position:sticky;left:0;z-index:1;background:var(--back);box-shadow:inset -1px 0 var(--line)}
.many th:first-child,.many .sum td:first-child{background:var(--soft)}
.plain{white-space:pre-wrap;font-size:16px}
.n{text-align:end;white-space:nowrap;font-variant-numeric:tabular-nums}
.s{white-space:nowrap}
.sum td{font-weight:600;background:var(--soft)}
.more{text-align:center;opacity:.6}
.slide{border:1px solid var(--line);border-radius:14px;padding:18px 18px 8px;margin:0 0 16px;min-height:44vw}
.slide h1,.slide h2{margin-top:0}
.slide small{display:block;opacity:.55;font-size:13px;margin:0 0 6px}`;

const LOOK = {
  light: '--text:#0d0d0d;--back:#ffffff;--soft:#f4f4f5;--line:#dfdfe3',
  dark: '--text:#f2f2f2;--back:#000000;--soft:#1f1f21;--line:#38383c',
};

/** A document's text as a page that is easy to read on a phone. */
export function readingPage(
  markdown: string,
  kind: Exclude<ViewKind, 'page'>,
  dark: boolean,
): string {
  const one = (block: Block): string =>
    block.type === 'table' ? sheetTable(block) : blockHtml(block);
  const blocks = parseMarkdown(markdown);
  let body: string;
  if (kind === 'plain') {
    body = `<div class="plain" dir="auto">${escape(markdown)}</div>`;
  } else if (kind === 'slides') {
    const slides: Block[][] = [];
    blocks.forEach(block => {
      if (!slides.length || (block.type === 'heading' && block.level <= 2)) {
        slides.push([]);
      }
      slides[slides.length - 1].push(block);
    });
    body = slides
      .map(
        (slide, i) =>
          `<section class="slide"><small>${i + 1}</small>${slide.map(one).join('')}</section>`,
      )
      .join('');
  } else {
    body = blocks.map(one).join('\n');
  }
  return safePage(
    `<style>:root{${LOOK[dark ? 'dark' : 'light']};color-scheme:${dark ? 'dark' : 'light'}}${STYLE}</style><body>${body}</body>`,
  );
}
