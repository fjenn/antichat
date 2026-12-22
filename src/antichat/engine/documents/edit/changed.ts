/**
 * Small models often send the whole text back with one line changed. The app
 * compares it with the file and makes only that change, so nothing else is
 * touched and the look of every other paragraph stays.
 */
interface Line {
  number: number;
  text: string;
}

const MARK =
  /^\s*(?:\d+\s+(?=\[))?(?:\[[^\]]{1,12}\]\s*)?(?:#{1,6}\s+|[-*•]\s+)?/;
const bare = (text: string): string =>
  text.replace(MARK, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
const same = (a: string, b: string): boolean =>
  bare(a).toLowerCase() === bare(b).toLowerCase();

const words = (text: string): string[] =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** How much of two lines is the same, 0 to 1. */
export function alike(a: string, b: string): number {
  const one = words(a);
  const two = words(b);
  const left = [...two];
  const shared = one.filter(word => {
    const at = left.indexOf(word);
    if (at >= 0) {
      left.splice(at, 1);
    }
    return at >= 0;
  }).length;
  return (2 * shared) / Math.max(1, one.length + two.length);
}

export const linesOf = (outline: string[]): Line[] =>
  outline.flatMap(line => {
    const found =
      /^(\d+) (?:\[(?:heading \d[^\]]*|title|subtitle|bullet)\] )?(.*)$/i.exec(
        line,
      );
    return found ? [{number: Number(found[1]), text: found[2]}] : [];
  });

/** Longest run of lines both have, in order: pairs of positions. */
function kept(old: Line[], now: string[]): Array<[number, number]> {
  const table = old.map(() => new Array<number>(now.length + 1).fill(0));
  table.push(new Array<number>(now.length + 1).fill(0));
  for (let i = old.length - 1; i >= 0; i--) {
    for (let j = now.length - 1; j >= 0; j--) {
      table[i][j] = same(old[i].text, now[j])
        ? table[i + 1][j + 1] + 1
        : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const out: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < old.length && j < now.length) {
    if (same(old[i].text, now[j])) {
      out.push([i++, j++]);
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return out;
}

/**
 * The few edits that turn the file into `text`; null when it is another text
 * altogether, or when lines are missing that nobody asked to remove.
 */
export function asChanges(
  text: string,
  outline: string[],
  mayRemove: boolean,
): Array<Record<string, unknown>> | null {
  if (outline.some(line => line.startsWith('…'))) {
    return null;
  }
  const old = linesOf(outline);
  const given = text.split(/\n+/).filter(line => bare(line));
  const numbers = given.map(line => Number(/^\s*(\d+) /.exec(line)?.[1]));
  // Sent back with the outline's own numbers ("2 carrots" alone is no number).
  const numbered =
    given.length > 1 &&
    numbers.every((n, i) => n > 0 && (i === 0 || n > numbers[i - 1]));
  const now = given
    .map(line => (numbered ? line.replace(/^\s*\d+ /, '') : line))
    // A line break inside a paragraph is " / " in the outline.
    .reduce<string[]>((all, line) => {
      const joined = `${all[all.length - 1] ?? ''} / ${bare(line)}`;
      return all.length && old.some(one => same(one.text, joined))
        ? [...all.slice(0, -1), joined]
        : [...all, line];
    }, []);
  const anchors = kept(old, now);
  if (anchors.length < Math.max(1, old.length * 0.5)) {
    return null;
  }
  const edits: Array<Record<string, unknown>> = [];
  let a = 0;
  let b = 0;
  for (const [i, j] of [...anchors, [old.length, now.length]]) {
    const gone = old.slice(a, i);
    const come = now.slice(b, j);
    let at = 0;
    let after = old[a - 1]?.number ?? 0;
    for (const line of come) {
      const pair =
        gone.length === come.length
          ? at
          : gone.findIndex(
              (one, k) => k >= at && alike(one.text, bare(line)) >= 0.4,
            );
      if (pair >= 0) {
        if (pair > at && !mayRemove) {
          return null;
        }
        gone
          .slice(at, pair)
          .forEach(one =>
            edits.push({action: 'delete_paragraph', paragraph: one.number}),
          );
        edits.push({
          action: 'set_paragraph',
          paragraph: gone[pair].number,
          text: bare(line),
        });
        after = gone[pair].number;
        at = pair + 1;
      } else if (after === 0) {
        return null;
      } else {
        edits.push(
          /^\s*(?:\d+\s+)?(?:\[bullet\]|[-*•]\s)/i.test(line)
            ? {action: 'add_bullets', after, items: [bare(line)]}
            : {action: 'add_paragraph', after, text: bare(line)},
        );
      }
    }
    if (at < gone.length) {
      if (!mayRemove) {
        return null;
      }
      gone
        .slice(at)
        .forEach(one =>
          edits.push({action: 'delete_paragraph', paragraph: one.number}),
        );
    }
    a = i + 1;
    b = j + 1;
  }
  return edits.length ? edits : null;
}

/**
 * "Best wishes,\nEls, Tom and Noor" for the paragraph "Best wishes,", while
 * the next one is "Els and Tom": that one is meant as well, not a second copy.
 */
export function spread(
  paragraph: number,
  text: string,
  outline: string[],
): Array<Record<string, unknown>> | null {
  const parts = text.split(/\n+/).filter(line => bare(line));
  const old = linesOf(outline);
  const at = old.findIndex(line => line.number === paragraph);
  if (parts.length < 2 || at < 0 || old[at].text.includes(' / ')) {
    return null;
  }
  const next = old.slice(at, at + parts.length);
  return next.length === parts.length &&
    next
      .slice(1)
      .every((line, i) => alike(line.text, bare(parts[i + 1])) >= 0.5)
    ? next.map((line, i) => ({
        action: 'set_paragraph',
        paragraph: line.number,
        text: bare(parts[i]),
      }))
    : null;
}

const ONES =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const SPELLED = new RegExp(
  `(?<![\\p{L}])(?:(${TENS.join('|')})(?:[- ](${ONES.slice(1, 10).join('|')}))?|(${[...ONES].reverse().join('|')}))(?![\\p{L}])`,
  'giu',
);
/** "Eighty-nine euros" for "89 euros": the figure is still there. */
const spelled = (text: string): string[] =>
  [...text.toLowerCase().matchAll(SPELLED)].map(([, ten, one, small]) =>
    String(
      ten
        ? (TENS.indexOf(ten) + 2) * 10 + (one ? ONES.indexOf(one) : 0)
        : ONES.indexOf(small),
    ),
  );

/** Figures of the old text that the new one no longer has. */
export function lostFigures(was: string, now: string): string[] {
  const figures = (text: string) =>
    (text.match(/\d[\d.,:]*\d|\d/g) ?? []).map(
      figure => [figure, figure.replace(/\D/g, '')] as const,
    );
  const left = new Set(
    figures(now).flatMap(([, digits]) => [digits, digits.replace(/^0/, '')]),
  );
  spelled(now).forEach(figure => left.add(figure));
  // "19:30" written as "7:30 PM" is still there.
  for (const [, h, m] of now.matchAll(
    /(?<!\d)(\d{1,2})(?:[:.](\d{2}))?\s*p\.?m\b/gi,
  )) {
    left.add(`${(Number(h) % 12) + 12}${m ?? '00'}`);
  }
  return [
    ...new Set(
      figures(was)
        .filter(
          ([, digits]) =>
            !left.has(digits) && !left.has(digits.replace(/^0/, '')),
        )
        .map(([figure]) => figure),
    ),
  ];
}
