/**
 * The clean-up runs over the whole answer for every screen update, so it uses
 * searches in place of patterns. Here the patterns are the reference: the
 * result has to be the same for every text.
 */
import {looksRunaway} from '../../tools/loopGuard';
import {cleanModelOutput, findTailLoop, normalizeModelText} from '../hygiene';
import {mapOutsideCode, rememberClosed} from '../hygiene/codeSpans';

const PIECES = [
  ...['`', '``', '```', '```\n', '\n', '\n\n', ' ', '<', '>', '|', '- '],
  ...['<think>', '</think>', '<thinking>', '<|channel>thought\n', '<|im_end|>'],
  ...['--- Source 1: x ---', '(Answer in German.)', '</sources>', '<eos>'],
  ...['$20^\\circ C$', '\\(x\\)', '\\[ y \\]', '℃', 'км/ч', 'cоde', 'Привет'],
  ...['β+1', '日本語', 'é', '😀', 'the ', 'word ', 'a', '1', '...'],
];

function texts(count: number, seed: number): string[] {
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  const piece = () => PIECES[Math.floor(next() * PIECES.length)];
  return Array.from({length: count}, () => {
    let text = '';
    for (let i = Math.floor(next() * 30); i >= 0; i--) {
      text += piece();
    }
    if (next() < 0.3) {
      const unit = piece() + piece() + piece();
      text += unit.repeat(3 + Math.floor(next() * 12));
    }
    return text;
  });
}

describe('searches instead of patterns', () => {
  it('finds the same code spans', () => {
    const CODE_SPAN = /```[\s\S]*?(?:```|$)|`[^`\n]*`/g;
    for (const text of texts(3000, 1)) {
      let expected = '';
      let cursor = 0;
      for (const span of text.matchAll(CODE_SPAN)) {
        expected += `[${text.slice(cursor, span.index)}]${span[0]}`;
        cursor = span.index! + span[0].length;
      }
      expected += `[${text.slice(cursor)}]`;
      expect(mapOutsideCode(text, segment => `[${segment}]`)).toBe(expected);
    }
  });

  it('recognises the same runaway texts', () => {
    const lines = (tail: string) => {
      const kept = tail
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 3);
      const most = Math.max(
        0,
        ...kept.map(line => kept.filter(other => other === line).length),
      );
      return kept.length >= 6 && most >= Math.max(4, kept.length * 0.5);
    };
    let runaway = 0;
    for (const text of texts(1500, 2).map(item => item.repeat(3))) {
      const tail = text.slice(-1200);
      const expected =
        tail.length >= 200 && (lines(tail) || /(.{2,40}?)\1{7,}$/s.test(tail));
      runaway += expected ? 1 : 0;
      expect(looksRunaway(text)).toBe(expected);
    }
    expect(runaway).toBeGreaterThan(50);
  });

  it('cuts the same repeated tails', () => {
    const slow = (text: string) => {
      const offset = Math.max(0, text.length - 1600);
      const tail = text.slice(offset);
      for (
        let period = 6;
        period <= Math.min(240, Math.floor(tail.length / 4));
        period++
      ) {
        const unit = tail.slice(-period);
        let repeats = 1;
        while (
          (repeats + 1) * period <= tail.length &&
          tail.slice(
            tail.length - (repeats + 1) * period,
            tail.length - repeats * period,
          ) === unit
        ) {
          repeats++;
        }
        if (/[\p{L}\p{N}]/u.test(unit) && repeats >= 4) {
          return offset + tail.length - (repeats - 1) * period;
        }
      }
      return -1;
    };
    for (const text of texts(1500, 3)) {
      expect(findTailLoop(text)).toBe(slow(text));
    }
  });

  it('gives a growing answer the same text as one that arrives at once', () => {
    const answer = texts(12, 4).join(' ');
    for (let end = 0; end <= answer.length; end += 3) {
      const part = answer.slice(0, end);
      const inOrder = cleanModelOutput(part, {streaming: true});
      cleanModelOutput('something else entirely', {streaming: true});
      expect(cleanModelOutput(part, {streaming: true})).toEqual(inOrder);
    }
  });

  it('remembers closed segments only, and forgets old ones', () => {
    const calls: string[] = [];
    const upper = rememberClosed(segment => {
      calls.push(segment);
      return segment.toUpperCase();
    });
    expect(upper('first segment', true)).toBe('FIRST SEGMENT');
    expect(upper('first segment', true)).toBe('FIRST SEGMENT');
    expect(upper('first segment', false)).toBe('FIRST SEGMENT');
    expect(calls).toHaveLength(2);
    for (let i = 0; i < 200; i++) {
      upper(`another segment ${i}`, true);
    }
    upper('first segment', true);
    expect(calls.filter(call => call === 'first segment')).toHaveLength(3);
  });
});

describe('words that are also properties of every object', () => {
  it.each(['constructor', 'toString', 'valueOf', '__proto__'])(
    'shows "%s" as it was written',
    word => {
      const text = `A class has a ${word} method.`;
      expect(normalizeModelText(text)).toBe(text);
      expect(normalizeModelText(`${text} At 20 ℃.`)).toBe(`${text} At 20 °C.`);
    },
  );
});
