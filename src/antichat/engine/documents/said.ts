/**
 * The sentence the app has ready for what a tool did. Small models claim to
 * have ticked boxes they did not; the app knows, and saying it itself saves
 * the wait for another answer.
 */
const START = 'Tell the user exactly this: «';

export const withSentence = (text: string, sentence: string): string =>
  `${text}\n${START}${sentence.replace(/[«»]/g, '"')}»`;

export const sentenceIn = (text: string): string | null => {
  const at = text.lastIndexOf(START);
  return at < 0 || !text.trimEnd().endsWith('»')
    ? null
    : text.trimEnd().slice(at + START.length, -1);
};
