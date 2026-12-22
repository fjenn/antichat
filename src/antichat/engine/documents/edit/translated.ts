/**
 * "Translate the slides into Dutch": small models mix up which line goes on
 * which slide. The app knows the lines, so it only takes the words.
 */
import {UnsureError} from './unsure';

export interface Slide {
  number: number;
  title: string;
  points: string[];
}

interface Line {
  slide: number;
  text: string;
  title: boolean;
}

const linesIn = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value])
    .flatMap(one => String(one ?? '').split(/\n|\\n/))
    .map(line =>
      line
        .replace(/^\s*\[?slide \d+\s*[:\]-]?\s*/i, '')
        .replace(/^\s*(?:#+|[-*•])\s+/, '')
        .trim(),
    )
    .filter(Boolean);

const same = (one: string, other: string) =>
  one.trim().toLowerCase() === other.trim().toLowerCase();

export function translatedDeck(
  edits: unknown[],
  slides: Slide[],
  sure: boolean,
): unknown[] | null {
  const old: Line[] = slides.flatMap(slide =>
    [
      {slide: slide.number, text: slide.title, title: true},
      ...slide.points.map(text => ({
        slide: slide.number,
        text,
        title: false,
      })),
    ].filter(line => line.text.trim()),
  );
  const raws = edits.map(edit => (edit ?? {}) as Record<string, unknown>);
  const put = (line: Line, text: string) =>
    line.title
      ? {action: 'set_title', slide: line.slide, text}
      : {
          action: 'replace_text',
          slide: line.slide,
          find: line.text,
          replace: text,
        };

  // Line for line: each old line with its new words.
  const single = raws.map(raw => {
    const find = linesIn(raw.find);
    const text = linesIn(raw.replace ?? raw.text ?? raw.title);
    const at = Number(raw.slide);
    const line =
      find.length === 1
        ? (old.find(
            one => same(one.text, find[0]) && (!at || one.slide === at),
          ) ?? old.find(one => same(one.text, find[0])))
        : /^set_?title$/i.test(String(raw.action ?? raw.op ?? ''))
          ? old.find(one => one.title && one.slide === at)
          : undefined;
    return line && text.length === 1 ? {line, text: text[0]} : null;
  });
  if (single.length && single.every(Boolean)) {
    const left = old.filter(line => !single.some(one => one!.line === line));
    if (!left.length || sure) {
      return single.map(one => put(one!.line, one!.text));
    }
    // Names and figures alone need no translation.
    if (left.every(line => !/\p{L}{3}/u.test(line.text))) {
      return single.map(one => put(one!.line, one!.text));
    }
  }

  const now = raws.flatMap(raw => [
    ...linesIn(raw.title ?? raw.heading),
    ...linesIn(raw.bullets ?? raw.items ?? raw.points),
    ...linesIn(raw.replace ?? raw.text ?? raw.content),
  ]);
  if (now.length === old.length && single.some(one => !one)) {
    return old.map((line, i) => put(line, now[i]));
  }
  // Never half of it: the other lines would be gone.
  if (sure && now.length >= old.length * 0.75) {
    return null;
  }
  throw new UnsureError(
    `translate every line of the presentation, and only once. Send one edit: {"action":"rewrite","text":"..."} with exactly these ${old.length} lines translated, in this order, one per line:\n${old.map(line => line.text).join('\n')}`,
  );
}
