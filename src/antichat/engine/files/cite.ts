/** How an answer names the place in a file it comes from. */
import type {FileRow} from './FilesStore';

const LABEL: Record<string, string> = {
  page: 'p.',
  slide: 'slide',
  sheet: 'sheet',
  section: 'section',
};

export const where = (file: FileRow, start: number, end: number): string => {
  const label = LABEL[file.data.pageLabel ?? 'page'];
  return start === end ? `${label} ${start}` : `${label} ${start}-${end}`;
};

const NO_GUESS =
  'If the files do not contain the answer, say so instead of guessing.';
/** Only a PDF has pages and a deck slides: "p. 5" of a letter is made up. */
export function citeRule(files: FileRow[]): string {
  const has = (label: string) =>
    files.some(file => (file.data.pageLabel ?? 'page') === label);
  const page = files.some(file => file.kind === 'pdf') && has('page');
  const slide = has('slide');
  const how = page
    ? `When you answer from a ${slide ? 'PDF' : 'file'}, name the page you took it from in brackets, like (p. 12). `
    : slide
      ? 'When you answer from a presentation, name the slide in brackets, like (slide 3). '
      : '';
  const other = files.some(file => file.kind !== 'pdf');
  return `${how}${page && other ? 'Give no page for other files. ' : ''}${NO_GUESS}`;
}
