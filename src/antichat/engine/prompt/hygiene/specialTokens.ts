// Ported from Private Mind (software-mansion-labs/private-mind@7d7bc34, MIT, © Software Mansion): utils/specialTokens.ts.
// Local changes: imports, formatting, and cheap checks before the expensive
// patterns (this runs over the whole answer while it streams).
import {mapOutsideCode, rememberClosed} from './codeSpans';

const SENTINEL_NOTATIONS = [
  /<\|[^<>|]{0,64}\|?>/,
  /<[^<>|]{1,64}\|>/,
  /<unused\d{1,6}>/,
  /<extra_id_\d{1,6}>/,
  /<reserved_special_token_\d{1,6}>/,
  /<madeupword\d{1,6}>/,
  /<0x[0-9A-Fa-f]{2}>/,
  /<\/?(?:start_of_turn|end_of_turn|end_of_text|begin_of_text)>/,
  /<\/?(?:pad|eos|bos|unk|mask|sep|cls)>/,
  /<\/?answer>/,
];

const PROMPT_SCAFFOLDING = [
  /<\/?sources?\b[^<>\n]{0,40}>/,
  /--- (?:End of )?(?:Current Attachment )?Source(?: \d+)?(?:: [^\n]{0,160}?)? ---/,
  /--- End of [^\n]{1,120}? ---/,
  /\(Answer in [^()\n]{1,60}?\.?\)/,
  /\[Verified product data\]/,
];

const MAY_CARRY_SCAFFOLDING = /\(Answer in |\[Verified product data\]/i;

/** Every notation below starts with one of these. */
const mayCarryHiddenNotation = (text: string): boolean =>
  text.includes('<') ||
  text.includes('--- ') ||
  ((text.includes('(') || text.includes('[')) &&
    MAY_CARRY_SCAFFOLDING.test(text));

const HIDDEN_NOTATIONS = [...SENTINEL_NOTATIONS, ...PROMPT_SCAFFOLDING];

const SENTINEL_RUN = new RegExp(
  `([^\\S\\n]*)(?:${HIDDEN_NOTATIONS.map(p => p.source).join('|')})+([^\\S\\n]*)`,
  'gi',
);

const SENTINEL_ALTERNATIVES = HIDDEN_NOTATIONS.map(p => p.source).join('|');

const SENTINEL_ONLY_FIRST_LINE = new RegExp(
  `^[^\\S\\n]*(?:${SENTINEL_ALTERNATIVES})+[^\\S\\n]*\\n`,
  'i',
);

const SENTINEL_ONLY_LATER_LINE = new RegExp(
  `\\n[^\\S\\n]*(?:${SENTINEL_ALTERNATIVES})+[^\\S\\n]*(?=\\n|$)`,
  'gi',
);

const withoutSentinels = rememberClosed(text =>
  mayCarryHiddenNotation(text)
    ? text
        .replace(SENTINEL_ONLY_FIRST_LINE, '')
        .replace(SENTINEL_ONLY_LATER_LINE, '')
        .replace(SENTINEL_RUN, (_match, before: string, after: string) =>
          before && after ? ' ' : '',
        )
    : text,
);

export const stripSpecialTokens = (text: string): string =>
  text && mayCarryHiddenNotation(text)
    ? mapOutsideCode(text, withoutSentinels)
    : text;
