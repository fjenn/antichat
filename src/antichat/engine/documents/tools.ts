/**
 * The three tools a chat with files (or a request for one) gets. The model
 * names the change; `DocumentService` makes it and says what really changed.
 */
import {seenWhole} from '../files/visible';
import type {FileRow} from '../files/FilesStore';
import type {ToolDefinition} from '../prompt/types';
import type {FileCard} from '../tools/cards';
import {currentTurn} from '../tools/turnState';
import type {AntichatTool, ToolContext, ToolOutput} from '../tools/types';
import {CreateError} from './create';
import {mostlyGaps, withoutEmptySections} from './create/gaps';
import {slidesOf} from './create/pptx';
import {asksForItems, totalsIn} from './create/totals';
import {wantsTracker} from './create/tracker';
import {
  doesNotAddUp,
  hasPlaceholders,
  onlyPlaceholders,
  totalOf,
  wrongTotal,
} from './create/xlsx';
import {
  EXAMPLES,
  EditError,
  emptyColumn,
  formatOf,
  placedLast,
  unfinished,
  wholeText,
  type Format,
} from './edit';
import {LOSES, letters, startsAt} from './edit/docx';
import {UnsureError, asAsked, asksForPages} from './edit/asked';
import {
  editPage,
  finishedPage,
  isPage,
  textKept,
  withoutMadeUpContacts,
  withoutOutside,
  wordsLost,
} from './edit/page';
import type {PdfActionName} from './pdf';
import {
  asksForTotal,
  pointsAtSomething,
  onlyAsksBack,
  wantsBlank,
  otherTopic,
  asksAtEnd,
  asksForFile,
  asksToDelete,
  asksToCompute,
  asksToReword,
  slidesWanted,
  inEnglish,
  languageOf,
  onlyOneStep,
} from './intent';
import {withSentence} from './said';
import {
  formatWanted,
  nameFor,
  stemOf,
  type DocumentService,
  type MadeResult,
} from './service';

export const CREATE_FILE = 'create_file';
export const EDIT_FILE = 'edit_file';
export const PDF_ACTION = 'pdf_action';

/**
 * Measured on unseen requests: the smallest model gets 6 of 22 changes to a
 * spreadsheet right and 3 of 13 to slides, so it does not touch those.
 */
const TOO_HARD = new Set(['xlsx', 'pptx']);
export const TOO_HARD_NOTE = '[Too hard for this model]';

export interface DocumentToolsOptions {
  service: DocumentService;
  currentSessionId: () => string | null | undefined;
  /** The assistant's previous answer in this chat ("put that in a PDF"). */
  lastAnswer: (sessionId: string | null) => string | undefined;
  /** What the user wrote in the chat so far. */
  userTexts?(sessionId: string | null): string[];
  /** This chat runs on the smallest model. */
  smallModel?: (sessionId: string | null) => boolean;
  /** Files the user attached with the message being answered. */
  attachedNow?: (sessionId: string | null) => Promise<FileRow[]>;
}

const sayName = (name: string) =>
  name.replace(/[_.]+/g, ' ').replace(/^\p{L}/u, first => first.toUpperCase());
/** "full_name: ana@example.com": only the name is worded, never the value. */
const sayChange = (change: string) => {
  const at = change.indexOf(': ');
  return at < 0
    ? sayName(change)
    : `${sayName(change.slice(0, at))}${change.slice(at)}`;
};

/** An e-mail address in "Street": the form has no field for it. */
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NO_MAIL =
  /street|stra(?:ße|sse)|calle|rue|rua|straat|address|adres|city|town|ort|stadt|ciudad|ville|cidade|citt|plaats|birth|geburt|date|datum|fecha|phone|tel|mobile|zip|post|country|land|pa[ií]s|iban|name|nombre|nom|nome/i;
const misplaced = (fields: Record<string, unknown>): string[] =>
  Object.entries(fields)
    .filter(
      ([name, value]) =>
        MAIL.test(String(value ?? '').trim()) &&
        NO_MAIL.test(name) &&
        !/mail|user|login|contact|kontakt/i.test(name),
    )
    .map(([name]) => name);

const STREET =
  /street|stra(?:ße|sse)|calle|(?<!\p{L})(?:rue|rua|via)(?!\p{L})|straat|address|adres|anschrift|direcci/iu;
/** "Porto" as the city and once more as the street: it was said once. */
const twice = (fields: Record<string, unknown>, said: string): string[] => {
  const plain = (value: unknown) =>
    String(value ?? '')
      .trim()
      .toLowerCase();
  return Object.entries(fields)
    .filter(([name, value]) => {
      const text = plain(value);
      return (
        STREET.test(name) &&
        text.length > 1 &&
        !/\d/.test(text) &&
        said.toLowerCase().split(text).length === 2 &&
        Object.entries(fields).some(
          ([other, same]) =>
            other !== name && !STREET.test(other) && plain(same) === text,
        )
      );
    })
    .map(([name]) => name);
};

/** What is in the form now, and what is still missing. */
function filledSentence(
  changes: string[],
  empty: string[],
  unticked: string[],
  homeless: string[],
): string {
  const list = changes
    .filter(change => !/:\s*$/.test(change))
    .map(change => `- ${sayChange(change)}`)
    .join('\n');
  return [
    `I filled in the form:\n\n${list}`,
    empty.length
      ? `Still empty: ${empty.map(sayName).join(', ')}. Tell me what goes there and I’ll add it.`
      : '',
    unticked.length
      ? `I didn’t tick “${unticked.map(sayName).join('”, “')}”. Tell me if you want it.`
      : '',
    homeless.length
      ? `The form has no field for ${homeless.join(', ')}, so I left that out.`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

const card = ({file, changes}: MadeResult): FileCard => ({
  type: 'file',
  fileId: file.id,
  rootId: file.rootId,
  name: file.name,
  version: file.version,
  changes,
});

/** Tool results are in English; small models then answer in English too. */
const inTheirs = (said: string): string => {
  const language = languageOf(said);
  if (language) {
    return language === 'English'
      ? ''
      : ` Write that sentence in ${language}, the language of the user.`;
  }
  const letters = said.match(/\p{L}/gu) ?? [];
  const latin = letters.filter(letter => /\p{Script=Latin}/u.test(letter));
  return letters.length > 3 && latin.length * 2 < letters.length
    ? ` Write that sentence in the language of this message from the user, not in English: "${said.slice(0, 80)}"`
    : '';
};

const told = (made: MadeResult, what: string): ToolOutput => ({
  card: card(made),
  text: `${what} The user sees the file below your answer and can open, share and save it there. Say in one short sentence what you did. Do not repeat the file's text and do not write a link.${inTheirs(currentTurn()?.context.userText ?? '')}`,
});

/** A wrong call is worded for the model; anything else is a real failure. */
async function guarded(
  run: () => Promise<ToolOutput>,
  nothing: string,
): Promise<ToolOutput> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof EditError || error instanceof CreateError) {
      return {
        isError: true,
        text: `${nothing}: ${error.message.replace(/\.$/, '')}. Correct the call and try once more, or tell the user what is missing. Do not say it is done.`,
      };
    }
    console.warn('[antichat] document tool failed', error);
    return {
      isError: true,
      text: `${nothing}: the file could not be written. Tell the user it did not work. Do not say it is done.`,
    };
  }
}

const first = (
  args: Record<string, unknown>,
  keys: string[],
): unknown | undefined => {
  for (const key of keys) {
    const value = args[key];
    if (value !== undefined && value !== null && value !== '') {
      return value;
    }
  }
  return undefined;
};

const wordsIn = (text: string): number =>
  text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;

const LAST =
  /^(?:the |your |my )?(?:last|previous|above|this) ?(?:answer|message|reply|response|text|chat|conversation)?$/i;

const object = (value: unknown): Record<string, unknown> | undefined => {
  if (typeof value === 'string') {
    try {
      return object(JSON.parse(value));
    } catch {
      return undefined;
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
};

const list = (value: unknown): unknown[] => {
  if (typeof value === 'string') {
    try {
      return list(JSON.parse(value));
    } catch {
      return value.trim() ? [value] : [];
    }
  }
  return Array.isArray(value) ? value : value ? [value] : [];
};

const TICKS =
  /(?<![\p{L}\p{N}])(?:tick\w*|check\w*|boxes|box|every\w*|all|yes|agree\w*|accept\w*|subscrib\w*|sign me up|ankreuz\w*|häkchen|alle\w*|marca\w*|casillas?|tod[oa]s|coche\w*|cases?|tou(?:s|tes)|marque|caixas?|spunta\w*|caselle?|tutt[ei]|vink\w*|vakjes?)(?![\p{L}\p{N}])/iu;
/** "Fill it in with my details": what is remembered is what is wanted. */
const FROM_MEMORY =
  /(?<![\p{L}])(?:you (?:already )?(?:know|have)|remember\w*|memory|my (?:own )?(?:details|data|info\w*|address|usual)|meine daten|mis datos|mes (?:données|coordonnées)|meus dados|i miei dati|mijn gegevens)(?![\p{L}])/iu;
const plainName = (name: string) =>
  name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Words for a kind of file: "the sheet", "my slides". */
const KIND_WORDS: Record<string, RegExp> = {
  xlsx: /(?<![\p{L}])(?:sheets?|spreadsheets?|excel|tables?|csv)(?![\p{L}])/iu,
  csv: /(?<![\p{L}])(?:sheets?|spreadsheets?|excel|tables?|csv)(?![\p{L}])/iu,
  pptx: /(?<![\p{L}])(?:slides?|presentations?|powerpoint|deck)(?![\p{L}])/iu,
  docx: /(?<![\p{L}])(?:word|documents?|letter|cv|resume|report)(?![\p{L}])/iu,
  html: /(?<![\p{L}])(?:pages?|website|site|html)(?![\p{L}])/iu,
};

const NOTHING_HERE =
  "I don't see anything to put in the file yet. Attach a file or photo with +, or type it here, and I'll make it.";

const SAME =
  /(?<![\p{L}\p{N}])(?:too|also|as well|same|auch|ebenso|también|aussi|também|anche|ook)(?![\p{L}\p{N}])/iu;

export function createDocumentTools(
  options: DocumentToolsOptions,
): AntichatTool[] {
  const {service} = options;
  const session = () =>
    currentTurn()?.chatId ?? options.currentSessionId() ?? null;

  /** The request that was sent back for too few slides: once, not for ever. */
  let sentBack = '';
  /** The user gave a file, so what is in a table comes from there. */
  const attached = async (chat: string | null) =>
    (await service.files(chat)).some(file => !file.made);

  /**
   * A form attached with "Fill this in" is the file meant, not the slides
   * made before it: a change to another file the user did not name is sent
   * back to the one just attached.
   */
  const notTheAttached = async (file: FileRow, said: string) => {
    // A photo is often what goes into another file; so is a file of
    // another kind the user names ("add this to my spreadsheet").
    const now = ((await options.attachedNow?.(session())) ?? []).filter(
      one => !!formatOf(one.name) || one.kind === 'pdf' || isPage(one.name),
    );
    const text = said.toLowerCase();
    const named =
      (
        stemOf(file.name)
          .toLowerCase()
          .match(/\p{L}{3,}/gu) ?? []
      ).some(word => text.includes(word)) ||
      KIND_WORDS[
        formatOf(file.name) ?? (isPage(file.name) ? 'html' : '')
      ]?.test(text);
    if (!now.length || now.some(one => one.rootId === file.rootId) || named) {
      return;
    }
    const names = now.map(one => `"${one.name}"`).join(' and ');
    const form = now.find(one => (one.data.fields?.length ?? 0) > 0);
    throw new EditError(
      `the user attached ${names} with this message, so the request is about ${now.length > 1 ? 'those files' : 'that file'}, not "${file.name}". ${form ? `To fill in "${form.name}", call pdf_action: {"action":"fill_form","files":["${form.name}"],"fields":{...}}` : 'Change that file instead'}`,
    );
  };

  const createTool: AntichatTool = {
    name: CREATE_FILE,
    description:
      'Make a file the user can download: Word, PDF, PowerPoint, Excel or CSV. The ending of "name" sets the kind.',
    parameters: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'File name ending in .docx, .pdf, .pptx, .xlsx or .csv',
        },
        content: {
          type: 'string',
          description:
            'The whole text of the file in Markdown. Slides: one "## Title" with bullets per slide. Excel: a Markdown table, formulas like =B2*C2 allowed.',
        },
        from: {
          type: 'string',
          description:
            'Instead of content: an attached file to convert, or "last answer"',
        },
      },
      required: ['name'],
    },
    kind: 'local',
    tier: 'deferred',
    timeoutMs: 90_000,
    example: {name: 'Letter.docx', content: '# Title\n\nText'},
    normalize: args => {
      const content = first(args, [
        'content',
        'text',
        'body',
        'markdown',
        'html',
      ]);
      const ending = first(args, ['format', 'type', 'extension']);
      const name = String(
        first(args, ['name', 'filename', 'file_name', 'title', 'path']) ??
          nameFor(String(content ?? '')),
      );
      const from = first(args, ['from', 'source', 'source_file', 'file']);
      return {
        name:
          /\.[A-Za-z]{2,5}$/.test(name) || !ending
            ? name
            : `${name}.${String(ending).replace(/^\./, '')}`,
        ...(content !== undefined
          ? {
              content:
                typeof content === 'string'
                  ? content
                  : JSON.stringify(content, null, 2),
            }
          : {}),
        ...(from !== undefined ? {from: String(from)} : {}),
        // Set by the app (writing.ts), never by the model.
        ...(args.cut === true ? {cut: true} : {}),
        ...(args.direct === true ? {direct: true} : {}),
      };
    },
    execute: (args, context) =>
      guarded(async () => {
        if (args.cut === true && wordsIn(String(args.content ?? '')) < 60) {
          // Nothing a user could use, and a second try would end the same way.
          return {
            text: 'No file was made: this chat has no room left for a whole text on this phone. Tell the user that, and that it works in a new chat. Do not say it is done.',
          };
        }
        const chat = session();
        let content = String(args.content ?? '');
        let copied = '';
        const from = String(args.from ?? '').trim();
        const asked = context.userText ?? '';
        const wanted = formatWanted(asked, String(args.name));
        const toPdf = wanted.format === 'pdf';
        if (
          toPdf &&
          asksForPages(asked) &&
          (await service.files(chat)).some(one => one.kind === 'pdf')
        ) {
          throw new EditError(
            'the user wants pages of the PDF itself. Call pdf_action now: {"action":"keep_pages","pages":"1-2"}',
          );
        }
        const several = from.split(/\s*(?:,|;|\+|&| and )\s*/).filter(Boolean);
        if (
          toPdf &&
          several.length > 1 &&
          several.every(name => /\.pdf$/i.test(name))
        ) {
          const made = await service.pdf(chat, {
            action: 'merge',
            files: several,
          });
          return told(
            made,
            `Saved ${made.file.name}: ${made.changes.join('; ')}.`,
          );
        }
        if (content.trim().length < 40 && from && !LAST.test(from)) {
          const source = await service.find(chat, from, () => true, 'readable');
          if (toPdf && source.kind === 'pdf') {
            throw new EditError(
              `"${source.name}" already is a PDF, and words inside a PDF cannot be changed. Offer the user a new file, or write its whole new text in "content"`,
            );
          }
          if (toPdf && isPage(source.name)) {
            const made = await service.printPage(
              chat,
              source,
              `${stemOf(source.name)}.pdf`,
            );
            return told(made, `Made ${made.file.name} from ${source.name}.`);
          }
          if (asksToReword(asked)) {
            throw new EditError(
              `"from" copies the text of "${source.name}" word for word, and the user wants it changed. Write the whole new text in "content" and leave out "from"`,
            );
          }
          content = await service.markdownOf(source);
          copied = source.name;
          if (!content.trim()) {
            throw new EditError(`"${source.name}" has no text to convert`);
          }
        } else if (!content.trim()) {
          content = asksToReword(asked) ? '' : (options.lastAnswer(chat) ?? '');
          if (!content.trim()) {
            throw new CreateError(
              '"content" is missing. Write the whole text yourself, from what you know, and call create_file with it now. Do not ask the user for it',
            );
          }
        }
        // The app's own note to the model ("Call create_file now…") is never
        // the text of a file.
        if (
          !copied &&
          /\b(?:create_file|edit_file|pdf_action)\b/.test(content)
        ) {
          throw new CreateError(
            '"content" is the instruction, not the text of the file. Write the text the user wants, or tell the user what is missing',
          );
        }
        if (wanted.format === 'html' && !copied) {
          content = finishedPage(withoutOutside(content, asked));
          if (!(await attached(chat))) {
            content = withoutMadeUpContacts(
              content,
              `${asked}\n${options.lastAnswer(chat) ?? ''}`,
            );
          }
        }
        const prose = !/^(?:xlsx|csv|html)$/.test(wanted.format ?? '');
        if (prose && !copied && !wantsBlank(asked)) {
          if (mostlyGaps(content)) {
            return {
              isError: true,
              text: 'No file was made: its text is gaps like "[...]" to fill in, not things to read. If you found nothing to put in it, tell the user plainly that you found nothing and ask what to use. Do not make a file of gaps and do not say it is done.',
            };
          }
          content = withoutEmptySections(content);
        }
        const slides = wanted.format === 'pptx' ? slidesOf(content).length : 0;
        const goal = slides ? slidesWanted(asked) : null;
        if (goal && slides < goal - 1 && !args.cut && sentBack !== asked) {
          sentBack = asked;
          throw new CreateError(
            `"content" has only ${slides} ${slides === 1 ? 'slide' : 'slides'} and the user asked for ${goal}. Write all ${goal}: every slide is a line "## " with its own title, then its bullets`,
          );
        }
        const sheet = /^(?:xlsx|csv)$/.test(wanted.format ?? '')
          ? wanted.format
          : /\.(?:xlsx|csv)$/i.test(String(args.name));
        if (
          !copied &&
          (pointsAtSomething(asked) ||
            (sheet &&
              onlyPlaceholders(content) &&
              !wantsBlank(asked) &&
              !wantsTracker(asked))) &&
          onlyAsksBack(options.lastAnswer(chat)) &&
          (await service.files(chat)).length === 0
        ) {
          const text =
            'No file was made: the user means things that are not in this chat. Ask for them: the user can attach a file or photo with +, or type them. Do not say it is done.';
          return {
            isError: true,
            text: inEnglish(asked) ? withSentence(text, NOTHING_HERE) : text,
          };
        }
        if (
          sheet &&
          !copied &&
          sentBack !== asked &&
          !wantsBlank(asked) &&
          !wantsTracker(asked) &&
          (await service.files(chat)).length === 0 &&
          hasPlaceholders(content)
        ) {
          sentBack = asked;
          throw new CreateError(
            'the table has placeholders instead of values. Write a realistic typical value in every cell, then call create_file again, and tell the user the values are estimates',
          );
        }
        const given =
          sheet && !copied
            ? (await service.files(chat)).filter(
                file => !file.made && /^(?:image|pdf)$/.test(file.kind),
              )
            : [];
        const printed =
          given.length === 1
            ? totalsIn(await service.markdownOf(given[0]).catch(() => ''))
            : [];
        const receipt = {totals: printed, items: asksForItems(asked)};
        const wrong =
          sheet && !copied && sentBack !== asked && (await attached(chat))
            ? doesNotAddUp(content, receipt)
            : null;
        if (wrong) {
          sentBack = asked;
          throw new CreateError(
            `"${wrong.column}" adds up to ${wrong.sum}, but your total says ${wrong.total}. Compare every row with the file: is one there twice, missing or misread? "2 x Coffee 7.80" is one row of 7.80, not two. Then call create_file again with the right rows`,
          );
        }
        const mine = printed.length ? totalOf(content, receipt) : null;
        const off = mine !== null && !printed.includes(mine);
        if (off && sentBack !== asked) {
          sentBack = asked;
          throw new CreateError(
            `the total printed in ${given[0].name} is ${printed[printed.length - 1]}, and yours is ${mine}. Copy the amounts as they are printed: "2 x Coffee 7.80" costs 7.80 together, not each. Then call create_file again with the right rows`,
          );
        }
        sentBack = '';
        const short = copied
          ? ` It has the same text as ${copied}, nothing was reworded.`
          : args.cut
            ? ' The text got too long for this phone and stops early. Tell the user that, and that you can write the rest as a second file.'
            : '';
        const made = await service.create(chat, {
          name: String(args.name),
          content,
          ...wanted,
          // "Make it shorter": the file there is, not a second one.
          again: !asksForFile(asked) && !otherTopic(asked),
          total: asksForTotal(asked),
          receipt,
          // A new log to fill in: times, a formula, empty rows (tracker.ts).
          tracker:
            !!sheet &&
            !copied &&
            wantsTracker(asked) &&
            !(await attached(chat)),
        });
        if (off) {
          // Asked once, and still wrong: an amount is never passed off as right.
          const name = given[0].name;
          const theirs = printed[printed.length - 1];
          const output = told(made, `Made ${made.file.name}.`);
          const text = `${output.text} Tell the user to check the amounts: the total printed in ${name} is ${theirs}, and this table comes to ${mine}.`;
          return {
            ...output,
            text: inEnglish(asked)
              ? withSentence(
                  text,
                  `I made ${made.file.name}, but please check the amounts: ${name} says the total is ${theirs}, and my table comes to ${mine}.`,
                )
              : text,
          };
        }
        if (mine !== null && receipt.items && inEnglish(asked)) {
          const output = told(made, `Made ${made.file.name}.`);
          return {
            ...output,
            text: withSentence(
              output.text,
              `I put the items in ${made.file.name}. They come to ${mine.toFixed(2)}, the same total as in ${given[0].name}.`,
            ),
          };
        }
        // The file has the right sum; the answer would repeat the wrong one.
        const sum = sheet && !copied ? wrongTotal(content) : null;
        if (sum) {
          const output = told(made, `Made ${made.file.name}.`);
          const text = `${output.text} The total in the file is ${sum.right}, not ${sum.said}: do not say ${sum.said}.`;
          return {
            ...output,
            text: inEnglish(asked)
              ? withSentence(
                  text,
                  `I made ${made.file.name}. The total comes to ${sum.right.toFixed(2)}.`,
                )
              : text,
          };
        }
        return told(
          made,
          made.file.version > 1
            ? `Saved ${made.file.name} as version ${made.file.version}.${short}`
            : `Made ${made.file.name}${slides ? ` with ${slides} ${slides === 1 ? 'slide' : 'slides'}` : ''}.${short}`,
        );
      }, 'No file was made'),
  };

  /** The last change that was saved, and what it was for. */
  let saved: {said: string; name: string; version: number} | null = null;
  /** The same change once more: it is in the file, so it is not "not found". */
  const alreadyDone = async (
    edits: unknown,
    said: string,
  ): Promise<ToolOutput | null> => {
    if (!saved || saved.said !== said) {
      return null;
    }
    const {name, version} = saved;
    const file = (await service.files(session())).find(
      one => one.name === name,
    );
    const now = file ? ((await service.outline(file)) ?? []).join('\n') : '';
    const wanted = list(edits).map(edit => {
      const one = object(edit) ?? {};
      return String(one.replace ?? one.text ?? one.value ?? '').trim();
    });
    return wanted.length > 0 &&
      wanted.every(text => text.length > 1 && now.includes(text))
      ? {
          text: `This change is already in ${name}, version ${version}. It worked; nothing is left to do. Say in one short sentence what was changed.${inTheirs(said)}`,
        }
      : null;
  };

  /** The HTML page an edit is for: the one named, or the only file there is. */
  const pageMeant = async (name: unknown): Promise<FileRow | null> => {
    const files = await service.files(session());
    const pages = files.filter(file => isPage(file.name));
    if (!pages.length) {
      return null;
    }
    if (name === undefined) {
      return pages.length === 1 && !files.some(file => formatOf(file.name))
        ? pages[0]
        : null;
    }
    const file = await service
      .find(session(), String(name), () => true, 'a file')
      .catch(() => null);
    return file && isPage(file.name) ? file : null;
  };

  let thinned = '';
  /** The changes of a refused call: the next one often has only the rest. */
  let held = {said: '', file: '', edits: [] as unknown[]};
  const withHeld = async (file: FileRow, edits: unknown[], said: string) => {
    const before = held;
    held = {said, file: file.id, edits: []};
    if (before.said !== said || before.file !== file.id) {
      return edits;
    }
    const source = await service.sourceOf(file);
    const now = JSON.stringify(edits);
    const kept = before.edits.filter(edit => {
      const {find, replace} = (object(edit) ?? {}) as Record<string, unknown>;
      if (
        typeof find !== 'string' ||
        typeof replace !== 'string' ||
        find.trim() === replace.trim() ||
        now.includes(JSON.stringify(find).slice(1, -1))
      ) {
        return false;
      }
      try {
        return !!editPage(source, [edit]);
      } catch {
        return false;
      }
    });
    return [...kept, ...edits];
  };
  const changePage = async (
    file: FileRow,
    edits: unknown,
    said: string,
  ): Promise<ToolOutput> => {
    let left: string[] = [];
    const all = await withHeld(
      file,
      list(edits).map(edit => object(edit) ?? edit),
      said,
    );
    held.edits = all;
    const made = await service.editPage(
      session(),
      {file, edits: all},
      (before, after, missing) => {
        left = missing;
        const sure = thinned === said;
        thinned = '';
        if (
          ADDS.test(said) &&
          !/(?<![\p{L}])(?:colou?r|background|border|shadow|space|margin|style|animation|image|picture|photo|emoji|icon|line)/iu.test(
            said,
          ) &&
          !wordsLost(after, before).some(word => /\p{L}{2}/u.test(word))
        ) {
          throw new EditError(
            'what the user wants added is not in it. Give an edit with "find" (the line it comes after) and "add" (the new lines), together with the other changes',
          );
        }
        const kept = textKept(before, after);
        if (
          (onlyAdds(said) &&
            wordsLost(before, after).some(word => /\p{L}{2}/u.test(word))) ||
          (kept < 0.6 && !sure && !asksToDelete(said) && !asksToReword(said))
        ) {
          thinned = said;
          throw new EditError(
            'that would lose text that stands on the page now, and the user did not ask for it. To add something use "find" (the line it comes after) with "add" (the new lines), not "replace"',
          );
        }
      },
    );
    held.said = '';
    return told(
      made,
      `Saved ${made.file.name} as version ${made.file.version}. What changed:\n${made.changes
        .slice(0, 12)
        .map(change => `- ${change}`)
        .join('\n')}\n${
        left.length
          ? `Not found in the page and not changed: ${left
              .slice(0, 5)
              .map(find => `"${find}"`)
              .join(', ')}. Tell the user if they asked for one of these.\n`
          : ''
      }`,
    );
  };

  /** The call the model was asked back about. */
  let doubted = '';
  let missed = '';
  const editTool: AntichatTool = {
    name: EDIT_FILE,
    description:
      'Change an attached Word, Excel or PowerPoint file. Formatting stays and the original is kept.',
    parameters: {
      type: 'object',
      properties: {
        file: {type: 'string', description: 'Name of the file'},
        edits: {
          type: 'array',
          items: {type: 'object'},
          description: 'The changes, in order',
        },
      },
      required: ['edits'],
    },
    kind: 'local',
    tier: 'deferred',
    timeoutMs: 60_000,
    normalize: args => {
      const edits = first(args, ['edits', 'operations', 'changes', 'edit']);
      const file = first(args, ['file', 'name', 'filename', 'file_name']);
      const own = {...args};
      delete own.file;
      delete own.direct;
      const given = edits !== undefined ? list(edits) : [own];
      // [{…}, [], "cv.docx"]: the change is there, the rest is litter.
      const real = given.filter(one => object(one) && !Array.isArray(one));
      return {
        // Worked out by the app itself (direct.ts).
        ...(args.direct === true ? {direct: true} : {}),
        ...(file !== undefined ? {file: String(file)} : {}),
        // One change written without the list around it.
        edits: real.length ? real : given,
      };
    },
    execute: (args, context) =>
      guarded(
        () =>
          (async () => {
            const said = context.userText ?? '';
            const page = await pageMeant(args.file);
            if (page) {
              await notTheAttached(page, said);
              return changePage(page, args.edits, said);
            }
            const file = await service
              .find(
                session(),
                args.file === undefined ? undefined : String(args.file),
                one => !!formatOf(one.name),
                'a Word, Excel or PowerPoint file',
              )
              .catch(() => null);
            if (file && !args.direct) {
              await notTheAttached(file, said);
            }
            if (
              file &&
              TOO_HARD.has(formatOf(file.name) ?? '') &&
              !args.direct &&
              options.smallModel?.(session())
            ) {
              // The app words this one itself (`tidySteps`): no answer needed.
              return {
                endsTurn: true,
                text: `${TOO_HARD_NOTE} The file was not changed: the model on this phone is too small to change a spreadsheet or a presentation. Say so.`,
              };
            }
            const lines =
              file && !args.direct ? await service.outline(file) : null;
            if (file && lines) {
              const call = JSON.stringify([file.id, said, args.edits]);
              const sure =
                call === doubted ||
                // Asked back about the same names before: they are meant to go.
                (!!missed && missed === `${file.id} ${said}`);
              doubted = '';
              try {
                const edits = asAsked(
                  list(args.edits),
                  formatOf(file.name)!,
                  lines,
                  said,
                  sure,
                );
                const open = emptyColumn(edits, 'xlsx');
                if (
                  open !== null &&
                  !sure &&
                  !asksToCompute(`${said} ${open}`)
                ) {
                  throw new UnsureError(
                    `the column "${open}" would be empty. If it is worked out from other columns, give it a "formula" such as ={Price}*{Pieces}. If it is to stay empty, send the same call again`,
                  );
                }
                args = {...args, edits};
              } catch (error) {
                if (error instanceof UnsureError) {
                  doubted = call;
                  if (error.message.startsWith('that leaves out')) {
                    missed = `${file.id} ${said}`;
                  }
                }
                throw error;
              }
            }
            const empty = emptyColumn(args.edits, 'xlsx');
            if (empty !== null && asksToCompute(`${said} ${empty}`)) {
              throw new EditError(
                `the column "${empty}" would be empty. Give it a "formula" with the headers it is worked out from, such as ={Quantity}*{Price} or ={Price}*0.1`,
              );
            }
            const text = wholeText(list(args.edits));
            if (text !== null) {
              const target = await service.find(
                session(),
                args.file === undefined ? undefined : String(args.file),
                file => formatOf(file.name) === 'docx',
                'a Word file',
              );
              if (!seenWhole(target.name)) {
                throw new EditError(
                  `you only see a part of "${target.name}", so rewriting it would lose the rest. Change single paragraphs by their number instead, or tell the user it is too long for this phone to rewrite in one go`,
                );
              }
              const markdown = await service.markdownOf(target);
              const before = letters(markdown);
              if (
                before > 400 &&
                // One section of it: the rest stays.
                !startsAt(markdown.split('\n').filter(Boolean), text) &&
                letters(text) < before * (asksToReword(said) ? 0.12 : 0.4)
              ) {
                throw new EditError(LOSES);
              }
            }
            const made = await service
              .edit(session(), {
                file: args.file,
                edits: asksAtEnd(context.userText ?? '')
                  ? placedLast(list(args.edits))
                  : args.edits,
              })
              .catch(error => {
                // "The salad too" after "the soup is 7 now".
                if (
                  error instanceof EditError &&
                  SAME.test(said) &&
                  /already says/.test(error.message)
                ) {
                  throw new EditError(
                    `${error.message}. The user wants the same as in the change before: give this one that same new value`,
                  );
                }
                throw error;
              });
            saved = {said, name: made.file.name, version: made.file.version};
            const open = unfinished(args.edits, formatOf(made.file.name)!);
            const shown = made.changes.slice(0, 12);
            const more = made.changes.length - shown.length;
            return told(
              made,
              `Saved ${made.file.name} as version ${made.file.version}. What changed:\n${shown
                .map(change => `- ${change}`)
                .join(
                  '\n',
                )}${more > 0 ? `\n- and ${more} more` : ''}\n${open ? `${open}. ` : ''}`,
            );
          })().catch(async error => {
            const done =
              error instanceof EditError
                ? await alreadyDone(args.edits, context.userText ?? '')
                : null;
            if (done) {
              return done;
            }
            throw error;
          }),
        'The file was not changed',
      ),
  };

  const ACTIONS: Record<string, PdfActionName> = {
    fill: 'fill_form',
    fill_form: 'fill_form',
    merge: 'merge',
    combine: 'merge',
    join: 'merge',
    split: 'keep_pages',
    extract: 'keep_pages',
    extract_pages: 'keep_pages',
    keep: 'keep_pages',
    keep_pages: 'keep_pages',
    delete: 'delete_pages',
    remove: 'delete_pages',
    remove_pages: 'delete_pages',
    delete_pages: 'delete_pages',
    rotate: 'rotate',
  };
  /** Boxes the model would tick by itself: a "yes" is the user's to give. */
  const unasked = async (
    files: unknown,
    fields: Record<string, unknown>,
    said: string,
  ): Promise<string[]> => {
    if (TICKS.test(said) || said.trim().split(/\s+/).length < 4) {
      return [];
    }
    const name = list(files)[0];
    const file = await service
      .find(
        session(),
        name === undefined ? undefined : String(name),
        one => /\.pdf$/i.test(one.name),
        'a PDF',
      )
      .catch(() => null);
    const boxes = (file ? await service.fields(file) : [])
      .filter(field => field.type === 'checkbox' && !field.value)
      .map(field => plainName(field.name));
    const text = said.toLowerCase();
    return Object.entries(fields)
      .filter(
        ([key, value]) =>
          boxes.some(
            box => box === plainName(key) || box.endsWith(plainName(key)),
          ) &&
          !/^(?:|no|false|off|0)$/i.test(String(value ?? '').trim()) &&
          !(key.toLowerCase().match(/\p{L}{4,}/gu) ?? []).some(part =>
            text.includes(part.slice(0, 5)),
          ),
      )
      .map(([key]) => key);
  };

  let formSentBack = '';
  /**
   * What the model would fill in and nobody said: an old address from another
   * chat, a made-up date. It may come from the user or another file here.
   */
  const unsaid = async (
    fields: Record<string, unknown>,
    said: string,
  ): Promise<string[]> => {
    if (FROM_MEMORY.test(said)) {
      return [];
    }
    const files = await Promise.all(
      (await service.files(session()))
        // Not the form: "Street and number" is no address.
        .filter(file => !file.data.fields?.length)
        .map(file => service.markdownOf(file).catch(() => '')),
    );
    const there = plainName(
      [said, ...(options.userTexts?.(session()) ?? []), ...files].join(' '),
    );
    const year = String(new Date().getFullYear());
    return Object.entries(fields)
      .filter(([name, value]) => {
        const text = String(value ?? '').trim();
        const parts = (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
          .map(part => part.replace(/^0+(?=\d)/, ''))
          .filter(part => part.length > 1);
        return (
          parts.length > 0 &&
          !/^(?:yes|no|true|false|on|off)$/i.test(text) &&
          !(/dat(?:e|um|a)|fecha/i.test(name) && text.includes(year)) &&
          parts.filter(part =>
            there.includes(/^\p{L}+$/u.test(part) ? part.slice(0, 4) : part),
          ).length <
            parts.length / 2
        );
      })
      .map(([name]) => name);
  };

  const pdfTool: AntichatTool = {
    name: PDF_ACTION,
    description:
      'Fill in a PDF form, or merge, rotate, keep or delete pages of attached PDFs. It cannot reword the text in a PDF.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['fill_form', 'merge', 'keep_pages', 'delete_pages', 'rotate'],
        },
        files: {
          type: 'array',
          items: {type: 'string'},
          description: 'Names of the PDFs, in order',
        },
        pages: {type: 'string', description: 'Such as "1-3,5"'},
        degrees: {
          type: 'integer',
          description: 'Clockwise: 90 (usual), 180 or 270',
        },
        fields: {
          type: 'object',
          description: 'For fill_form: field name to value',
        },
      },
      required: ['action'],
    },
    kind: 'local',
    tier: 'deferred',
    timeoutMs: 60_000,
    example: {action: 'keep_pages', files: ['Report.pdf'], pages: '1-3'},
    normalize: args => {
      const action = String(args.action ?? (args.fields ? 'fill_form' : ''))
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      const files = list(first(args, ['files', 'file', 'name'])).map(String);
      const fields = object(args.fields ?? args.values);
      const pages = first(args, ['pages', 'page']);
      const turn = first(args, ['degrees', 'angle', 'rotation']);
      return {
        action: ACTIONS[action] ?? args.action,
        ...(files.length ? {files} : {}),
        ...(pages !== undefined
          ? {pages: Array.isArray(pages) ? pages.join(',') : String(pages)}
          : {}),
        ...(turn !== undefined ? {degrees: Number(turn)} : {}),
        ...(fields ? {fields} : {}),
      };
    },
    execute: (args, context) =>
      guarded(async () => {
        const fields = object(args.fields);
        const left =
          args.action === 'fill_form' && fields
            ? await unasked(args.files, fields, context.userText ?? '')
            : [];
        const invented =
          args.action === 'fill_form' && fields
            ? await unsaid(fields, context.userText ?? '')
            : [];
        if (invented.length && formSentBack !== context.userText) {
          formSentBack = context.userText ?? '';
          throw new EditError(
            `the user did not say ${invented.map(name => `"${fields![name]}" (${name})`).join(', ')}. Fill in only what the user wrote in this chat, with their words: "${(context.userText ?? '').slice(0, 300)}". Leave the other fields out`,
          );
        }
        formSentBack = '';
        const astray =
          args.action === 'fill_form' && fields ? misplaced(fields) : [];
        const again =
          args.action === 'fill_form' && fields
            ? twice(fields, context.userText ?? '')
            : [];
        const drop = [...left, ...invented, ...astray, ...again];
        const made = await service.pdf(session(), {
          action: args.action,
          files: args.files,
          pages: args.pages,
          degrees: args.degrees,
          fields: drop.length
            ? Object.fromEntries(
                Object.entries(fields!).filter(
                  ([name]) => !drop.includes(name),
                ),
              )
            : args.fields,
        });
        const said = context.userText ?? '';
        const open =
          args.action === 'fill_form'
            ? (await service.fields(made.file)).filter(
                field =>
                  !field.value &&
                  !left.includes(field.name) &&
                  // "newsletter: no" is an answer, not a gap.
                  !made.changes.includes(`${field.name}: no`),
              )
            : [];
        // A box is not "empty": it has no tick.
        const boxes = open
          .filter(field => field.type === 'checkbox')
          .map(field => field.name);
        const out = told(
          made,
          `Saved ${made.file.name}: ${made.changes.join('; ')}.${left.length ? ` Not ticked, because the user did not mention it: ${left.join(', ')}. Say so.` : ''}${astray.length ? ` Left out, because the form has no field for it: ${astray.map(name => fields![name]).join(', ')}. Say so.` : ''}${invented.length ? ` Left empty, because the user did not say it: ${invented.join(', ')}. Ask for it.` : ''}`,
        );
        return inEnglish(said) && onlyOneStep(said)
          ? {
              ...out,
              text: withSentence(
                out.text,
                args.action === 'fill_form'
                  ? filledSentence(
                      made.changes,
                      open
                        .filter(field => field.type !== 'checkbox')
                        .map(field => field.name),
                      [...left, ...boxes],
                      astray.map(name => String(fields![name])),
                    )
                  : `I ${made.changes.join(', ')}.`,
              ),
            }
          : out;
      }, 'The PDF was not changed'),
  };
  return [createTool, editTool, pdfTool];
}

const word = (description: string) => ({type: 'string', description});
const number = (description: string) => ({type: 'integer', description});

/**
 * What one edit looks like for each kind of file: typed and flat, so the
 * runtime's grammar holds a small model to it. The grammar only takes fields
 * in the order given here and Gemma writes them by alphabet, so they ARE in
 * alphabetical order, with "action" first.
 */
const EDIT_FIELDS: Record<Format, {ops: string[]; fields: object}> = {
  docx: {
    ops: [
      'replace_text',
      'set_paragraph',
      'add_paragraph',
      'add_section',
      'add_bullets',
      'delete_paragraph',
      'rewrite',
    ],
    fields: {
      after: number('add_…: paragraph it goes after; leave out for the end'),
      find: word('replace_text: the words now in the file'),
      heading: word('add_section: its heading'),
      items: {
        type: 'array',
        items: {type: 'string'},
        description: 'add_section, add_bullets: the bullet points',
      },
      paragraph: number('Number in front of the paragraph to change or delete'),
      replace: word('replace_text: the new words'),
      text: word(
        'The words of set_paragraph and add_paragraph, the text under the heading of add_section, or for rewrite the whole new text',
      ),
    },
  },
  xlsx: {
    ops: [
      'set_cell',
      'add_row',
      'delete_row',
      'add_total_row',
      'add_column',
      'rename_column',
    ],
    fields: {
      column: word('Header of the column'),
      formula: word('add_column: such as ={Price}*{Quantity}'),
      header: word('add_column, rename_column: the new header'),
      row: word('What the row is called, like the item or id in it'),
      sheet: word('Only when the file has several sheets'),
      value: {description: 'set_cell: the new value'},
      values: {
        type: 'object',
        description: 'add_row: column header to value',
      },
    },
  },
  pptx: {
    ops: [
      'set_title',
      'set_text',
      'add_bullet',
      'add_slide',
      'delete_slide',
      'replace_text',
    ],
    fields: {
      bullets: {
        type: 'array',
        items: {type: 'string'},
        description: 'add_slide: its points',
      },
      find: word('replace_text: the words now in the file'),
      replace: word('replace_text: the new words'),
      slide: number('Number of the slide'),
      text: word('New title, text or bullet'),
      title: word('add_slide: its title'),
    },
  },
};

const inOrder = (fields: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(fields).sort(([a], [b]) => (a < b ? -1 : 1)),
  );

/** What `create_file` says when a web page is asked for. */
const CREATE_PAGE = {
  description:
    'Make a web page the user can open and look at: one HTML file with everything in it.',
  name: 'File name ending in .html',
  content:
    'The complete HTML page, from <!DOCTYPE html> to </html>, with real text and a good-looking design that fits a phone screen. CSS goes in <style>, JavaScript (only if it does something) in <script>. Links to outside pictures, fonts and scripts do not work: use colours, gradients, emoji or inline <svg>.',
};

/** A page is changed by its source: this piece out, that one in. */
const ADDS =
  /(?<![\p{L}])(?:add|insert|put in|füge?|ergänze|añad\p{L}*|agrega\p{L}*|ajoute\p{L}*|aggiung\p{L}*|adicion\p{L}*|acrescent\p{L}*|voeg)(?![\p{L}])/iu;
const SWAPS =
  /(?<![\p{L}])(?:chang\p{L}*|replac\p{L}*|renam\p{L}*|instead|remov\p{L}*|delet\p{L}*|swap|turn|rewrit\p{L}*|translat\p{L}*|änder\p{L}*|ersetz\p{L}*|statt|entfern\p{L}*|cambi\p{L}*|reemplaz\p{L}*|quita\p{L}*|remplac\p{L}*|enlève|supprim\p{L}*|sostitu\p{L}*|troc\p{L}*|substitu\p{L}*|verander|vervang|verwijder)(?![\p{L}])/iu;
/** "Add a corn bread" takes no other bread off the list. */
const onlyAdds = (said: string) =>
  ADDS.test(said) && !SWAPS.test(said) && !asksToDelete(said);

const editPageDefinition = (tool: AntichatTool): ToolDefinition => ({
  type: 'function',
  function: {
    name: tool.name,
    description:
      'Change the HTML page: every edit takes one piece of its source out and puts another in. The version before is kept. Example edits: {"find":"<h1>Old</h1>","replace":"<h1>New</h1>"} or {"find":"<li>Milk</li>","add":"<li>Eggs</li>"}',
    parameters: {
      type: 'object',
      properties: {
        file: {type: 'string', description: 'Name of the file'},
        edits: {
          type: 'array',
          description: 'The changes, in order',
          items: {
            type: 'object',
            properties: {
              find: word(
                'A short piece of the source, copied exactly as it stands in the page, with its tags',
              ),
              replace: word('What stands there instead. To remove it: empty'),
              add: word(
                'Instead of replace, for something new: the lines that come right after the piece, which stays',
              ),
            },
            required: ['find'],
          },
        },
      },
      required: ['edits'],
    },
  },
});

function editDefinition(tool: AntichatTool, formats: Format[]): ToolDefinition {
  const ops = [...new Set(formats.flatMap(f => EDIT_FIELDS[f].ops))];
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: `${tool.description} Example edit: ${formats
        .map(format => EXAMPLES[format].split(' or ')[0])
        .join(' or ')}`,
      parameters: {
        type: 'object',
        properties: {
          file: {type: 'string', description: 'Name of the file'},
          edits: {
            type: 'array',
            description: 'The changes, in order',
            items: {
              type: 'object',
              properties: {
                action: {type: 'string', enum: ops},
                ...inOrder(
                  Object.assign({}, ...formats.map(f => EDIT_FIELDS[f].fields)),
                ),
              },
              required: ['action'],
            },
          },
        },
        required: ['edits'],
      },
    },
  };
}

const definition = (
  tool: AntichatTool,
  description = tool.description,
): ToolDefinition => ({
  type: 'function',
  function: {name: tool.name, description, parameters: tool.parameters},
});

/** The same tool, worded for a web page. */
function forPage(made: ToolDefinition, hasFiles: boolean): ToolDefinition {
  const properties = {
    ...(made.function.parameters.properties as Record<string, object>),
  };
  const {from, ...rest} = properties;
  return {
    ...made,
    function: {
      ...made.function,
      description: CREATE_PAGE.description,
      parameters: {
        ...made.function.parameters,
        properties: {
          ...rest,
          name: {type: 'string', description: CREATE_PAGE.name},
          content: {type: 'string', description: CREATE_PAGE.content},
          ...(hasFiles ? {from} : {}),
        },
        ...(hasFiles ? {} : {required: ['name', 'content']}),
      },
    },
  } as ToolDefinition;
}

/** Without the way to copy an existing text: the words have to change. */
function written(made: ToolDefinition): ToolDefinition {
  const properties = {
    ...(made.function.parameters.properties as Record<string, unknown>),
  };
  delete properties.from;
  return {
    ...made,
    function: {
      ...made.function,
      parameters: {
        ...made.function.parameters,
        properties,
        required: ['content', 'name'],
      },
    },
  } as ToolDefinition;
}

/** The tools this chat needs, with examples for the kinds of file it has. */
export function documentDefinitions(
  tools: AntichatTool[],
  files: Array<{name: string; kind: string}>,
  wants: {
    edit: boolean;
    file: boolean;
    pages: boolean;
    reword?: boolean;
    /** A web page is asked for. */
    page?: boolean;
  },
): ToolDefinition[] {
  const [create, edit, pdf] = tools;
  const out: ToolDefinition[] = [];
  const formats = [
    ...new Set(files.map(file => formatOf(file.name)).filter(Boolean)),
  ] as Format[];
  if (wants.edit && formats.length) {
    out.push(editDefinition(edit, formats));
  } else if (wants.edit && files.some(file => isPage(file.name))) {
    out.push(editPageDefinition(edit));
  }
  if (wants.pages && files.some(file => file.kind === 'pdf')) {
    out.push(definition(pdf));
  }
  if (wants.file) {
    const made = definition(create);
    out.push(
      wants.page
        ? forPage(made, files.length > 0)
        : wants.reword
          ? written(made)
          : made,
    );
  }
  return out;
}

export type {ToolContext};
