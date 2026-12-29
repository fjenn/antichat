import {EXTRA_TERMS, FRESH_TERMS, STABLE_GUARDS} from '../search/freshTerms';
import {fold, mayContain, requiredText, wordRegex} from '../wordMatch';

describe('word matching', () => {
  it('never rules out a word its regex would find', () => {
    const texts = ['A KIſS', 'Kelvin \u212a', 'STRASSE', 'Größe', 'c++ code'];
    for (const word of ['kiss', 'k', 'strasse', 'größe', 'c\\+\\+']) {
      for (const text of texts) {
        if (wordRegex(word).test(text)) {
          expect(mayContain(fold(text), word.replace(/\\/g, ''))).toBe(true);
        }
      }
    }
    expect(mayContain(fold('The tides'), 'weather')).toBe(false);
  });

  it.each([
    ['headlines?', 'headline'],
    ['results? of the', ' of the'],
    ['this (week|month)', 'this '],
    ['who won', 'who won'],
    ['a|b', ''],
    ['(?:one|two) more', ' more'],
    ['\\d{4} prices?', ' price'],
    ['x{2}yz', 'yz'],
    ['[|)]tail', 'tail'],
    ['\\u0041bc', ''],
  ])('knows what %s must contain', (fragment, text) => {
    expect(requiredText(fragment)).toBe(text);
  });

  it('finds a plain text in nearly every term of the search lists', () => {
    const terms = [
      ...Object.values(FRESH_TERMS).flat(),
      ...EXTRA_TERMS,
      ...STABLE_GUARDS,
    ];
    const without = terms.filter(term => requiredText(term).length < 3);
    expect(without.length).toBeLessThan(terms.length * 0.15);
    // Every term is still a valid regex: a broken one would match nothing.
    terms.forEach(term => expect(() => wordRegex(term)).not.toThrow());
  });

  it('keeps flags apart in the cache', () => {
    expect(wordRegex('tide').flags).toBe('iu');
    expect(wordRegex('tide', 'giu').flags).toBe('giu');
    expect(wordRegex('tide')).toBe(wordRegex('tide'));
  });
});
