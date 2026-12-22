/**
 * Requests that leave nothing to decide: "Can I have this as a PDF?",
 * "change Ana Lima to Eva Costa", "remove page 2". The app makes the call
 * itself, so it takes a second instead of a minute and is always exact. Any
 * doubt, and the model answers as it always does.
 */
import type {FileRow} from '../files/FilesStore';
import {formatOf} from './edit';
import {retitled, slidesIn} from './edit/asked';
import {swapOf} from './edit/plain';
import {
  asksQuestion,
  asksForFigure,
  asksForFile,
  asksForText,
  asksTable,
  asksToCompute,
  asksToReword,
  inEnglish,
  ordersChange,
  translatesAll,
  rewritesAll,
  asksForTone,
} from './intent';
import {sentenceIn} from './said';
import {formatNamed, stemOf, type DocumentService} from './service';

export interface DirectCall {
  /** Null when there is nothing to call, only something to say. */
  tool: 'create_file' | 'edit_file' | 'pdf_action' | null;
  args: Record<string, unknown>;
  /** What to tell the user, when the message is in English. */
  say: {key: DirectAnswer; values: Record<string, string>} | null;
}
export type DirectAnswer =
  | 'converted'
  | 'made'
  | 'swapped'
  | 'retitled'
  | 'missing'
  | 'tooSmall';

/** Words that only ask for the thing itself, in the languages of the app. */
const FILLER = new Set(
  `can could may might i we you me us my our your please pls have get give send make put save export convert turn change
  download print create generate want need like would do is are there a an any way to as in into of from the this that it
  these them one file document doc docs format version copy instead thanks thank and now here so just hi hey ok okay for
  kann ich das als haben bitte mir die der den diese dieses datei dokument können sie du machen geben schicken umwandeln speichern ein eine einen
  me lo la puedes puedo dar en un una por favor este esta archivo documento convertir convierte guardar como el
  je peux avoir ça ce cette fichier le les s il te vous plaît plait peux tu donner convertir enregistrer comme est que
  kan ik dit deze het bestand krijgen hebben als van maken maak zet om naar graag alsjeblieft opslaan je mij
  posso ter isso este esta arquivo em um uma por favor converter salvar como você pode posso avere questo questa il in di puoi
  farmi per favore`
    .split(/\s+/)
    .filter(Boolean),
);
const FORMATS =
  /^(?:pdfs?|docx|words?|xlsx|excel|csv|spreadsheet|power|point|powerpoint|pptx|plain|html5?|web|webpage|website|page|site|webseite|text|txt|markdown|md|textdatei|tekstbestand|texto|texte|plano|brut)$/;

const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .normalize('NFC')
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/** Only these can be had word for word; slides have to be thought up. */
const KEEPS: Record<string, RegExp> = {
  pdf: /\.(?:docx|xlsx|csv|pptx|txt|md|html?)$/i,
  html: /\.(?:docx|pdf|pptx|txt|md|xlsx|csv)$/i,
  docx: /\.(?:pdf|pptx|txt|md|xlsx|csv|html?)$/i,
  xlsx: /\.csv$/i,
  txt: /\.(?:docx|pdf|pptx|md|xlsx|csv|html?)$/i,
  md: /\.(?:docx|pdf|pptx|txt|xlsx|csv)$/i,
  csv: /\.xlsx$/i,
};

function conversion(said: string, file: FileRow): DirectCall | null {
  const format = formatNamed(said);
  if (
    !format ||
    !KEEPS[format]?.test(file.name) ||
    !(asksForFile(said) || asksForText(said)) ||
    asksToReword(said)
  ) {
    return null;
  }
  const own = new Set(wordsOf(file.name));
  if (
    !wordsOf(said).every(
      word => FILLER.has(word) || FORMATS.test(word) || own.has(word),
    )
  ) {
    return null;
  }
  const name = `${stemOf(file.name)}.${format}`;
  return {
    tool: 'create_file',
    args: {name, from: file.name},
    say: {key: 'converted', values: {name, from: file.name}},
  };
}

const POINTS = /(?<![\p{L}])(?:that|this|it|those|these)(?![\p{L}])/iu;

/** The answer to these is a text to keep. */
const WRITES =
  /summar|overview|explain|write|list|draft|compare|key points|main points|zusammenfass|erklär|schreib|resum|résum|expli|escri|écri|riassum|spieg|scriv|samenvat|schrijf|leg uit/i;

/**
 * "Can I have this as a PDF?" after "Which job is this CV for?" or after "Make
 * this shorter": the CV. After "Summarise it", or a list or table of points:
 * that text.
 */
const meansFile = (
  said: string,
  file: FileRow,
  before: string,
  asked: string,
): boolean =>
  (!!file.made &&
    (asksToReword(asked) ||
      asksForTone(asked) ||
      rewritesAll(asked) ||
      translatesAll(asked))) ||
  (asksQuestion(asked) &&
    !WRITES.test(asked) &&
    // "Put that in a PDF" points at what was just said.
    !/(?<![\p{L}])(?:that|those|these)(?![\p{L}])/iu.test(said) &&
    !/^\s*\|.+\|\s*$/m.test(before) &&
    (before.match(/^\s*(?:[-*•]|\d+[.)])\s/gm) ?? []).length < 3);

/** "Put that in a Word document" after a table of totals: the table. */
function fromAnswer(
  said: string,
  file: FileRow,
  before: string,
  /** The message that answer was for. */
  asked: string,
): DirectCall | null {
  if (meansFile(said, file, before, asked)) {
    return null;
  }
  const format = formatNamed(said);
  const table = /^\s*\|.+\|\s*$/m.test(before);
  if (
    !format ||
    format === 'pptx' ||
    (!table &&
      (before.length < 400 || format === 'xlsx' || format === 'csv')) ||
    !POINTS.test(said) ||
    !(asksForFile(said) || asksForText(said)) ||
    asksToReword(said) ||
    !wordsOf(said).every(word => FILLER.has(word) || FORMATS.test(word))
  ) {
    return null;
  }
  const name = `${stemOf(file.name)} summary.${format}`;
  return {
    tool: 'create_file',
    args: {name, from: 'last answer'},
    say: {key: 'made', values: {name}},
  };
}

/** Nothing before the order that narrows it down ("in section 2, …"). */
const PLAIN_ORDER =
  /^\s*(?:(?:please|can you|could you|now)[,\s]+)*(?:in (?:the|my|this) (?:word |excel |powerpoint )?(?:file|document|doc|cv|letter|presentation|slides|sheet|spreadsheet)[,\s]+)?(?:(?:please|can you|could you)[,\s]+)*(?:replace|swap|change|rename|correct)\s/iu;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function swap(said: string, file: FileRow, lines: string[]): DirectCall | null {
  const format = formatOf(file.name);
  if (format === 'pptx') {
    const [title] = (retitled(slidesIn(lines), said) ?? []) as Array<{
      slide: number;
      text: string;
    }>;
    if (title) {
      return {
        tool: 'edit_file',
        args: {file: file.name, edits: [title]},
        say: {
          key: 'retitled',
          values: {number: String(title.slide), title: title.text},
        },
      };
    }
  }
  const pair = PLAIN_ORDER.test(said) ? swapOf(lines, said) : null;
  // A name or a figure, not a word that may mean many things.
  if (
    !pair ||
    !/[\p{Lu}\d]/u.test(pair.find) ||
    !/^[\p{Lu}\d]/u.test(pair.replace)
  ) {
    return null;
  }
  const texts = lines
    .filter(line => !/^Sheet "/.test(line))
    .flatMap(line =>
      format === 'xlsx'
        ? line
            .split(/\s{2,}(?=[A-Z]{1,3}\d+=)/)
            .map(cell => cell.replace(/^[A-Z]{1,3}\d+=/, ''))
        : [
            line.replace(
              /^\s*(?:\d+ (?:\[(?:heading \d[^\]]*|title|subtitle|bullet)\] )?|slide \d+: |- )/i,
              '',
            ),
          ],
    );
  const whole = (text: string) =>
    new RegExp(`(?<![\\p{L}\\p{N}])${escape(text)}(?![\\p{L}\\p{N}])`, 'gu');
  const count = (text: string) =>
    texts.reduce((n, one) => n + (one.match(whole(text))?.length ?? 0), 0);
  const times = count(pair.find);
  const inside = texts.join('\n').split(pair.find).length - 1;
  // "Ann" is in "Anna", "5" in "15" and in a date: the model looks closer.
  if (!times || inside !== times || (/\d/.test(pair.find) && times > 1)) {
    return null;
  }
  if (
    format === 'xlsx' &&
    // The name of a column says what to do with its cells, not with itself.
    (times > 1 || cellsOfHeader(lines).includes(pair.find.toLowerCase()))
  ) {
    return null;
  }
  const edits = [
    {action: 'replace_text', find: pair.find, replace: pair.replace, all: true},
  ];
  const [was, now] = [pair.find.split(' '), pair.replace.split(' ')];
  if (was.length === 2 && now.length === 2) {
    // "Ana Lima" is "Ana" and "Ms Lima" further down.
    const rest = texts.map(text => text.replace(whole(pair.find), ''));
    if (
      rest.some(text => text.match(whole(was[0]))) ||
      rest.some(text => text.match(whole(was[1])))
    ) {
      return null;
    }
  }
  return {
    tool: 'edit_file',
    args: {file: file.name, edits},
    say: {
      key: 'swapped',
      values: {find: pair.find, replace: pair.replace, name: file.name},
    },
  };
}

const NAMES =
  /(?:[Rr]eplace|[Ss]wap|[Cc]hange|[Rr]ename|[Cc]orrect)\s+["“]?(\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)+)["”]?\s+(?:to|into|with|by)\s+\S/u;

/** "Change Ana Lima to …" when neither word is anywhere in the file. */
function missing(
  said: string,
  file: FileRow,
  lines: string[],
): DirectCall | null {
  const find = PLAIN_ORDER.test(said) ? NAMES.exec(said)?.[1] : undefined;
  if (!find || lines.length === 0) {
    return null;
  }
  const there = new Set(wordsOf(lines.join('\n')));
  return wordsOf(find).some(word => there.has(word))
    ? null
    : {
        tool: null,
        args: {},
        say: {key: 'missing', values: {find, name: file.name}},
      };
}

const cellsOfHeader = (lines: string[]): string[] =>
  (lines.find(line => /^A1=/.test(line)) ?? '')
    .split(/\s{2,}(?=[A-Z]{1,3}\d+=)/)
    .map(cell =>
      cell
        .replace(/^[A-Z]{1,3}\d+=/, '')
        .trim()
        .toLowerCase(),
    );

const PAGE_ORDER =
  /^\s*(?:(?:please|can you|could you)[,\s]+)*(delete|remove|take out|keep(?: only)?|only keep|rotate|turn)\s+(?:only\s+)?(?:the\s+)?pages?\s+(\d+(?:\s*(?:-|–|to|,|and)\s*\d+)*)(?:\s+(?:to the\s+)?(left|right|upside down))?(?:\s+(?:from|of|in) (?:the|this|my) (?:pdf|file|document))?\s*(?:please)?[.!?]?\s*$/iu;
const MERGE =
  /^\s*(?:(?:please|can you|could you)[,\s]+)*(?:merge|combine|join)\s+(?:(?:these|the|both|all|two|three|my|this|them|pdfs?|files?|documents?|together|into|one|a|single|in)\s*)+[.!?]?\s*$/iu;

function pages(said: string, pdfs: FileRow[]): DirectCall | null {
  if (pdfs.length > 1) {
    return MERGE.test(said)
      ? {
          tool: 'pdf_action',
          args: {action: 'merge', files: pdfs.map(file => file.name)},
          say: null,
        }
      : null;
  }
  const [, verb, which, way] = PAGE_ORDER.exec(said) ?? [];
  if (!verb || !which || !pdfs[0]) {
    return null;
  }
  const list = which
    .replace(/\s*(?:–|to)\s*/giu, '-')
    .replace(/\s*(?:,|and)\s*/giu, ',')
    .replace(/\s+/g, '');
  const action = /rotate|turn/i.test(verb)
    ? 'rotate'
    : /keep/i.test(verb)
      ? 'keep_pages'
      : 'delete_pages';
  return {
    tool: 'pdf_action',
    args: {
      action,
      files: [pdfs[0].name],
      pages: list,
      ...(action === 'rotate'
        ? {
            degrees: /left/i.test(way ?? '')
              ? 270
              : /upside/i.test(way ?? '')
                ? 180
                : 90,
          }
        : {}),
    },
    say: null,
  };
}

/** The call this message asks for, when it is beyond doubt. */
export async function directCall(
  service: Pick<DocumentService, 'files' | 'outline'>,
  sessionId: string | null,
  message: string,
  /** The answer before this message: "this" may be that text. */
  before: string,
  /** The message that answer was for. */
  asked = '',
): Promise<DirectCall | null> {
  const said = message.trim();
  if (!said || said.length > 160 || said.includes('\n')) {
    return null;
  }
  const files = await service.files(sessionId);
  const pdfs = files.filter(file => /\.pdf$/i.test(file.name));
  if (pdfs.length === files.length && pdfs.length > 0) {
    const call = pages(said, pdfs);
    if (call) {
      return call;
    }
  }
  if (files.length !== 1) {
    return null;
  }
  const [file] = files;
  const answer = fromAnswer(said, file, before, asked);
  if (answer) {
    return answer;
  }
  // "That" is the answer before it, unless the file is named or was just made.
  const named =
    /(?<![\p{L}])(?:file|document|attachment|original)(?![\p{L}])/iu.test(
      said.replace(/(?:word|excel|pdf|csv)\s+(?:file|document)/giu, ''),
    ) ||
    wordsOf(stemOf(file.name)).some(
      word => word.length > 1 && wordsOf(said).includes(word),
    );
  const call =
    !before ||
    named ||
    (file.made && before.length < 400) ||
    meansFile(said, file, before, asked)
      ? conversion(said, file)
      : null;
  const lines =
    !call && formatOf(file.name) ? ((await service.outline(file)) ?? []) : [];
  const found = call ?? swap(said, file, lines) ?? missing(said, file, lines);
  if (!found || inEnglish(said)) {
    return found;
  }
  return found.tool ? {...found, say: null} : null;
}

/**
 * File work the app has no call for and the smallest models get wrong: making
 * or changing a file, working something out from a spreadsheet.
 */
export async function beyondStandIn(
  service: Pick<DocumentService, 'files'>,
  sessionId: string | null,
  message: string,
): Promise<DirectCall | null> {
  const files = await service.files(sessionId);
  const sheet = files.some(file => /\.(?:xlsx|csv|tsv)$/i.test(file.name));
  const form = files.some(file => (file.data?.fields?.length ?? 0) > 0);
  return asksForFile(message) ||
    (files.length > 0 &&
      (asksForText(message) ||
        ordersChange(message, false) ||
        ordersChange(message, true))) ||
    (form && /(?<![\p{L}])fill/iu.test(message)) ||
    (sheet &&
      (asksForFigure(message) ||
        (asksTable(message) && asksToCompute(message)) ||
        /(?<![\p{L}])(?:most|least|best|worst|highest|lowest|biggest|smallest|more|less)(?![\p{L}])/iu.test(
          message,
        )))
    ? {tool: null, args: {}, say: {key: 'tooSmall', values: {}}}
    : null;
}

interface Reply {
  content?: string;
  text?: string;
  tool_calls?: unknown[];
}
type Completion<P, D, R> = (
  params: P,
  onData?: (data: D) => void,
) => Promise<R>;

/**
 * An engine whose first answer is the call the app worked out, and whose
 * second is the sentence that goes with it. When the call fails, the real
 * engine starts over as if nothing had been tried.
 */
export function withDirectCall<
  P extends {messages?: unknown[]; tools?: unknown},
  D,
  R,
  E extends {completion: Completion<P, D, R>},
>(
  engine: E,
  /** Without tools only a sentence can come of it. */
  plan: (tools: boolean) => Promise<DirectCall | null>,
  say: (key: DirectAnswer, values: Record<string, string>) => string,
): E {
  let step = 0;
  let call: DirectCall | null = null;
  const own: Completion<P, D, R> = async (params, onData) => {
    step += 1;
    if (step === 1) {
      const names = (
        (params.tools ?? []) as Array<{function?: {name?: string}}>
      ).map(tool => tool.function?.name);
      call = await plan(names.length > 0).catch(() => null);
      if (call?.say && !call.tool) {
        const text = say(call.say.key, call.say.values);
        call = null;
        onData?.({token: text, content: text} as D);
        return {content: text, text} as Reply as R;
      }
      if (call?.tool && names.includes(call.tool)) {
        return {
          content: '',
          text: '',
          tool_calls: [
            {
              id: 'call_direct',
              type: 'function',
              function: {
                name: call.tool,
                arguments: JSON.stringify({...call.args, direct: true}),
              },
            },
          ],
        } as Reply as R;
      }
      call = null;
    }
    const before = params.messages?.[params.messages.length - 1] as
      | {role?: string; content?: string}
      | undefined;
    const known = before?.role === 'tool' && sentenceIn(before.content ?? '');
    if (known) {
      onData?.({token: known, content: known} as D);
      return {content: known, text: known} as Reply as R;
    }
    if (call && step === 2) {
      const last = params.messages?.[params.messages.length - 1] as
        | {role?: string; content?: string}
        | undefined;
      const worked = /^(?:Saved|Made) /.test(last?.content ?? '');
      if (worked && call.say) {
        const text = say(call.say.key, call.say.values);
        onData?.({token: text, content: text} as D);
        return {content: text, text} as Reply as R;
      }
      if (!worked) {
        params = {...params, messages: params.messages?.slice(0, -2)};
      }
    }
    return engine.completion(params, onData);
  };
  // Everything else (stopping, its own state) stays the engine's.
  return new Proxy(engine, {
    get: (target, key) => {
      if (key === 'completion') {
        return own;
      }
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
