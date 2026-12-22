/**
 * Requests that say it all themselves: "replace Jonas with Lukas", "quantity
 * times price". The app carries them out as written; the model only had to
 * see that a file is to be changed.
 */
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const QUOTES = /^["'“”„«»‘’]+|["'“”„«»‘’.,;!]+$/g;

const SWAP = [
  /(?:^|[\s,])(?:replace|swap|substitute|remplacez?|reemplaza|sustituye|substitui|sostituisci|ersetze?|vervang)\s+(.+?)\s+(?:with|by|for|par|por|con|com|durch|door)\s+(.+)$/iu,
  /(?:^|[\s,])(?:change|rename|correct|changez?|cambia|muda|cambiare?|ändere?|wijzig|verander)\s+(.+?)\s+(?:to|into|en|a|para|in|zu|naar)\s+(.+)$/iu,
  /^\s*(.+?)\s+(?:should|must|has to)\s+be\s+(.+)$/iu,
];

/** The old words and the new, when both are plain and the old are there. */
export function swapOf(
  lines: string[],
  said: string,
): {find: string; replace: string} | null {
  const text = said.trim();
  if (/\n/.test(text)) {
    return null;
  }
  for (const pattern of SWAP) {
    const [, from, to] = pattern.exec(text) ?? [];
    if (!from || !to) {
      continue;
    }
    const find = from.replace(QUOTES, '').trim();
    const replace = to.replace(QUOTES, '').trim();
    const short = (part: string) =>
      /^[\p{L}\p{N}'’&-]+(?: [\p{Lu}\p{N}][\p{L}\p{N}'’&-]*)?$/u.test(part);
    // "Rename kiln to Small kiln": what follows is the name itself.
    const name =
      /^\s*(?:please\s+)?rename\s/i.test(text) &&
      replace.split(/\s+/).length <= 5;
    if (
      !short(find) ||
      !(short(replace) || name) ||
      /^(?:it|this|that|them|everything)$/i.test(find)
    ) {
      continue;
    }
    const found = new RegExp(
      `(?<![\\p{L}\\p{N}])${escape(find)}(?![\\p{L}\\p{N}])`,
      'iu',
    );
    const exact = lines
      .map(
        line =>
          found.exec(
            line.replace(
              /^\d+ (?:\[(?:heading \d[^\]]*|title|subtitle|bullet)\] )?/i,
              '',
            ),
          )?.[0],
      )
      .find(Boolean);
    if (exact) {
      return {find: exact, replace};
    }
  }
  return contrastOf(lines, text);
}

const CONTRAST =
  /^\s*(?:(?:no|sorry|oops)[,\s]+)?(?:(?:it['’]?s|it is|that['’]?s|that is|they are|there are)\s+)?(?:an?\s+|the\s+)?((?:[\p{L}\p{N}'’&.:-]+\s+){0,3}[\p{L}\p{N}'’&.:-]+),?\s+not\s+(?:an?\s+|the\s+)?([\p{L}\p{N}'’&.:-]+)[.!]?\s*$/iu;

const SUBJECT =
  /^(?:[\p{L}\p{N}'’&.-]+\s+){1,2}(?:does|do|is|are|was|were|has|have|costs?|gets?|teaches|starts?|ends?|leads?|runs?)\s+(?:(?:an?|the|in|on|at|from)\s+)*(?=\S)/iu;

/** "It's a summer review, not spring": "Spring review" in the file. */
function contrastOf(
  lines: string[],
  said: string,
): {find: string; replace: string} | null {
  const [, told, wrong] = CONTRAST.exec(said) ?? [];
  // "Omar does marketing, not planning": marketing, without who does it.
  const right = told?.replace(SUBJECT, '');
  if (
    !right ||
    /^(?:make|keep|use|write|do|be|change|put|set|this|i|you|we|is|but)(?![\p{L}])/iu.test(
      right,
    )
  ) {
    return null;
  }
  const words = right.split(/\s+/);
  const texts = lines.map(line =>
    line.replace(
      /^\d+ (?:\[(?:heading \d[^\]]*|title|subtitle|bullet)\] )?/i,
      '',
    ),
  );
  // With the words the two share, so that "4" is the one in "4 days".
  for (
    let kept = words.length - 1;
    kept >= (/\d/.test(wrong) ? 1 : 0);
    kept--
  ) {
    const old = [wrong, ...words.slice(words.length - kept)].join(' ');
    const found = texts.flatMap(
      line =>
        line.match(
          new RegExp(
            `(?<![\\p{L}\\p{N}])${escape(old)}(?![\\p{L}\\p{N}])`,
            'giu',
          ),
        ) ?? [],
    );
    if (found.length === 1) {
      const replace = [
        ...words.slice(0, words.length - kept),
        ...found[0].split(' ').slice(1),
      ].join(' ');
      return {
        find: found[0],
        replace: /^\p{Lu}/u.test(found[0])
          ? replace[0].toUpperCase() + replace.slice(1)
          : replace,
      };
    }
  }
  return null;
}

const TIMES = '(?:times|multiplied by|x|×|\\*|mal|por|fois|vezes|per|keer)';
const MINUS = '(?:minus|less|menos|moins|meno|min)';
const PLUS = '(?:plus|más|mais|più)';
const UP =
  /(?<![\p{L}\p{N}])(?:incl\w*|including|plus|higher|more|gross|increas\w*|inkl\w*|zzgl\w*|mehr|höher|brutto|incluid\w*|más|compris\w*|ttc|mais|inclus\w*|più|hoger|meer)(?![\p{L}\p{N}])/iu;
const DOWN =
  /(?<![\p{L}\p{N}])(?:lower|less|off|discount\w*|cheaper|reduc\w*|minus|weniger|niedriger|günstiger|rabatt|abzüglich|menos|descuento|moins|remise|menor|desconto|meno|sconto|lager|minder|korting)(?![\p{L}\p{N}])/iu;

const HALF =
  /(?<![\p{L}\p{N}])(?:half|hälfte|mitad|moitié|metade|metà|helft)(?![\p{L}\p{N}])/iu;
const TWICE =
  /(?<![\p{L}\p{N}])(?:twice|double|doppelte?|doble|dobro|doppio|dubbele?)(?![\p{L}\p{N}])/iu;

/** The formula a request spells out, with the sheet's own headers. */
export function formulaOf(headers: string[], said: string): string | null {
  const names = headers
    .filter(name => name.trim().length > 1)
    .sort((a, b) => b.length - a.length);
  const any = `(${names.map(escape).join('|')})`;
  if (!names.length) {
    return null;
  }
  const head = (name: string) =>
    names.find(one => one.toLowerCase() === name.toLowerCase())!;
  const article = '(?:(?:the|der|die|das|el|la|le|o|a|il|de|het)\\s+)?';
  for (const [word, sign] of [
    [TIMES, '*'],
    [MINUS, '-'],
    [PLUS, '+'],
  ]) {
    const found = new RegExp(
      `(?<![\\p{L}\\p{N}])${any}s?\\s*${word}\\s*${article}${any}(?![\\p{L}\\p{N}])`,
      'iu',
    ).exec(said);
    if (found) {
      return `={${head(found[1])}}${sign}{${head(found[2])}}`;
    }
  }
  const share = HALF.test(said) ? 0.5 : TWICE.test(said) ? 2 : null;
  const percents = [
    ...said.matchAll(/(\d{1,2}(?:[.,]\d+)?)\s*(?:%|percent)/gi),
  ];
  const of = names.filter(name =>
    new RegExp(
      `(?<![\\p{L}\\p{N}])${escape(name)}s?(?![\\p{L}\\p{N}])`,
      'iu',
    ).test(said),
  );
  if (share && !percents.length && of.length === 1) {
    return `={${of[0]}}*${share}`;
  }
  if (percents.length !== 1 || of.length !== 1) {
    return null;
  }
  const part = Number(percents[0][1].replace(',', '.')) / 100;
  // "10% of the amount" is that part of it, whatever else is said.
  const plain =
    /(?:%|percent)\s+(?:of|von|vom|de|del|do|da|du|di|van)(?![\p{L}\p{N}])/iu.test(
      said,
    );
  const up = !plain && UP.test(said);
  const down = !plain && DOWN.test(said);
  if (up && down) {
    return null;
  }
  const factor = Number(
    (up ? 1 + part : down ? 1 - part : part).toPrecision(8),
  );
  return `={${of[0]}}*${factor}`;
}
