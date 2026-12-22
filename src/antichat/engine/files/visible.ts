/**
 * Files whose whole text the model has in front of it in this turn. Only
 * those may be rewritten as a whole: of any other file the rest would be lost.
 */
let whole = new Set<string>();

export function setWholeFiles(names: string[]): void {
  whole = new Set(names);
}

export function fileWasShortened(name: string): void {
  whole.delete(name);
}

export const seenWhole = (name: string): boolean => whole.has(name);
