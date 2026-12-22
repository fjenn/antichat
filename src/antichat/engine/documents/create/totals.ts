/**
 * Models are bad at adding up. The sums in a table they write (an invoice, a
 * budget) are worked out here instead: as formulas in a spreadsheet, as the
 * right figures anywhere else. Only plain cases: what is not clearly a sum of
 * the rows above, or an amount times a price, stays as written.
 */
import {parseMarkdown as parse, textOf, type Block, type Run} from './ast';
import {amountOf, columnLetters, sameStyle} from './amounts';

const TOTAL =
  /(?<![\p{L}])(?:sub-?|grand |zwischen)?(?:totals?|totaal|totale|gesamt\w*|summe|suma|somme|soma|somma)(?![\p{L}])|итого|всего|合計|合计|总计|總計|小计|小計|합계|المجموع|الإجمالي/iu;
/** "Total", "Grand total (incl. tax)": over everything, not over a section. */
const PLAIN =
  /^\W*(?:the )?(?:grand |overall |final )?(?:totals?|totaal|totale|gesamt(?:summe|betrag|kosten)?|summe|suma|somme|soma|somma|итого|всего|合計|合计|总计|總計|합계|المجموع|الإجمالي)(?![\p{L}])(?:\s+(?:due|amount|cost|costs|price|general|général|geral|generale)\b)?[^\p{L}]*(?:\([^)]*\))?\W*$/iu;
/** Columns that are not added up. */
const APART =
  /(?<![\p{L}])(?:price|rate|per|unit|avg|average|percent\w*|share|balance|year|date|id|no|nr|preis|precio|prix|prezzo|preço|prijs)(?![\p{L}])|%|#/iu;
/** Not added up either when a quantity stands beside it; else it is. */
const PRICE_NAME =
  /^(?:[\p{L}]+ )?(?:price|preis|precio|prix|prezzo|preço|prijs)s?\s*(?:\([^)]{1,5}\)|[$€£¥₹])?$/iu;
/** A row that may be taken off instead of added. */
const LESS =
  /(?<![\p{L}])(?:less|minus|discount|deduct\w*|paid|deposit|credit|refund|rabatt|descuento|remise|sconto|korting|abzüglich)(?![\p{L}])/iu;
/** Money in and money out in one list: its total is a difference. */
const IN =
  /(?<![\p{L}])(?:income|revenue|sales|salary|earnings|einnahmen|gehalt|ingresos?|revenus?|entrate|receitas?|inkomsten)(?![\p{L}])/iu;
const OUT =
  /(?<![\p{L}])(?:expenses?|costs?|spending|outgoings?|rent|ausgaben|kosten|miete|gastos?|dépenses?|spese|despesas?|uitgaven|huur)(?![\p{L}])/iu;
const QUANTITY =
  /^(?:qty|quantity|units?|hours?|hrs|nights?|days?|people|pieces|pcs|amount|number|menge|anzahl|stunden|tage|cantidad|horas|quantité|heures|quantità|quantidade|aantal|uren|数量)\b/iu;
const PRICE =
  /(?<![\p{L}])(?:price|rate|cost|per|each|preis|satz|precio|tarifa|prix|tarif|prezzo|preço|prijs|tarief)(?![\p{L}])|单价|単価/iu;

const round = (n: number) => Math.round(n * 100) / 100;

interface Section {
  rows: number[];
}

export const isGrandTotal = (label: string): boolean => PLAIN.test(label);

/** A row that adds up others, by what it is called. */
export function isTotalRow(row: string[]): boolean {
  const label = row.find(cell => cell.trim())?.trim() ?? '';
  return label.length <= 40 && TOTAL.test(label);
}

/** New text for the cells that are sums; `[row][column]`, header at row 0. */
export function settle(
  rows: string[][],
  mode: 'formula' | 'figure',
): string[][] {
  const out = rows.map(row => [...row]);
  const width = Math.max(0, ...rows.map(row => row.length));
  if (rows.length < 3 || width < 2) {
    return out;
  }
  const values: Array<Array<number | null>> = rows.map(row =>
    row.map(amountOf),
  );
  const isTotal = rows.map((row, r) => r > 0 && isTotalRow(row));
  const put = (r: number, c: number, formula: string, value: number | null) => {
    if (mode === 'formula') {
      out[r][c] = formula;
    } else if (value !== null) {
      const sample =
        amountOf(rows[r][c]) !== null
          ? rows[r][c]
          : (rows.slice(1).find((row, i) => values[i + 1][c] !== null)?.[c] ??
            '');
      out[r][c] = sameStyle(value, sample);
    }
    if (value !== null) {
      values[r][c] = value;
    }
  };

  // Quantity × price = amount, when the model meant it that way.
  const header = rows[0].map(cell => cell.trim());
  const quantity = header.findIndex(name => QUANTITY.test(name));
  const price = header.findIndex(
    (name, c) => c !== quantity && PRICE.test(name) && !/total/i.test(name),
  );
  const amount = width - 1;
  if (quantity >= 0 && price >= 0 && amount > quantity && amount > price) {
    const lines = rows
      .map((_, r) => r)
      .filter(
        r =>
          r > 0 &&
          !isTotal[r] &&
          [quantity, price, amount].every(
            c => values[r][c] !== null && values[r][c] !== undefined,
          ),
      );
    const product = (r: number) =>
      round(values[r][quantity]! * values[r][price]!);
    const right = lines.filter(r => product(r) === values[r][amount]);
    if (right.length && right.length * 2 >= lines.length) {
      lines.forEach(r => {
        if (mode === 'formula' || product(r) !== values[r][amount]) {
          put(
            r,
            amount,
            `=${columnLetters(quantity + 1)}${r + 1}*${columnLetters(price + 1)}${r + 1}`,
            product(r),
          );
        }
      });
    }
  }

  for (let c = 1; c < width; c++) {
    const name = header[c] ?? '';
    if (
      APART.test(name) &&
      !/total|amount/i.test(name) &&
      !(quantity < 0 && PRICE_NAME.test(name) && !/unit|per/i.test(name))
    ) {
      continue;
    }
    const letter = columnLetters(c + 1);
    const sections: Section[] = [{rows: []}];
    for (let r = 1; r < rows.length; r++) {
      const text = (rows[r][c] ?? '').trim();
      const typed = values[r][c] ?? null;
      const formula = text.startsWith('=');
      if (!isTotal[r]) {
        if (typed !== null || formula) {
          sections[sections.length - 1].rows.push(r);
        }
        continue;
      }
      const all = sections.flatMap(section => section.rows);
      const last = sections[sections.length - 1].rows;
      sections.push({rows: []});
      // A sum over this very column, not "=D7-E7" or "=SUM(B7:D7)".
      const own = new RegExp(
        `^=\\s*SUM\\(\\s*\\$?${letter}\\$?(\\d+)\\s*:\\s*\\$?${letter}\\$?(\\d+)\\s*\\)$`,
        'i',
      ).exec(text);
      const blank = rows[r].filter(cell => cell.trim()).length === 1 && !text;
      if ((typed === null && !own && !blank) || all.length < 2) {
        continue;
      }
      const sum = (list: number[]): number | null =>
        list.every(i => typeof values[i][c] === 'number')
          ? round(list.reduce((n, i) => n + values[i][c]!, 0))
          : null;
      const plain = PLAIN.test(rows[r].find(cell => cell.trim()) ?? '');
      const choices = plain || !last.length ? [all, last] : [last, all];
      const fits =
        typed !== null &&
        choices.find(list => list.length > 1 && sum(list) === round(typed));
      const label = (i: number) => rows[i].find(cell => cell.trim()) ?? '';
      let pick = fits || choices.find(list => list.length > 1);
      if (own) {
        const from = Number(own[1]) - 1;
        const to = Number(own[2]) - 1;
        const double = isTotal.some((t, i) => t && i >= from && i <= to);
        if (!double && mode === 'formula') {
          continue;
        }
        if (!double) {
          pick = all.filter(i => i >= from && i <= to);
        }
      } else if (
        !fits &&
        // A percentage, or something taken off: not for us to judge.
        (/%/.test(text) ||
          (all.some(i => IN.test(label(i))) &&
            all.some(i => OUT.test(label(i)))) ||
          all.some(i => LESS.test(label(i)) && i !== all[0]) ||
          all.some(i => /%/.test(rows[i][c] ?? '')))
      ) {
        continue;
      }
      if (!pick?.length) {
        continue;
      }
      const value = sum(pick);
      if (mode === 'figure' && (value === null || value === typed)) {
        continue;
      }
      put(r, c, `=SUM(${ranges(pick, letter)})`, value);
    }
  }
  return out;
}

/**
 * A last row "Total" that is not what the rows above add up to: in a table
 * taken from a file, a row was read wrong, left out or written twice.
 */
export function mismatch(
  rows: string[][],
): {column: string; sum: number; total: number} | null {
  const last = rows.length - 1;
  const label = rows[last]?.find(cell => cell.trim()) ?? '';
  if (
    last < 3 ||
    !PLAIN.test(label) ||
    rows.slice(1, last).some(row => isTotalRow(row) || LESS.test(row.join(' ')))
  ) {
    return null;
  }
  const c = amountColumn(rows);
  const total = amountOf(rows[last][c] ?? '');
  const values = rows.slice(1, last).map(row => amountOf(row[c] ?? ''));
  if (
    total === null ||
    c < 1 ||
    values.some(value => value === null) ||
    (PRICE.test(rows[0][c]) && rows[0].some(name => QUANTITY.test(name.trim())))
  ) {
    return null;
  }
  const sum = round(values.reduce<number>((n, value) => n + value!, 0));
  return sum === round(total) ? null : {column: rows[0][c], sum, total};
}

/** What the last row says the whole table comes to. */
export function grandTotal(rows: string[][]): number | null {
  const last = rows[rows.length - 1] ?? [];
  return rows.length > 2 && PLAIN.test(last.find(cell => cell.trim()) ?? '')
    ? amountOf(last[amountColumn(rows)] ?? '')
    : null;
}

/**
 * A receipt prints "2 x Coffee 7.80" and means 7.80 together. Models take
 * that for the price of one. When the price column by itself comes to the
 * printed total, the prices are amounts: the app divides and fills in.
 */
function fitTo(rows: string[][], printed: number[]): string[][] {
  const header = (rows[0] ?? []).map(cell => cell.trim());
  const quantity = header.findIndex(name => QUANTITY.test(name));
  const price = header.findIndex(
    (name, c) => c !== quantity && PRICE.test(name) && !/total/i.test(name),
  );
  const amount = amountColumn(rows);
  if (
    !printed.length ||
    quantity < 0 ||
    price < 0 ||
    amount <= Math.max(price, quantity)
  ) {
    return rows;
  }
  const items = rows
    .map((_row, r) => r)
    .filter(r => r > 0 && !isTotalRow(rows[r]));
  const prices = items.map(r => amountOf(rows[r][price] ?? ''));
  const counts = items.map(r => amountOf(rows[r][quantity] ?? ''));
  if ([...prices, ...counts].some(value => value === null)) {
    return rows;
  }
  const total = round(prices.reduce<number>((n, value) => n + value!, 0));
  const each = round(
    prices.reduce<number>((n, value, i) => n + value! * counts[i]!, 0),
  );
  if (!printed.includes(total) || printed.includes(each)) {
    return rows;
  }
  const out = rows.map(row => [...row]);
  items.forEach((r, i) => {
    const sample = rows[r][price];
    const one = round(prices[i]! / (counts[i] || 1));
    out[r][amount] = sample;
    out[r][price] =
      round(one * counts[i]!) === prices[i] ? sameStyle(one, sample) : '';
  });
  rows.forEach((row, r) => {
    if (r > 0 && isTotalRow(row)) {
      out[r][quantity] = '';
      out[r][price] = '';
      out[r][amount] = sameStyle(total, rows[items[0]][price]);
    }
  });
  return out;
}

const PRINTED =
  /(?<![\p{L}]|sub[- ])(?:totals?|totaal|totale|gesamt(?:summe|betrag)?|summe|suma|somme|итого|合計|合计|总计|總計|المجموع|الإجمالي)(?:\s+(?:due|amount|to pay|general|général|geral|generale|eur|usd|gbp))?[\s:|]{0,12}((?:[$€£¥₹]\s?)?\d[\d.,]*(?:\s?[$€£¥₹])?)/giu;

/**
 * The totals a receipt or an invoice prints: "Total   15,20 €". The text
 * read from a photo is often one long line.
 */
export function totalsIn(text: string): number[] {
  return [...text.matchAll(PRINTED)]
    .map(([, amount]) => amount.replace(/[.,]$/, ''))
    .filter(amount => /[$€£¥₹]|[.,]\d{2}$/.test(amount))
    .map(amountOf)
    .filter((value): value is number => value !== null);
}

/** "Put the items in Excel": the lines that were bought, nothing else. */
const ITEMS =
  /(?<![\p{L}])(?:items?|products?|purchases|posten|positionen|artikel\p{L}*|produkte|art[ií]culos?|productos?|articles?|produits?|articoli|prodotti|ite[nm]s|produtos|producten)(?![\p{L}])|商品|项目|品目|المنتجات|товары/iu;
const EVERYTHING =
  /(?<![\p{L}])(?:everything|details?|date|alles|todo|tout|tutto|tudo)(?![\p{L}])/iu;
const SOURCE = /^\W*Source:\s.*\(p\.\s?\d+\)\W*$/i;

/** What is known about the receipt or invoice a table is taken from. */
export interface Receipt {
  /** The totals it prints. */
  totals: number[];
  /** Only what was bought is asked for, not how it was paid. */
  items: boolean;
}

export const asksForItems = (asked: string): boolean =>
  ITEMS.test(asked) && !EVERYTHING.test(asked);

/** The last column with an amount in most rows: "Paid by" may follow it. */
function amountColumn(rows: string[][]): number {
  const items = rows.slice(1).filter(row => !isTotalRow(row));
  for (let c = (rows[0]?.length ?? 0) - 1; c > 0; c--) {
    const filled = items.filter(row => amountOf(row[c] ?? '') !== null);
    if (filled.length * 2 > items.length) {
      return c;
    }
  }
  return (rows[0]?.length ?? 0) - 1;
}

/**
 * The table of a receipt without the rest of it: rows under the total and
 * columns after the amounts (the card, the Wi-Fi password).
 */
function onlyItems(rows: string[][]): string[][] {
  const at = rows.findIndex(
    (row, r) => r > 1 && PLAIN.test(row.find(cell => cell.trim()) ?? ''),
  );
  const kept =
    at < 0 ? rows : rows.filter((row, r) => r <= at || isTotalRow(row));
  const width = amountColumn(kept) + 1;
  const quantity = (rows[0] ?? []).findIndex(name =>
    QUANTITY.test(name.trim()),
  );
  return kept.map((row, r) =>
    row.slice(0, width).map((cell, c) => {
      // "2x Flat White" next to a 2.
      const count =
        r > 0 && c === 0 ? /^(\d+)\s?[x×]\s+(?=\p{L})/iu.exec(cell) : null;
      return count && row[quantity]?.trim() === count[1]
        ? cell.slice(count[0].length)
        : cell;
    }),
  );
}

/** A table as the receipt means it. */
export function likeReceipt(rows: string[][], receipt: Receipt): string[][] {
  if (!receipt.totals.length) {
    return rows;
  }
  const own = rows.filter(row => !SOURCE.test(row.join(' ').trim()));
  return filled(
    fitTo(receipt.items ? onlyItems(own) : own, receipt.totals),
    receipt.totals,
  );
}

/** A "Total" without a figure, when the rows come to what is printed. */
function filled(rows: string[][], printed: number[]): string[][] {
  const last = rows.length - 1;
  const total = rows[last] ?? [];
  const texts = total.filter(cell => cell.trim());
  const c = amountColumn(rows);
  if (last < 2 || c < 1 || texts.length !== 1 || !PLAIN.test(texts[0])) {
    return rows;
  }
  const values = rows.slice(1, last).map(row => amountOf(row[c] ?? ''));
  const sum = round(values.reduce<number>((n, value) => n + (value ?? 0), 0));
  if (values.some(value => value === null) || !printed.includes(sum)) {
    return rows;
  }
  const row = rows[0].map((_, i) => total[i] ?? '');
  row[c] = sameStyle(sum, rows[1][c]);
  return [...rows.slice(0, last), row];
}

/** "E2:E4,E6:E9" for the rows at these places. */
function ranges(list: number[], letter: string): string {
  const out: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const from = list[i];
    while (list[i + 1] === list[i] + 1) {
      i++;
    }
    out.push(
      from === list[i]
        ? `${letter}${from + 1}`
        : `${letter}${from + 1}:${letter}${list[i] + 1}`,
    );
  }
  return out.join(',');
}

/** `parseMarkdown` with the figures of its tables worked out. */
export function parseMarkdown(markdown: string): Block[] {
  return parse(markdown).map(block => {
    if (block.type !== 'table') {
      return block;
    }
    const before = [block.header, ...block.rows].map(row => row.map(textOf));
    const after = settle(before, 'figure');
    return {
      ...block,
      rows: block.rows.map((row, r) =>
        row.map((runs, c): Run[] =>
          after[r + 1][c] === before[r + 1][c]
            ? runs
            : [{...runs[0], text: after[r + 1][c]}],
        ),
      ),
    };
  });
}
