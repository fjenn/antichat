/**
 * Whole-word matching without building a regex per word.
 *
 * Hermes compiles a regex literal when the app is built, but `new RegExp`
 * at run time: with `\p{L}` and the flags `iu` that takes about half a
 * millisecond on a desktop and several times that on a phone. A plain
 * search first rules out nearly every word; the regex keeps the last say.
 */

const PLAIN = /^[\x20-\x7e]*$/;

let lastText = '';
let lastFolded = '';

/** Lower case, plus the one letter `iu` treats as an ASCII one besides. */
export function fold(text: string): string {
  if (text !== lastText) {
    lastFolded = text.toLowerCase().replace(/\u017f/g, 's');
    lastText = text;
  }
  return lastFolded;
}

/** False only when a case-insensitive regex for `word` cannot match. */
export function mayContain(folded: string, word: string): boolean {
  return !PLAIN.test(word) || folded.includes(word.toLowerCase());
}

const MAX_CACHED = 400;
const cache = new Map<string, RegExp>();

/** `new RegExp(source, flags)`, built once. With `g`, set `lastIndex` first. */
export function wordRegex(source: string, flags: string = 'iu'): RegExp {
  const key = `${flags}/${source}`;
  let regex = cache.get(key);
  if (!regex) {
    regex = new RegExp(source, flags);
    if (cache.size >= MAX_CACHED) {
      cache.clear();
    }
    cache.set(key, regex);
  }
  return regex;
}

/**
 * The longest run of plain characters every match of a regex fragment must
 * contain; '' when that cannot be told (alternatives, groups, classes).
 */
export function requiredText(fragment: string): string {
  let best = '';
  let run = '';
  const end = () => {
    if (run.length > best.length) {
      best = run;
    }
    run = '';
  };
  for (let i = 0; i < fragment.length; i++) {
    const char = fragment[i];
    if (char === '|') {
      return '';
    }
    if (char === '\\') {
      end();
      if (/[pPuxkc]/.test(fragment[i + 1] ?? '')) {
        return '';
      }
      i++;
    } else if (char === '[' || char === '(') {
      end();
      let depth = 0;
      let inClass = false;
      for (; i < fragment.length; i++) {
        const c = fragment[i];
        if (c === '\\') {
          i++;
        } else if (inClass) {
          inClass = c !== ']';
        } else if (c === '[') {
          inClass = true;
        } else if (c === '(') {
          depth++;
        } else if (c === ')') {
          depth--;
        }
        if (depth === 0 && !inClass) {
          break;
        }
      }
    } else if (char === '?' || char === '*' || char === '{') {
      run = run.slice(0, -1);
      end();
      if (char === '{') {
        i = fragment.indexOf('}', i);
        if (i < 0) {
          return '';
        }
      }
    } else if (/[\w '&-]/.test(char)) {
      run += char;
    } else {
      end();
    }
  }
  end();
  return best;
}
