/** Block tree → a print page. The phone's own layout turns it into the PDF. */
import type {Block, Run} from './ast';

export const escape = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function inline(runs: Run[]): string {
  return runs
    .map(run => {
      let html = escape(run.text).replace(/\n/g, '<br/>');
      if (run.code) {
        html = `<code>${html}</code>`;
      }
      if (run.bold) {
        html = `<b>${html}</b>`;
      }
      if (run.italic) {
        html = `<i>${html}</i>`;
      }
      if (run.strike) {
        html = `<s>${html}</s>`;
      }
      return run.link ? `<a href="${escape(run.link)}">${html}</a>` : html;
    })
    .join('');
}

const dir = (rtl: boolean) => (rtl ? ' dir="rtl"' : '');

export function blockHtml(block: Block): string {
  switch (block.type) {
    case 'heading': {
      const tag = `h${Math.min(block.level, 6)}`;
      return `<${tag}${dir(block.rtl)}>${inline(block.runs)}</${tag}>`;
    }
    case 'paragraph':
      return `<p${dir(block.rtl)}>${inline(block.runs)}</p>`;
    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul';
      const first = block.items[0]?.[0];
      const rtl = first?.type === 'paragraph' && first.rtl;
      return `<${tag}${dir(rtl)}${block.ordered && block.start !== 1 ? ` start="${block.start}"` : ''}>${block.items
        .map(
          item =>
            `<li>${item
              .map((child, i) =>
                i === 0 && child.type === 'paragraph'
                  ? inline(child.runs)
                  : blockHtml(child),
              )
              .join('')}</li>`,
        )
        .join('')}</${tag}>`;
    }
    case 'table': {
      const cell = (tag: string, runs: Run[], c: number) =>
        `<${tag}${block.align[c] ? ` style="text-align:${block.align[c]}"` : ''}>${inline(runs)}</${tag}>`;
      return `<table><thead><tr>${block.header
        .map((runs, c) => cell('th', runs, c))
        .join('')}</tr></thead><tbody>${block.rows
        .map(
          row =>
            `<tr>${row.map((runs, c) => cell('td', runs, c)).join('')}</tr>`,
        )
        .join('')}</tbody></table>`;
    }
    case 'code':
      return `<pre>${escape(block.text)}</pre>`;
    case 'quote':
      return `<blockquote>${block.children.map(blockHtml).join('')}</blockquote>`;
    case 'rule':
      return '<hr/>';
  }
}

export function pageHtml(blocks: Block[], title: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width"/><title>${escape(title)}</title><style>
*{box-sizing:border-box}
body{margin:0;font:11pt/1.5 -apple-system,"Helvetica Neue",Roboto,"Noto Sans",Arial,sans-serif;color:#1f2937;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font-size:21pt;line-height:1.2;margin:0 0 10pt;color:#111827}
h2{font-size:15pt;line-height:1.25;margin:18pt 0 6pt;color:#111827}
h3{font-size:12.5pt;margin:14pt 0 4pt;color:#111827}
h4,h5,h6{font-size:11pt;margin:12pt 0 4pt;color:#111827}
h1,h2,h3,h4,h5,h6{break-after:avoid;page-break-after:avoid}
p{margin:0 0 8pt;orphans:2;widows:2}
ul,ol{margin:0 0 8pt;padding-inline-start:20pt}
li{margin:0 0 3pt}
table{width:100%;border-collapse:collapse;margin:4pt 0 12pt;font-size:10pt}
th,td{border:.75pt solid #d0d5dd;padding:5pt 7pt;text-align:start;vertical-align:top;overflow-wrap:anywhere}
th{background:#f2f4f7;font-weight:600}
tr{break-inside:avoid;page-break-inside:avoid}
thead{display:table-header-group}
pre{background:#f5f5f5;border-radius:4pt;padding:8pt;font:9pt/1.45 Menlo,"Roboto Mono",monospace;white-space:pre-wrap;overflow-wrap:anywhere}
code{font-family:Menlo,"Roboto Mono",monospace;font-size:.9em;background:#f2f2f2}
blockquote{margin:0 0 8pt;padding-inline-start:10pt;border-inline-start:2.5pt solid #d0d5dd;color:#4b5563}
hr{border:0;border-top:.75pt solid #d0d5dd;margin:12pt 0}
a{color:#1d4ed8;text-decoration:none}
</style></head><body>${blocks.map(blockHtml).join('\n')}</body></html>`;
}

/** The same text as a page for a screen: what a plain text becomes. */
export function webPage(blocks: Block[], title: string): string {
  const [first, ...rest] = blocks;
  const head = first?.type === 'heading' ? first : null;
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
*{box-sizing:border-box}
body{margin:0;font:18px/1.65 -apple-system,"Segoe UI",Roboto,"Noto Sans",Arial,sans-serif;color:#1f2937;background:#f6f7f9}
header{background:linear-gradient(135deg,#1e3a8a,#3b82f6);color:#fff;padding:56px 20px 48px}
header h1{color:#fff;max-width:720px;margin:0 auto;font-size:clamp(28px,7vw,44px);line-height:1.15}
main{max-width:760px;margin:0 auto;padding:28px 20px 56px}
h1,h2,h3,h4{line-height:1.25;color:#111827}
h2{font-size:25px;margin:36px 0 10px}
h3{font-size:20px;margin:26px 0 8px}
p{margin:0 0 14px}
ul,ol{margin:0 0 16px;padding-inline-start:24px}
li{margin:0 0 6px}
table{width:100%;border-collapse:collapse;margin:8px 0 20px;background:#fff}
th,td{border:1px solid #dfe3ea;padding:10px 12px;text-align:start}
th{background:#eef2f8}
blockquote{margin:0 0 16px;padding:12px 16px;border-inline-start:4px solid #3b82f6;background:#fff}
pre{background:#111827;color:#f3f4f6;border-radius:8px;padding:14px;overflow-x:auto}
hr{border:0;border-top:1px solid #dfe3ea;margin:28px 0}
a{color:#1d4ed8}
</style>
</head>
<body>
${head ? `<header>${blockHtml({...head, level: 1})}</header>\n` : ''}<main>
${(head ? rest : blocks).map(blockHtml).join('\n')}
</main>
</body>
</html>
`;
}
