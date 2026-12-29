/**
 * Models often write LaTeX with `\( … \)` and `\[ … \]`. The renderer (md4c)
 * only knows `$ … $` and `$$ … $$`, and reads `\(` / `\[` as escaped
 * brackets, so the maths showed as "[ a^2 + b^2 = c^2 ]". Closed pairs are
 * rewritten; an unclosed one (still streaming) is left until it closes.
 *
 * md4c opens a `$` span only before a non-space and closes it only after
 * one, so the inside is trimmed. A blank line would end the paragraph, so
 * display maths keeps single line breaks only.
 */
const DISPLAY = /\\\[([\s\S]+?)\\\]/g;
const INLINE = /\\\(([^\n]+?)\\\)/g;

export const hasMathDelimiters = (text: string): boolean =>
  text.includes('\\[') || text.includes('\\(');

export function normalizeMathDelimiters(text: string): string {
  if (!hasMathDelimiters(text)) {
    return text;
  }
  return text
    .replace(DISPLAY, (whole, inner: string) => {
      const body = inner.trim().replace(/\n\s*\n/g, '\n');
      return body ? `$$${body}$$` : whole;
    })
    .replace(INLINE, (whole, inner: string) => {
      const body = inner.trim();
      return body ? `$${body}$` : whole;
    });
}
