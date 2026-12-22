/**
 * "Make my summary shorter" names a section of the document. The app knows
 * which paragraphs that is, so a small model is told, and an edit that lands
 * somewhere else is left out instead of damaging the rest.
 */
import {asksToDelete, asksToReword} from '../intent';
import {closing, letters} from './docx';
import {normalizeOperation} from './normalize';
import {EditError} from './package';

export interface Section {
  title: string;
  /** Number of the heading, then of the first and last paragraph under it. */
  heading: number;
  from: number;
  to: number;
  /** Paragraph numbers that have text, with their letters. */
  texts: Map<number, string>;
}

const HEADING = /^(\d+) \[heading (\d)\] (.*)$/i;

const wordsOf = (text: string): string[] =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** "point" and "points" are one word here. */
const stem = (word: string): string =>
  word.length > 4 ? word.replace(/(?:es|en|s|n|e)$/, '') : word;

/** The request is about more than the section, or about leaving it alone. */
const WIDER =
  /(?<![\p{L}\p{N}])(?:except|keep|without|but|not|don|everything|every|whole|entire|all|rest|other|document|add|insert|move|außer|ohne|aber|nicht|alles|ganze\w*|füge|salvo|excepto|sin|pero|todo|todos|toda|añad\w*|sauf|sans|mais|tout|toute|ajout\w*|exceto|sem|mas|tudo|adicion\w*|tranne|senza|ma|tutto|aggiung\w*|behalve|zonder|maar|niet|hele|voeg)(?![\p{L}\p{N}])/iu;

const DELETE =
  /^(?:remove|delete|drop|cut|entfern\w*|lösch\w*|elimina\w*|borra\w*|quita\w*|supprim\w*|retire\w*|take|get|rid|out|away|no|longer|need|remov\w*|exclu\w*|rimuovi|cancella|verwijder\w*)$/u;
const SMALL =
  /^(?:please|can|could|you|the|my|this|section|part|chapter|heading|about|on|we|i|from|of|cv|resume|bitte|den|die|das|meine\w*|abschnitt|por|favor|la|el|mi|sección|seccion|le|ma|mon|partie|a|o|minha|seção|il|mia|sezione|de|het|mijn|sectie)$/u;

/** "… and translate the rest", "… and remove my address": a second order. */
const ALSO =
  /(?<![\p{L}\p{N}])(?:and|then|also|und|dann|auch|y|luego|también|et|puis|aussi|e|também|poi|anche|en|dan|ook)\s+(?:(?:then|also|please)\s+)?(?:fix|change|update|replace|set|put|give|rename|turn|convert|send|änder\w*|ersetz\w*|cambi\w*|chang\w*|remplac\w*|mud\w*|troqu\w*|vervang\w*|verander\w*|remov\w*|delet\w*|translat\w*|rewrit\w*|entfern\w*|lösch\w*|übersetz\w*|elimina\w*|borra\w*|quita\w*|traduc\w*|supprim\w*|tradui\w*|traduz\w*|verwijder\w*|vertaal\w*)(?!\s+(?:it|them|that|es|sie|lo|la|le|het)\b)/iu;

/** The one section the request names, if there is exactly one. */
export function sectionNamed(
  lines: string[],
  said: string,
  any = false,
): Section | null {
  const asked = new Set(wordsOf(said).map(stem));
  const heads = lines.flatMap((line, at) => {
    const found = HEADING.exec(line);
    return found
      ? [{at, number: Number(found[1]), level: +found[2], title: found[3]}]
      : [];
  });
  const named = heads.filter(head => {
    const words = wordsOf(head.title.replace(/\([^)]*\)/g, ''));
    return words.length > 0 && words.every(word => asked.has(stem(word)));
  });
  if (named.length !== 1 || (!any && (WIDER.test(said) || ALSO.test(said)))) {
    return null;
  }
  const [head] = named;
  const next = heads.find(h => h.at > head.at && h.level <= head.level);
  const texts = new Map<number, string>();
  lines.slice(head.at + 1, next?.at).forEach(line => {
    const found = /^(\d+) (?:\[(?:heading \d|bullet)\] )?(.*)$/i.exec(line);
    if (found) {
      texts.set(Number(found[1]), found[2]);
    }
  });
  if (!next && !/\[bullet\]/i.test(lines[lines.length - 1] ?? '')) {
    const under = [...texts.keys()];
    const signed = closing([...texts.values()]);
    under.slice(under.length - signed).forEach(number => texts.delete(number));
  }
  const numbers = [...texts.keys()];
  return {
    title: head.title,
    heading: head.number,
    from: numbers[0] ?? head.number,
    to: numbers[numbers.length - 1] ?? head.number,
    texts,
  };
}

const PART =
  /^(?:section|part|chapter|abschnitt|teil|kapitel|sección|parte|apartado|section|partie|seção|sezione|sectie|deel)$/u;

/** "Remove the projects section", or "… anymore, remove that section". */
const dropsIt = (section: Section, said: string): boolean => {
  if (!asksToDelete(said)) {
    return false;
  }
  const title = new Set(wordsOf(section.title).map(stem));
  const all = wordsOf(said);
  const left = all.filter(w => !title.has(stem(w)) && !SMALL.test(w));
  if (left.length > 0 && left.every(w => DELETE.test(w))) {
    return true;
  }
  return all.some((word, at) => {
    if (!DELETE.test(word) || !asksToDelete(word)) {
      return false;
    }
    const part = all.findIndex((w, i) => i > at && PART.test(w));
    return (
      part > 0 &&
      part - at <= 5 &&
      all
        .slice(at + 1, part)
        .every(
          w =>
            title.has(stem(w)) ||
            /^(?:the|this|that|it|whole|entire|my|our|out|rid|of|den|die|das|ganze\w*|esa|esta|la|toda|cette|la|essa|quella|die|dat|hele)$/.test(
              w,
            ),
        )
    );
  });
};

const howTo = ({title, from, to}: Section): string =>
  from === to
    ? `{"action":"set_paragraph","paragraph":${from},"text":"..."}`
    : `{"action":"rewrite","heading":${JSON.stringify(title)},"text":"..."} with the whole new section, bullets as "- "`;

/** What the model is told before it starts. */
export function sectionHint(lines: string[], said: string): string | null {
  const section = sectionNamed(lines, said);
  if (!section || (!asksToReword(said) && !dropsIt(section, said))) {
    return null;
  }
  const {title, from, to} = section;
  const where =
    from === to ? `paragraph ${from}` : `paragraphs ${from} to ${to}`;
  return dropsIt(section, said)
    ? `If this asks for a change to the file, call edit_file now. "${title}" is paragraphs ${section.heading} to ${to}; delete each with "delete_paragraph".`
    : `If this asks for a change to the file, call edit_file now. It is only about "${title}", ${where}: ${howTo(section)}. Leave everything else as it is.`;
}

export const SHORTER =
  /(?<![\p{L}\p{N}])(?:short(?:er|en\w*)|half (?:as long|the length|of it)|too long|condens\w*|kürz\w*|más cort\w*|acort\w*|raccourci\w*|plus court\w*|mais curt\w*|encurt\w*|più cort\w*|accorci\w*|korter|inkort\w*)(?![\p{L}\p{N}])/iu;

/** The edits that belong to the section the request names. */
export function onlySection(
  edits: unknown[],
  lines: string[],
  said: string,
): unknown[] {
  const section = sectionNamed(lines, said);
  if (!section) {
    return edits;
  }
  if (dropsIt(section, said)) {
    return [section.heading, ...section.texts.keys()].map(paragraph => ({
      action: 'delete_paragraph',
      paragraph,
    }));
  }
  if (!asksToReword(said)) {
    return edits;
  }
  const {heading, from, to, title, texts} = section;
  // {"action":"rewrite","find":"Summary","text":"…"}: the text under it.
  const aimed = (edit: unknown): unknown => {
    let op;
    try {
      op = normalizeOperation(edit, 'docx');
    } catch {
      return edit;
    }
    if (
      !op.passage ||
      wordsOf(String(op.find)).join(' ') !== wordsOf(title).join(' ')
    ) {
      return edit;
    }
    return from === to
      ? {action: 'set_paragraph', paragraph: from, text: op.replace}
      : {action: 'rewrite', heading: title, text: op.replace};
  };
  const seen = new Set<number>();
  let outside = 0;
  const kept = edits.map(aimed).filter(edit => {
    let op;
    try {
      op = normalizeOperation(edit, 'docx');
    } catch {
      return true;
    }
    if (op.op === 'rewrite' && op.section !== undefined) {
      const same =
        wordsOf(String(op.section)).join(' ') === wordsOf(title).join(' ');
      outside += same ? 0 : 1;
      return same;
    }
    if (op.op !== 'set_paragraph' && op.op !== 'delete_paragraph') {
      return true;
    }
    let number = Number(op.paragraph);
    if (op.below && number === heading) {
      number = from;
    }
    if (!Number.isInteger(number)) {
      return true;
    }
    if (number < from || number > to || seen.has(number)) {
      outside += 1;
      return false;
    }
    seen.add(number);
    const was = texts.get(number) ?? '';
    if (
      op.op === 'set_paragraph' &&
      from === to &&
      SHORTER.test(said) &&
      letters(String(op.text)) > letters(was) * 0.9
    ) {
      throw new EditError(
        `the new text is as long as the old one. Write at most ${Math.max(5, Math.round(wordsOf(was).length * 0.6))} words: ${howTo(section)}`,
      );
    }
    return true;
  });
  if (!kept.length && outside) {
    throw new EditError(`this is only about "${title}": ${howTo(section)}`);
  }
  return kept;
}
