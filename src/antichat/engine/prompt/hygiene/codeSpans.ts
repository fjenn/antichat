/**
 * Finds the code spans of a text: a fence up to its closer (or the end), or
 * an inline span on one line. The same spans as
 * /```[\s\S]*?(?:```|$)|`[^`\n]*`/g, found with `indexOf`: this runs over the
 * whole answer for every update of the screen, and Hermes interprets regular
 * expressions character by character.
 */
const FENCE = '```';

/**
 * Rewrites the text between code spans; the spans stay as they are.
 * `closed`: a code span follows, so the segment stays as it is while the
 * text grows.
 */
export function mapOutsideCode(
  text: string,
  transform: (segment: string, closed: boolean) => string,
): string {
  let at = text.indexOf('`');
  if (at === -1) {
    return transform(text, false);
  }
  let out = '';
  let cursor = 0;
  while (at !== -1) {
    let end = -1;
    if (text.startsWith(FENCE, at)) {
      const close = text.indexOf(FENCE, at + 3);
      end = close === -1 ? text.length : close + 3;
    } else {
      const close = text.indexOf('`', at + 1);
      if (close === -1) {
        break;
      }
      const lineEnd = text.indexOf('\n', at + 1);
      if (lineEnd === -1 || lineEnd > close) {
        end = close + 1;
      }
    }
    if (end === -1) {
      at = text.indexOf('`', at + 1);
      continue;
    }
    out += transform(text.slice(cursor, at), true) + text.slice(at, end);
    cursor = end;
    at = text.indexOf('`', end);
  }
  return out + transform(text.slice(cursor), false);
}

const REMEMBERED = 64;

/**
 * The same rewrite, with the results for closed segments kept for the next
 * call: a growing answer brings the same ones again and again.
 */
export function rememberClosed(
  transform: (segment: string) => string,
): (segment: string, closed: boolean) => string {
  let recent = new Map<string, string>();
  let older = new Map<string, string>();
  return (segment, closed) => {
    if (!closed || segment.length < 8) {
      return transform(segment);
    }
    let result = recent.get(segment);
    if (result === undefined) {
      result = older.get(segment) ?? transform(segment);
      if (recent.size >= REMEMBERED) {
        older = recent;
        recent = new Map();
      }
      recent.set(segment, result);
    }
    return result;
  };
}
