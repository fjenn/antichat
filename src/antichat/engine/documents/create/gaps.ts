/**
 * A file of "[Placeholder for Headline 1]" lines tells the user nothing, and
 * a section that says "No sports results found" is not a section.
 */

/** "[Placeholder for Headline 1]", "[Insert summary]": no number, no source. */
const GAP = /\[(?![\d,\s-]+\])[^\][\n]{2,60}\]/g;

const lines = (content: string) =>
  content
    .split('\n')
    .map(line => line.trim())
    .filter(
      line => line && !/^#{1,6}\s/.test(line) && !/^[-|:\s]+$/.test(line),
    );

/** Gaps to fill in, and hardly a sentence of anything to read. */
export function mostlyGaps(content: string): boolean {
  const body = lines(content).join('\n');
  const gaps = body.match(GAP) ?? [];
  const words = body.replace(GAP, ' ').match(/\p{L}{2,}/gu) ?? [];
  return gaps.length >= 3 && words.length < 12;
}

/** "No market update information found in search results." */
const NOTHING_FOUND =
  /^[-*•\s]*(?:there (?:is|are|was|were) )?no\s+(?:\S+\s+){0,6}?(?:information|info|news|results?|data|details|updates?|items?|stories|events?)?\s*(?:was |were )?(?:found|available|reported|in the (?:search )?results)\b[^.\n]{0,60}[.!]?$/iu;

/** Lines that only say nothing was found go, and so do sections left empty. */
export function withoutEmptySections(content: string): string {
  const sections: string[][] = [[]];
  for (const line of content.split('\n')) {
    if (/^#{1,6}\s/.test(line)) {
      sections.push([]);
    }
    sections[sections.length - 1].push(line);
  }
  return sections
    .flatMap((section, at) => {
      const heading = at > 0 ? section[0] : null;
      const body = heading ? section.slice(1) : section;
      const said = body.filter(line => line.trim());
      const nothing = said.filter(line => NOTHING_FOUND.test(line.trim()));
      if (heading && nothing.length > 0 && nothing.length === said.length) {
        return [];
      }
      return section.filter(line => !NOTHING_FOUND.test(line.trim()));
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
