/** Deterministic answers with the markdown a phone model really writes. */
const WORDS =
  'the a model runs on your phone so nothing leaves it and each answer is written one piece at a time which keeps memory use low while the screen stays smooth because only new text is drawn when it arrives from local engine data people often ask why this matters for speed battery privacy reading long texts'.split(
    ' ',
  );

function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

function sentence(next: () => number): string {
  const words: string[] = [];
  const length = 7 + Math.floor(next() * 12);
  for (let i = 0; i < length; i++) {
    const word = WORDS[Math.floor(next() * WORDS.length)];
    words.push(next() < 0.04 ? `**${word}**` : word);
  }
  const text = words.join(' ');
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

/** What the shortcuts do not cover: maths, Greek letters, `<`, units. */
const RICH = [
  'For $a < b$ the angle α stays below 90 °, so \\(x^2 + y^2\\) is ≤ 4.',
  'The price is $20 at $18^\\circ C$ and 3 ℃ less in the shade.',
  'Use `<div class="box">` or <b>bold</b> when x < 3 and y > 4.',
];

export function answer(chars: number, seed = 7, rich = false): string {
  const next = random(seed);
  const parts: string[] = [];
  let length = 0;
  let section = 0;
  while (length < chars) {
    section += 1;
    const block = [
      `## Part ${section}`,
      Array.from({length: 4}, () => sentence(next)).join(' '),
      Array.from({length: 4}, () => `- ${sentence(next)}`).join('\n'),
      section % 3 === 0
        ? '```ts\nconst total = items.reduce((sum, item) => sum + item.price, 0);\nif (total > limit) {\n  return `Too much: ${total}`;\n}\n```'
        : `It takes about ${section * 12} km/h at 20 °C, see \`speed()\` for more.`,
      section % 4 === 0
        ? '| Name | Size | Speed |\n|---|---|---|\n| Small | 1.2 GB | 38 tok/s |\n| Large | 4.7 GB | 11 tok/s |'
        : sentence(next),
      ...(rich ? [RICH[section % 3]] : []),
    ].join('\n\n');
    parts.push(block);
    length += block.length + 2;
  }
  return parts.join('\n\n').slice(0, chars);
}

/** Cut the way a tokenizer does: a word piece of about four characters. */
export function tokens(text: string): string[] {
  return text.match(/\s?[\p{L}\p{N}]{1,6}|\s+|[^\s\p{L}\p{N}]{1,3}/gu) ?? [];
}
