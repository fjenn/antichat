// Ported from Private Mind (software-mansion-labs/private-mind@7d7bc34, MIT, © Software Mansion): utils/normalizeModelText.ts.
// Local changes: imports, formatting, and two shortcuts with the same result
// (`FOLDABLE`, the script table), because this runs over the whole answer
// while it streams.
type Script = 'latin' | 'cjk' | 'arabic' | 'cyrillic' | 'other';

const CJK = /[぀-ヿ㐀-䶿一-鿿가-힯]/;
const ARABIC = /[؀-ۿݐ-ݿ]/;
const CYRILLIC = /[Ѐ-ӿ]/;
const LATIN = /[a-zÀ-ɏ]/i;

const FULLWIDTH_START = 0xff01;
const FULLWIDTH_END = 0xff5e;
const FULLWIDTH_TO_ASCII_OFFSET = 0xfee0;

const COMPATIBILITY_FORMS = /[！-～㌀-㏿℀-⅏⅐-↏]/g;

const canNormalize = (() => {
  try {
    return 'Ａ'.normalize('NFKC') === 'A';
  } catch {
    return false;
  }
})();

const HOMOGLYPHS: Record<string, string> = {
  а: 'a',
  в: 'b',
  е: 'e',
  к: 'k',
  м: 'm',
  н: 'h',
  о: 'o',
  р: 'p',
  с: 'c',
  т: 't',
  у: 'y',
  х: 'x',
  і: 'i',
  ј: 'j',
  ѕ: 's',
  А: 'A',
  В: 'B',
  Е: 'E',
  К: 'K',
  М: 'M',
  Н: 'H',
  О: 'O',
  Р: 'P',
  С: 'C',
  Т: 'T',
  У: 'Y',
  Х: 'X',
  І: 'I',
  Ј: 'J',
  Ѕ: 'S',
  α: 'a',
  β: 'B',
  ε: 'e',
  ι: 'i',
  κ: 'k',
  ν: 'v',
  ο: 'o',
  ρ: 'p',
  τ: 't',
  υ: 'u',
  χ: 'x',
  Α: 'A',
  Β: 'B',
  Ε: 'E',
  Ζ: 'Z',
  Η: 'H',
  Ι: 'I',
  Κ: 'K',
  Μ: 'M',
  Ν: 'N',
  Ο: 'O',
  Ρ: 'P',
  Τ: 'T',
  Υ: 'Y',
  Χ: 'X',
};

/** Script of each UTF-16 unit, filled in from the patterns when first seen. */
const UNSEEN = 0;
const NO_SCRIPT = 1;
const SCRIPTS = [CJK, ARABIC, CYRILLIC, LATIN];
const scriptOf = new Uint8Array(0x10000);

const scriptIndex = (code: number): number => {
  const char = String.fromCharCode(code);
  const found = SCRIPTS.findIndex(pattern => pattern.test(char));
  return (scriptOf[code] = found === -1 ? NO_SCRIPT : found + 2);
};

export const detectDominantScript = (text: string): Script => {
  const counts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const known = scriptOf[code]!;
    counts[known === UNSEEN ? scriptIndex(code) : known]! += 1;
  }
  const [, , cjk, arabic, cyrillic, latin] = counts as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const max = Math.max(cjk, arabic, cyrillic, latin);
  if (max === 0) return 'other';
  if (max === cjk) return 'cjk';
  if (max === arabic) return 'arabic';
  if (max === cyrillic) return 'cyrillic';
  return 'latin';
};

const foldFullwidth = (text: string): string =>
  text.replace(/[！-～]/g, char => {
    const code = char.charCodeAt(0);
    return code >= FULLWIDTH_START && code <= FULLWIDTH_END
      ? String.fromCharCode(code - FULLWIDTH_TO_ASCII_OFFSET)
      : char;
  });

const DIVISION_SLASH = /∕/g;

const foldCompatibilityForms = (text: string): string =>
  canNormalize
    ? text
        .replace(COMPATIBILITY_FORMS, char => char.normalize('NFKC'))
        .replace(DIVISION_SLASH, '/')
    : foldFullwidth(text);

const WORD_CHAR = /[^\s.,;:!?()[\]{}"'«»„”—–-]/;

const LETTER = /\p{L}/u;

const UNIT_FORMS: Record<string, string> = {
  'км/ч': 'km/h',
  'км/год': 'km/h',
  'м/с': 'm/s',
  км: 'km',
  кг: 'kg',
  мм: 'mm',
  см: 'cm',
  мл: 'ml',
};

const LATEX_DEGREES =
  /\$(-?\d+(?:[.,]\d+)?)\s*(?:\^\s*(?:\{\s*)?\\circ(?:\s*\})?|°)\s*(?:\\text\s*\{\s*([CF])\s*\}|\\mathrm\s*\{\s*([CF])\s*\}|([CF]))?\s*\$/g;

const foldLatexDegrees = (text: string): string =>
  text.replace(
    LATEX_DEGREES,
    (_, value, a, b, c) => `${value}°${a ?? b ?? c ?? ''}`,
  );

const foldHomoglyphWord = (word: string): string => {
  let latin = 0;
  let foldable = 0;
  let otherLetter = 0;
  let nonLetter = 0;
  for (const char of word) {
    if (LATIN.test(char)) latin += 1;
    else if (HOMOGLYPHS[char]) foldable += 1;
    else if (LETTER.test(char)) otherLetter += 1;
    else nonLetter += 1;
  }
  if (foldable === 0 || otherLetter > 0) return word;
  const mixedScript = latin > 0;
  const markedAsSymbol = latin === 0 && nonLetter > 0;
  if (!mixedScript && !markedAsSymbol) return word;
  return [...word].map(char => HOMOGLYPHS[char] ?? char).join('');
};

const LOOK_ALIKES = Object.keys(HOMOGLYPHS).join('');
const LOOK_ALIKE = new RegExp(`[${LOOK_ALIKES}]`, 'g');

/**
 * Units and look-alike letters. Only a word with a look-alike in it can
 * change (every unit spelling has one), so the search is for those.
 */
const foldWords = (text: string): string => {
  let out = '';
  let cursor = 0;
  LOOK_ALIKE.lastIndex = 0;
  for (
    let found = LOOK_ALIKE.exec(text);
    found;
    found = LOOK_ALIKE.exec(text)
  ) {
    let start = found.index;
    while (start > cursor && WORD_CHAR.test(text.charAt(start - 1))) start -= 1;
    let end = found.index + 1;
    while (end < text.length && WORD_CHAR.test(text.charAt(end))) end += 1;
    const word = text.slice(start, end);
    out +=
      text.slice(cursor, start) + (UNIT_FORMS[word] ?? foldHomoglyphWord(word));
    cursor = end;
    LOOK_ALIKE.lastIndex = end;
  }
  return cursor === 0 ? text : out + text.slice(cursor);
};

/**
 * Every rule below needs one of these: a compatibility form, a letter that
 * looks Latin (all the unit spellings have one) or a `$`. Most answers have
 * none of them.
 */
const FOLDABLE = new RegExp(`[$∕！-～㌀-㏿℀-⅏⅐-↏${LOOK_ALIKES}]`);

/** The last text without any: while it grows, only the new end is read. */
let plain = '';

export const isPlainText = (text: string): boolean => {
  const from = text.startsWith(plain) ? plain.length : 0;
  if (FOLDABLE.test(from === 0 ? text : text.slice(from))) return false;
  plain = text;
  return true;
};

export const normalizeModelText = (text: string): string => {
  if (!text || !FOLDABLE.test(text)) return text;
  const script = detectDominantScript(text);

  if (script === 'cjk') return text;

  const folded = foldLatexDegrees(foldCompatibilityForms(text));
  if (script !== 'latin') return folded;
  return foldWords(folded);
};
