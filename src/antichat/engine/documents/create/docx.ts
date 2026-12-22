/**
 * Block tree → Word file, with the `docx` library. Port of the Mac app's
 * `bridge-docx.js`: real heading styles, real lists, real tables, so the
 * file can be worked on in Word (and edited by `../edit`).
 */
import type * as Docx from 'docx';

import type {Block, Run} from './ast';

const TWIPS_PER_MM = 56.6929;
export type PaperSize = 'A4' | 'Letter';
const SIZES = {
  A4: {width: 11906, height: 16838},
  Letter: {width: 12240, height: 15840},
};
const BULLETS = ['•', '◦', '▪'];
const INK = '1F2937';
const HEADING_SIZES = [42, 30, 26, 23, 22, 22];

export async function writeDocx(
  blocks: Block[],
  options: {title: string; paper: PaperSize},
): Promise<Uint8Array> {
  const D = require('docx') as typeof Docx;
  const HEADINGS = [
    D.HeadingLevel.HEADING_1,
    D.HeadingLevel.HEADING_2,
    D.HeadingLevel.HEADING_3,
    D.HeadingLevel.HEADING_4,
    D.HeadingLevel.HEADING_5,
    D.HeadingLevel.HEADING_6,
  ];
  const size = SIZES[options.paper];
  const margin = Math.round(22 * TWIPS_PER_MM);
  const textWidth = size.width - 2 * margin;
  const children: Array<Docx.Paragraph | Docx.Table> = [];
  let lists = 0;

  const runs = (
    list: Run[],
    look: {bold?: boolean; italic?: boolean; rtl?: boolean; color?: string},
  ): Docx.ParagraphChild[] =>
    list.flatMap(run =>
      run.text.split('\n').map((text, index) => {
        const child = new D.TextRun({
          text,
          bold: run.bold || look.bold || undefined,
          italics: run.italic || look.italic || undefined,
          strike: run.strike || undefined,
          rightToLeft: look.rtl || undefined,
          break: index > 0 ? 1 : undefined,
          color: look.color,
          style: run.link ? 'Hyperlink' : undefined,
          ...(run.code
            ? {
                font: 'Courier New',
                shading: {
                  type: D.ShadingType.CLEAR,
                  color: 'auto',
                  fill: 'F2F2F2',
                },
              }
            : {}),
        });
        return run.link
          ? new D.ExternalHyperlink({link: run.link, children: [child]})
          : child;
      }),
    );

  const paragraph = (
    block: {runs: Run[]; rtl: boolean},
    look: {italic?: boolean; color?: string} = {},
    extra: Partial<Docx.IParagraphOptions> = {},
  ) =>
    new D.Paragraph({
      children: runs(block.runs, {...look, rtl: block.rtl}),
      bidirectional: block.rtl || undefined,
      spacing: {after: 140, line: 276},
      ...extra,
    });

  const add = (block: Block, depth: number, indent: number): void => {
    switch (block.type) {
      case 'heading':
        children.push(
          new D.Paragraph({
            heading: HEADINGS[Math.min(block.level, 6) - 1],
            bidirectional: block.rtl || undefined,
            keepNext: true,
            children: runs(block.runs, {rtl: block.rtl}),
          }),
        );
        break;
      case 'paragraph':
        children.push(
          paragraph(block, {}, indent ? {indent: {left: indent}} : {}),
        );
        break;
      case 'list': {
        const instance = ++lists;
        const level = Math.min(depth, 8);
        for (const item of block.items) {
          item.forEach((child, index) => {
            if (index === 0 && child.type === 'paragraph') {
              children.push(
                paragraph(
                  child,
                  {},
                  {
                    spacing: {after: 60, line: 276},
                    numbering: {
                      reference: block.ordered ? 'numbers' : 'bullets',
                      level,
                      instance,
                    },
                  },
                ),
              );
            } else {
              add(child, depth + 1, 720 * (depth + 1));
            }
          });
        }
        break;
      }
      case 'table': {
        const columns = Math.max(
          1,
          block.header.length,
          ...block.rows.map(row => row.length),
        );
        const widths = columnShares(block, columns).map(share =>
          Math.floor(share * textWidth),
        );
        const line = {
          style: D.BorderStyle.SINGLE,
          size: 4,
          color: 'D0D5DD',
        };
        const cell = (list: Run[] | undefined, c: number, head: boolean) =>
          new D.TableCell({
            width: {size: widths[c], type: D.WidthType.DXA},
            margins: {top: 70, bottom: 70, left: 110, right: 110},
            verticalAlign: D.VerticalAlign.CENTER,
            shading: head
              ? {type: D.ShadingType.CLEAR, color: 'auto', fill: 'F2F4F7'}
              : undefined,
            children: [
              new D.Paragraph({
                children: runs(list ?? [], {bold: head}),
                alignment:
                  block.align[c] === 'right'
                    ? D.AlignmentType.RIGHT
                    : block.align[c] === 'center'
                      ? D.AlignmentType.CENTER
                      : undefined,
              }),
            ],
          });
        const cells = (row: Run[][], head: boolean) =>
          Array.from({length: columns}, (_, c) => cell(row[c], c, head));
        children.push(
          new D.Table({
            width: {
              size: widths.reduce((a, b) => a + b, 0),
              type: D.WidthType.DXA,
            },
            columnWidths: widths,
            borders: {
              top: line,
              bottom: line,
              left: line,
              right: line,
              insideHorizontal: line,
              insideVertical: line,
            },
            rows: [
              new D.TableRow({
                tableHeader: true,
                cantSplit: true,
                children: cells(block.header, true),
              }),
              ...block.rows.map(
                row =>
                  new D.TableRow({
                    cantSplit: true,
                    children: cells(row, false),
                  }),
              ),
            ],
          }),
          new D.Paragraph({children: [], spacing: {after: 80}}),
        );
        break;
      }
      case 'code':
        block.text.split('\n').forEach(text =>
          children.push(
            new D.Paragraph({
              children: [new D.TextRun({text, font: 'Courier New', size: 19})],
              shading: {
                type: D.ShadingType.CLEAR,
                color: 'auto',
                fill: 'F2F2F2',
              },
              spacing: {after: 0},
              indent: indent ? {left: indent} : undefined,
            }),
          ),
        );
        children.push(new D.Paragraph({children: []}));
        break;
      case 'quote':
        block.children.forEach(child =>
          child.type === 'paragraph'
            ? children.push(
                paragraph(
                  child,
                  {italic: true, color: '595959'},
                  {
                    indent: {left: indent + 567},
                    spacing: {before: 120, after: 140},
                  },
                ),
              )
            : add(child, depth, indent + 567),
        );
        break;
      case 'rule':
        children.push(
          new D.Paragraph({
            children: [],
            border: {
              bottom: {
                style: D.BorderStyle.SINGLE,
                size: 6,
                color: 'CCCCCC',
                space: 1,
              },
            },
          }),
        );
        break;
    }
  };
  blocks.forEach(block => add(block, 0, 0));

  const levels = (ordered: boolean) =>
    Array.from({length: 9}, (_, level) => ({
      level,
      format: ordered
        ? [
            D.LevelFormat.DECIMAL,
            D.LevelFormat.LOWER_LETTER,
            D.LevelFormat.LOWER_ROMAN,
          ][level % 3]
        : D.LevelFormat.BULLET,
      text: ordered ? `%${level + 1}.` : BULLETS[level % 3],
      alignment: D.AlignmentType.LEFT,
      style: {
        paragraph: {indent: {left: 720 * (level + 1) - 260, hanging: 360}},
      },
    }));
  const heading = (index: number) => ({
    run: {size: HEADING_SIZES[index], bold: true, color: INK, font: 'Arial'},
    paragraph: {spacing: {before: index === 0 ? 120 : 280, after: 120}},
  });

  const document = new D.Document({
    creator: 'AntiChat',
    lastModifiedBy: 'AntiChat',
    title: options.title,
    styles: {
      default: {
        document: {run: {font: 'Arial', size: 22}},
        heading1: heading(0),
        heading2: heading(1),
        heading3: heading(2),
        heading4: heading(3),
        heading5: heading(4),
        heading6: heading(5),
      },
      // Some viewers (the iPhone's own) only read the Normal style, not the
      // document defaults, and fall back to a serif font.
      paragraphStyles: [
        {
          id: 'Normal',
          name: 'Normal',
          quickFormat: true,
          run: {font: 'Arial', size: 22},
        },
      ],
    },
    numbering: {
      config: [
        {reference: 'bullets', levels: levels(false)},
        {reference: 'numbers', levels: levels(true)},
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size,
            margin: {top: margin, right: margin, bottom: margin, left: margin},
          },
        },
        footers: {
          default: new D.Footer({
            children: [
              new D.Paragraph({
                alignment: D.AlignmentType.CENTER,
                children: [
                  new D.TextRun({
                    children: [D.PageNumber.CURRENT],
                    size: 18,
                    color: '8A8F98',
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });
  return new Uint8Array(await D.Packer.toArrayBuffer(document));
}

/** Columns as wide as what they hold, within reason. Shares sum to 1. */
export function columnShares(
  table: {header: Run[][]; rows: Run[][][]},
  columns: number,
): number[] {
  const longest = Array.from({length: columns}, (_, c) => {
    const lengths = [table.header, ...table.rows].map(row =>
      (row[c] ?? []).reduce((n, run) => n + run.text.length, 0),
    );
    return Math.min(44, Math.max(7, ...lengths));
  });
  const total = longest.reduce((a, b) => a + b, 0);
  return longest.map(length => length / total);
}
