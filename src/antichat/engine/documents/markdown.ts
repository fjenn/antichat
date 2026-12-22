/** An Office file as Markdown: what a conversion to another format starts from. */
import {DocxEditor, paragraphText} from './edit/docx';
import type {Format} from './edit/normalize';
import {OfficePackage, all, isEl, kids, type XEl} from './edit/package';
import {PptxEditor} from './edit/pptx';
import {XlsxEditor} from './edit/xlsx';

const cellText = (text: string): string =>
  text.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();

function table(rows: string[][]): string {
  const width = Math.max(0, ...rows.map(row => row.length));
  if (!width) {
    return '';
  }
  const line = (cells: string[]) =>
    `| ${Array.from({length: width}, (_, i) => cellText(cells[i] ?? '')).join(' | ')} |`;
  return [
    line(rows[0]),
    `|${' --- |'.repeat(width)}`,
    ...rows.slice(1).map(line),
  ].join('\n');
}

const on = (run: XEl, name: string): boolean => {
  const properties = kids(run, 'rPr')[0];
  const mark = properties && kids(properties, name)[0];
  return (
    !!mark &&
    !/^(?:0|false|off)$/.test(
      mark.getAttribute('w:val') ?? mark.getAttribute('val') ?? '',
    )
  );
};

/** A paragraph's text with its bold and italic words marked. */
function markedText(paragraph: XEl): string {
  const plain = paragraphText(paragraph);
  const parts: Array<{text: string; mark: string}> = [];
  for (const run of all(paragraph, 'r')) {
    const text = paragraphText(run);
    const mark = `${on(run, 'b') ? '**' : ''}${on(run, 'i') ? '*' : ''}`;
    const last = parts[parts.length - 1];
    if (last && last.mark === mark) {
      last.text += text;
    } else if (text) {
      parts.push({text, mark});
    }
  }
  // Text outside plain runs (tracked changes, fields): keep it all, unmarked.
  if (parts.map(part => part.text).join('') !== plain) {
    return plain;
  }
  return parts
    .map(({text, mark}) =>
      !mark || text.includes('*')
        ? text
        : text
            .split('\n')
            .map(line =>
              line.replace(/^(\s*)(.*?)(\s*)$/, (_, a, core, b) =>
                core ? `${a}${mark}${core}${mark}${b}` : line,
              ),
            )
            .join('\n'),
    )
    .join('');
}

function docx(pkg: OfficePackage): string {
  const editor = new DocxEditor(pkg);
  const body = all(pkg.read('word/document.xml').documentElement, 'body')[0];
  const out: string[] = [];
  const walk = (parent: XEl): void => {
    for (let node = parent.firstChild; node; node = node.nextSibling) {
      if (!isEl(node as never)) {
        continue;
      }
      const el = node as unknown as XEl;
      if (el.localName === 'p') {
        const text = paragraphText(el).trim();
        if (!text) {
          continue;
        }
        if (editor.isHeading(el)) {
          const style = editor.styleName(el);
          const level = /title/i.test(style)
            ? 1
            : Number(/(\d)/.exec(style)?.[1] ?? 2);
          out.push(`${'#'.repeat(Math.min(6, level))} ${text}`);
        } else if (editor.isList(el)) {
          const last = out[out.length - 1];
          const item = markedText(el).trim();
          if (last?.startsWith('- ')) {
            out[out.length - 1] = `${last}\n- ${item}`;
          } else {
            out.push(`- ${item}`);
          }
        } else {
          out.push(markedText(el).trim().replace(/\n/g, '  \n'));
        }
      } else if (el.localName === 'tbl') {
        out.push(
          table(
            kids(el, 'tr').map(row =>
              kids(row, 'tc').map(cell =>
                all(cell, 'p').map(paragraphText).join(' '),
              ),
            ),
          ),
        );
      } else if (el.localName === 'sdt' || el.localName === 'sdtContent') {
        walk(el);
      }
    }
  };
  if (body) {
    walk(body);
  }
  return out.filter(Boolean).join('\n\n');
}

/** Every sheet as rows of what its cells show. */
export function xlsxRows(
  pkg: OfficePackage,
): Array<{name: string; rows: string[][]}> {
  const editor = new XlsxEditor(pkg);
  return editor.sheets().map(sheet => ({
    name: sheet.name,
    rows: all(pkg.read(sheet.path).documentElement, 'row').map(row => {
      const cells: string[] = [];
      kids(row, 'c').forEach(cell => {
        const letters = /^[A-Z]+/.exec(cell.getAttribute('r') ?? '')?.[0];
        const column = letters
          ? [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
          : cells.length;
        cells[column] = editor.shown(cell);
      });
      return Array.from(cells, cell => cell ?? '');
    }),
  }));
}

function xlsx(pkg: OfficePackage): string {
  const sheets = xlsxRows(pkg);
  return sheets
    .map(({name, rows}) => {
      // A formula that has not been worked out yet shows nothing, as in Excel.
      const shown = rows.map(row =>
        row.map(cell => (/^=[A-Z_(]/.test(cell) ? '' : cell)),
      );
      const body = table(shown.filter(row => row.some(cell => cell !== '')));
      return body && sheets.length > 1 ? `## ${name}\n\n${body}` : body;
    })
    .filter(Boolean)
    .join('\n\n');
}

function pptx(pkg: OfficePackage): string {
  const editor = new PptxEditor(pkg);
  return editor
    .slides()
    .map((path, index) => {
      const root = pkg.read(path).documentElement as unknown as XEl;
      const tables = all(root, 'tbl').map(tbl =>
        table(
          kids(tbl, 'tr').map(row =>
            kids(row, 'tc').map(cell => cell.textContent ?? ''),
          ),
        ),
      );
      return [
        `## ${editor.titleText(path) || `Slide ${index + 1}`}`,
        editor
          .bodyLines(path)
          .map(line => `- ${line}`)
          .join('\n'),
        ...tables,
      ]
        .filter(Boolean)
        .join('\n\n');
    })
    .join('\n\n');
}

export function officeMarkdown(bytes: Uint8Array, format: Format): string {
  const pkg = OfficePackage.open(bytes);
  return format === 'docx'
    ? docx(pkg)
    : format === 'xlsx'
      ? xlsx(pkg)
      : pptx(pkg);
}

/** Text read from PDF pages: lines broken by the page width are rejoined. */
export function plainMarkdown(pages: string[]): string {
  return pages
    .map(page =>
      page
        .split(/\n{2,}/)
        .map(block => {
          const lines = block.split('\n').map(line => line.trim());
          const long = Math.max(...lines.map(line => line.length));
          return lines.reduce((text, line, i) => {
            if (!i) {
              return line;
            }
            const before = lines[i - 1];
            const list = /^(?:[-•*▪◦–]|\(?\d{1,3}[.)])\s/.test(line);
            const wrapped =
              before.length > long * 0.7 &&
              long > 40 &&
              !list &&
              !/[.:!?]$/.test(before);
            return wrapped
              ? before.endsWith('-') && /^\p{Ll}/u.test(line)
                ? text.slice(0, -1) + line
                : `${text} ${line}`
              : `${text}${list ? '\n' : '  \n'}${line}`;
          }, '');
        })
        .join('\n\n')
        .replace(/^[•▪◦]\s*/gm, '- '),
    )
    .filter(page => page.trim())
    .join('\n\n');
}
