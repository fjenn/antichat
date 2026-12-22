/**
 * What attached files add to a request.
 *
 *  - Small files are put in whole, in a `session` block at the end of the
 *    system message: it changes only when a file is added, so the prompt
 *    prefix stays cached from turn to turn.
 *  - Large files are searched with the user's message and the best excerpts
 *    ride on that message (`turnContext`), each with its file and page, so
 *    the answer can cite the page.
 *  - Spreadsheets appear as a schema; numbers come from `sql_query`.
 *  - Images go to a vision model through upstream's `imageUris`; without one
 *    the text OCR read from them is put in like a small file.
 */
import {hasFreshTerm, hasStableGuard} from '../search/decision';
import {setWholeFiles} from './visible';
import {
  asksForFigure,
  asksForOther,
  asksQuestion,
  asksTable,
  asksForFile,
  inEnglish,
  languageOf,
  asksForPage,
  namesLanguage,
  writtenIn,
  ordersChange,
  openOrder,
  ordersFile,
  asksForText,
  slidesWanted,
  speaksOf,
  tells,
  otherTopic,
  rewritesAll,
  translatesAll,
} from '../documents/intent';
import {sectionHint, SHORTER} from '../documents/edit/section';
import {translation, type WholeText} from '../documents/translation';
import type {EmbedderProvider} from '../memory/embeddings/types';
import {familyProfile, isSmallModel} from '../prompt/modelFamily';
import {thinkingParams} from '../prompt/thinking';
import type {
  ChatMessage,
  Contribution,
  RequestContext,
  RequestProvider,
  ToolDefinition,
  RequestDraft,
} from '../prompt/types';
import type {PdfField} from '../documents/pdf';
import {isPage} from '../documents/edit/page';
import {citeRule, where} from './cite';
import {newestVersions, type FileRow, type FilesStore} from './FilesStore';
import {fileBudgetFor, limit, type FileLimit} from './limits';
import {
  asksForOverview,
  retrieveChunks,
  spreadChunks,
  type RetrievedChunk,
} from './retrieval';
import {describeTables} from './sql';
import {SEARCH_FILES_DEFINITION, SQL_QUERY_DEFINITION} from './tools';

export const FILES_PROVIDER_ID = 'antichat.files';

/** What the provider needs from `engine/documents`. */
export interface DocumentsForChat {
  /** The message asks for a file. */
  wanted(userText: string): boolean;
  definitions(
    files: FileRow[],
    wantsFile: boolean,
    userText: string,
  ): ToolDefinition[];
  /** An Office file as numbered lines, the way edits point at them. */
  outline(file: FileRow): Promise<string[] | null>;
  fields(file: FileRow): Promise<PdfField[]>;
  /** The text of a file in Markdown, without line numbers. */
  markdown(file: FileRow): Promise<string>;
  /** A request with file tools goes out. */
  onTurn(
    context: RequestContext,
    wantsFile: boolean,
    order?: string,
    /** The file whose whole text the answer is to replace. */
    rewrites?: {file: FileRow; text: string; translated: boolean},
  ): void;
}

const withFiles = new WeakSet<object>();
const withFileTools = new WeakSet<object>();
/** The message changes an Office file. */
const withChange = new WeakSet<object>();

/** The answer is all there is to do: no tool can help with it. */
const soleMessage = new WeakMap<object, WholeText>();

/** The chat of this request has files (known once this provider ran). */
export const hasFiles = (context: RequestContext): boolean =>
  withFiles.has(context);
/** This request offers tools for files. */
export const hasFileTools = (context: RequestContext): boolean =>
  withFileTools.has(context);

export interface FilesRequestMeta {
  /** Files whose whole text is in the prompt. */
  inline: string[];
  /** Files that are searched. */
  searched: string[];
  tables: string[];
  images: string[];
  /** The excerpts added for this message, for citation chips. */
  excerpts: Array<{
    n: number;
    fileId: string;
    name: string;
    chunkId: number;
    pageStart: number;
    pageEnd: number;
    how: RetrievedChunk['how'];
  }>;
  semantic: boolean;
  limits: FileLimit[];
  tokens: {inline: number; excerpts: number};
}

export interface FilesProviderOptions {
  store: FilesStore;
  /** Making and changing files (`engine/documents`). */
  documents?: DocumentsForChat;
  embedder?: EmbedderProvider;
  /** A vision model is loaded right now. */
  visionActive?: () => boolean;
  /** Files of the chat's project also count (default true). */
  projectFiles?: boolean;
}

function wholeText(file: FileRow): string {
  const pages = file.data.pages ?? [];
  const label = file.data.pageLabel ?? 'page';
  // The number printed on a slide is no text of it.
  const textOf = (page: {page: number; text: string}) =>
    label === 'slide'
      ? page.text
          .split('\n')
          .filter(line => line.trim() !== String(page.page))
          .join('\n')
      : page.text;
  const body =
    pages.length <= 1
      ? (pages[0]?.text ?? '')
      : pages
          .map(
            page =>
              `[${label} ${page.page}${page.title ? `: ${page.title}` : ''}]\n${textOf(page)}`,
          )
          .join('\n\n');
  return `<file name="${file.name}">\n${body}\n</file>`;
}

function describeFields(file: FileRow, fields: PdfField[]): string {
  const lines = fields.slice(0, 60).map(field => {
    const about = [
      field.type === 'checkbox' ? 'yes or no' : '',
      field.options ? `one of: ${field.options.slice(0, 12).join(', ')}` : '',
      field.value ? `now: ${field.value}` : '',
    ].filter(Boolean);
    return `- ${field.name}${about.length ? ` (${about.join('; ')})` : ''}`;
  });
  return `${file.name} is a form. Its fields, for pdf_action fill_form:\n${lines.join('\n')}`;
}

const RESEARCH =
  /(?<![\p{L}\p{N}])(?:research\w*|sources?|statistics|look\w* up|find out|online|internet|web|recherch\w*|quellen|investig\w*|fuentes|pesquis\w*|fontes|ricerc\w*|fonti|onderzoek\w*|bronnen)(?![\p{L}\p{N}])/iu;

/** Tools a model picks for lack of a better idea when it must pick one. */
const DISTRACTING = new Set([
  'web_search',
  'read_url',
  'save_memory',
  'forget_memory',
  'calculator',
  'convert_units',
  'date_time',
  'set_timer',
]);

/**
 * When a call is required, the tools that have nothing to do with the order
 * go: small models otherwise search the web for "make it shorter".
 */
function onlyNeeded(
  draft: RequestDraft,
  context: RequestContext,
): RequestDraft {
  const sole = soleMessage.get(context);
  if (sole) {
    // The text stands in the last message. The chat before it, memories and
    // standing instructions only make a small model answer in English again.
    return {
      ...draft,
      tools: [],
      messages: [
        {role: 'system', content: sole.system},
        {role: 'user', content: sole.user},
      ],
    };
  }
  const params = draft.params as {tool_choice?: string};
  const verdict = (
    draft.meta.tools as {verdict?: {decision?: string; reason?: string}}
  )?.verdict;
  const text = context.userText;
  if (
    !withFileTools.has(context) ||
    params.tool_choice !== 'required' ||
    verdict?.decision === 'force' ||
    verdict?.reason === 'has_url' ||
    RESEARCH.test(text) ||
    (hasFreshTerm(text) && !hasStableGuard(text))
  ) {
    return draft;
  }
  return {
    ...draft,
    tools: draft.tools.filter(
      ({function: {name}}) =>
        !DISTRACTING.has(name) &&
        // "Add how much each one costs" is a column, not a query.
        !(name === 'sql_query' && withChange.has(context)) &&
        !(name === 'search_tools' && withChange.has(context)),
    ),
  };
}

/**
 * "A dark background please", "bigger buttons", "center the title": about
 * a page almost everything that is no question is a change.
 */
const changesPage = (said: string): boolean =>
  !asksQuestion(said) &&
  !asksForPage(said) &&
  !/[?？؟]\s*$/.test(said.trim()) &&
  /(?<![\p{L}])(?:make|use|give|put|set|move|cent(?:er|re)|align|turn|want|need|background|colou?rs?|fonts?|buttons?|bigger|smaller|larger|darker|brighter|lighter|dark|mach\p{L}*|farbe\p{L}*|hintergrund|haz\p{L}*|pon\p{L}*|fondo|color\p{L}*|mets|rends|couleurs?|fond|maak|zet|kleur\p{L}*|achtergrond|fai|metti|sfondo|colore|põe|coloca|cor)(?![\p{L}])/iu.test(
    said,
  );

const ALSO =
  /(?<![\p{L}])(?:also|too|as well|auch|también|aussi|também|anche|ook)(?![\p{L}])/iu;

/** An order, or news about something in the file: "Malik has paid". */
const changes = (userText: string, seen: string): boolean =>
  ordersChange(userText, false) ||
  (tells(userText) &&
    (speaksOf(userText, seen) ||
      // "They also learn to swim": new, so the file has no word of it.
      ALSO.test(userText) ||
      // "I live in Ghent now"
      /(?<![\p{L}])(?:now|from now on|instead|these days|jetzt|ahora|maintenant|agora|adesso|nu)(?![\p{L}])/iu.test(
        userText,
      )));

const mustCall = (
  userText: string,
  tools: ToolDefinition[] = [],
  /** What the files say, as far as the model sees it. */
  seen = '',
  /** A change to a page. */
  page = false,
): Pick<Contribution, 'params'> =>
  ordersFile(userText) ||
  ((asksForFigure(userText) ||
    (asksTable(userText) && speaksOf(userText, seen))) &&
    tools.some(tool => tool.function.name === 'sql_query')) ||
  tools.some(
    ({function: {name}}) =>
      (name === 'edit_file' && (page || changes(userText, seen))) ||
      (name === 'pdf_action' && ordersChange(userText, true)),
  )
    ? {params: {tool_choice: 'required'} as Contribution['params']}
    : {};

/** The message before this one, when it never got an answer (stopped). */
function unanswered(messages: readonly ChatMessage[]): string | null {
  const users = messages.flatMap((message, at) =>
    message.role === 'user' ? [at] : [],
  );
  const [before, now] = users.slice(-2);
  return now !== undefined &&
    messages
      .slice(before + 1, now)
      .every(
        ({role, content}) =>
          role === 'assistant' &&
          !(typeof content === 'string' && content.trim()),
      )
    ? textsOfUser([messages[before]])[0]
    : null;
}

/**
 * "In a Word document.", right after the news: the file is about the last
 * answer, not about the sleep tracker made earlier in the chat.
 */
function lastTopic(context: RequestContext, files: FileRow[]): string[] {
  const said = context.userText ?? '';
  const answer = [...context.messages]
    .reverse()
    .find(message => message.role === 'assistant');
  const text = typeof answer?.content === 'string' ? answer.content : '';
  const before = textsOfUser(context.messages).slice(-2)[0] ?? '';
  const names = files.flatMap(file => [
    file.name.toLowerCase(),
    file.name.replace(/\.[^.]+$/, '').toLowerCase(),
  ]);
  const own = said
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter(word => word.length > 2 && !SMALL_WORDS.has(word));
  if (
    own.length > 4 ||
    text.trim().length < 150 ||
    names.some(name => said.toLowerCase().includes(name)) ||
    /(?<![\p{L}])(?:sheet|table|slides?|presentation|tracker|spreadsheet|excel|powerpoint|deck|file|these|those)(?![\p{L}])/iu.test(
      said.replace(/(?:word|pdf)\s+(?:file|document)/giu, ''),
    )
  ) {
    return [];
  }
  return [
    `The new file holds what your last answer says${before ? ` (about "${before.slice(0, 80)}")` : ''}, not the text of ${files
      .slice(-3)
      .map(file => file.name)
      .join(', ')}.`,
  ];
}
const SMALL_WORDS = new Set(
  'the and put this that into word document documents file files pdf docx please can you make create one new with for doc'.split(
    ' ',
  ),
);

const textsOfUser = (messages: readonly ChatMessage[]): string[] =>
  messages
    .filter(message => message.role === 'user')
    .map(message =>
      typeof message.content === 'string'
        ? message.content
        : (message.content as Array<{type?: string; text?: string}>)
            .map(part => (part.type === 'text' ? part.text : ''))
            .join(' '),
    );

const MAKE_HINT =
  'The user wants a finished file. Call create_file now with the complete text, in the language of the request, from what you know. Do not ask for details first; only names, addresses and dates you do not know become placeholders like [name].';
/** "Please create an HTML website": a page about nothing in particular. */
const noTopic = (asked: string): boolean =>
  asked
    .toLowerCase()
    .replace(
      /(?<![\p{L}])(?:please|can|could|you|me|us|for|make|create|build|design|code|write|generate|an?|the|one|new|simple|basic|nice|small|little|modern|single|html5?|css|web|site|website|webpage|page|landing|home|file|just|some|i|want|need|would|like)(?![\p{L}])/gu,
      ' ',
    )
    .replace(/[^\p{L}\p{N}]+/gu, '').length === 0;
const makeHint = (asked = ''): string => {
  const language = languageOf(asked);
  const slides = slidesWanted(asked);
  if (asksForPage(asked)) {
    return `The user wants a finished web page. Call create_file now with the complete HTML, its text in ${language ?? 'the language of the request'}, from what you know. Do not ask for details first. Do not invent contact details.${noTopic(asked) ? ' No topic was given: choose one yourself, such as a small local café, and fill the page with real-looking text about it.' : ''}`;
  }
  return `${MAKE_HINT.replace('the language of the request', language ?? 'the language of the request')}${slides ? ` Write all ${slides} slides, each one a line "## Title" and then 3 to 5 bullets.` : ''}`;
};
const PAGES_HINT =
  'If this asks for something to be done with the pages or the form, call pdf_action now. "Rotate" alone means 90 degrees.';
const CONVERT_HINT =
  'To turn an attached file into another format, call create_file with "from" and no content; that copies the text as it is. If the text must change too, write the whole new text in "content" instead.';
const EDIT_HINT =
  'If this asks for a change to the file, call edit_file now with all of it; do not ask which file or which words. To reword one paragraph of a Word document use "set_paragraph" with its number; only for the whole document use "rewrite" with the whole new text.';

const PAGE_EDIT_HINT =
  'If this asks for a change to the page, call edit_file now with all of it. "find" is a short piece copied from the page above, and "replace" is that piece with the change in it; for something new, give "add" instead of "replace". Colours, sizes and fonts are in <style>. What is no longer true is replaced where it stands, not added next to it. Change only what was asked for.';

const NEWS_HINT =
  'The user says what is true now; the file still says the old thing. Put it in the file now with edit_file: change every line or cell it makes wrong. Take a row or line out when it no longer belongs.';

const ALSO_HINT =
  'The user tells of something more that belongs in the file. Add it now with edit_file, in the words of the file, next to the things like it: a bullet with add_bullets, a point with add_bullet, a line with add_paragraph and "after". Change nothing else.';

const ANSWER_ONLY = 'Answer with the new text only.';
const rewriteMessages = (userText: string, text: string): WholeText => {
  const order = userText.trim().replace(/[.!]*$/, '.');
  if (translatesAll(userText)) {
    return translation(order, text);
  }
  const shorter = SHORTER.test(userText);
  const how = shorter
    ? 'Write a new version of the text below that is half as long: keep every "#" heading on its own line, say each thing in a few words and leave out what matters least.'
    : 'Write a new version of the text below that sounds the way the user asks. Do not copy a sentence: put every one in new words. Headings, names, dates, times and figures stay exactly as written.' +
      (/(?<![\p{L}])sign(?:ed)?(?![\p{L}])/iu.test(userText)
        ? ' Only the name at the end is the new one.'
        : '');
  return {
    system: `You are an editor who ${shorter ? 'makes texts shorter' : 'rewrites texts'}. ${ANSWER_ONLY}`,
    user: `${order} ${how} ${ANSWER_ONLY}\n\n${text}`,
  };
};

const filesBlock = (blocks: string[]) => ({
  id: 'files',
  slot: 'session' as const,
  // After project (40) and memory (50-60) blocks: the largest and least
  // stable block goes last.
  order: 90,
  text: blocks.join('\n\n'),
});

const ASKS_IN_ENGLISH =
  /(?<![\p{L}])(?:what|which|who|whose|where|when|why|how|should|does|did)(?![\p{L}])/iu;
/** An English question about a Spanish CV gets an English answer. */
export const answerIn = (said: string, text: string): string[] => {
  const asks =
    (asksQuestion(said) || /\?\s*$/.test(said)) &&
    !asksForFile(said) &&
    !namesLanguage(said);
  const theirs = asks
    ? (languageOf(said) ??
      (inEnglish(said) || ASKS_IN_ENGLISH.test(said) ? 'English' : null))
    : null;
  const other = theirs ? writtenIn(text.slice(0, 3000)) : null;
  return theirs && other && other !== theirs ? [`Answer in ${theirs}`] : [];
};
const UNMENTIONED =
  'No word of this question occurs in the files. Unless a passage below plainly answers it in other words or another language, say that the files do not mention it, and do not conclude it from something else.';
const TABLE_RULE =
  'For any count, sum, average, minimum, maximum or ranking over a table, call sql_query (SQLite) and report its result. Never work a figure out yourself.';

export function createFilesProvider(
  options: FilesProviderOptions,
): RequestProvider {
  const {store} = options;

  /**
   * What the model reads of a file that fits. A Word or Excel file is shown
   * as numbered lines or cells, so a change can say where it belongs.
   */
  const textOf = async (
    file: FileRow,
    maxChars: number,
    toChange: boolean,
  ): Promise<string | null> => {
    const plain = file.data.pages ? wholeText(file) : null;
    if (isPage(file.name) && toChange && options.documents) {
      const source = (
        (await options.documents.outline(file).catch(() => null)) ?? []
      ).join('\n');
      return source && source.length < maxChars
        ? `<file name="${file.name}">\n${source}\n</file>`
        : plain;
    }
    const sheet = file.kind === 'xlsx' || (file.kind === 'csv' && toChange);
    if (!options.documents || (file.kind !== 'docx' && !sheet)) {
      return plain;
    }
    if (!plain && !sheet) {
      return null;
    }
    try {
      const lines = await options.documents.outline(file);
      const text = lines?.join('\n') ?? '';
      const cut = file.kind === 'docx' && (lines?.length ?? 0) >= 200;
      return text && !cut && text.length < maxChars
        ? `<file name="${file.name}">\n${text}\n</file>`
        : plain;
    } catch {
      return plain;
    }
  };

  /** A request that names a section of the one Word file says which lines. */
  const editHint = async (
    files: FileRow[],
    said: string,
    news: boolean,
  ): Promise<string> => {
    const hint =
      tells(said) && ALSO.test(said) ? ALSO_HINT : news ? NEWS_HINT : EDIT_HINT;
    if (files.every(file => isPage(file.name) || file.kind === 'image')) {
      return PAGE_EDIT_HINT;
    }
    const word = files.filter(file => file.kind === 'docx');
    try {
      const lines =
        word.length === 1 ? await options.documents?.outline(word[0]) : null;
      return (lines && sectionHint(lines, said)) || hint;
    } catch {
      return hint;
    }
  };

  const contribute = async (
    context: RequestContext,
  ): Promise<Contribution | void> => {
    const {documents} = options;
    let wantsFile = documents?.wanted(context.userText) ?? false;
    const sessionId = context.session.id;
    if (!sessionId) {
      return;
    }
    // Files attached in the composer of a new chat now belong to this chat.
    await store.adoptDrafts(sessionId);
    let files = await store.list(sessionId);
    if (options.projectFiles !== false && context.session.projectId) {
      const own = new Set(files.map(file => file.id));
      files = [
        ...(await store.listForProject(context.session.projectId)).filter(
          file => !own.has(file.id),
        ),
        ...files,
      ];
    }
    files = newestVersions(files.filter(file => file.status === 'ready'));
    // "As plain text" is a file when there is one to turn into it.
    wantsFile ||= files.length > 0 && asksForText(context.userText);
    // "Make it about wasps instead", after a report about bees was stopped:
    // that is the report, not the file from earlier in the chat.
    const previous =
      unanswered(context.messages) ??
      (otherTopic(context.userText)
        ? textsOfUser(context.messages).slice(-2)[0]
        : '');
    const stopped = openOrder(previous, context.userText);
    const anew =
      !!stopped &&
      !/(?<![\p{L}])(?:this|that|these|it|attached|my)(?![\p{L}])/iu.test(
        previous,
      );
    if (files.length === 0 || anew) {
      const order = wantsFile
        ? context.userText
        : openOrder(
            textsOfUser(context.messages).slice(-2)[0] ?? '',
            context.userText,
          );
      if (!order || !documents) {
        return;
      }
      withFileTools.add(context);
      documents.onTurn(context, true, order);
      return {
        tools: documents.definitions([], true, order),
        turnContext: [makeHint(order)],
        ...mustCall(order),
      };
    }
    withFiles.add(context);
    withFileTools.add(context);

    const {runtime} = context;
    // A server model reads files on the server: the phone's class does not limit them.
    const budget = fileBudgetFor(
      runtime.remote ? 'D' : runtime.deviceClass,
      runtime.nCtx,
    );
    // An estimate on purpose: tokenising whole files on every send is slow,
    // and context fitting (order 900) has the last word on what fits.
    const perToken = familyProfile(runtime.family).charsPerToken;
    const count = (text: string) => Math.ceil(text.length / perToken);
    const vision = options.visionActive?.() ?? false;
    // The smallest model loses half of a file it sends back translated. What
    // it writes in the chat is good, and the app makes a file of that.
    const inChat =
      !!documents &&
      isSmallModel(runtime) &&
      files.length === 1 &&
      ((/^(?:docx|pptx)$/.test(files[0].kind) &&
        translatesAll(context.userText)) ||
        (files[0].kind === 'docx' &&
          rewritesAll(context.userText) &&
          !sectionHint(
            (await documents.outline(files[0]).catch(() => null)) ?? [],
            context.userText,
          )));
    const meta: FilesRequestMeta = {
      inline: [],
      searched: [],
      tables: [],
      images: [],
      excerpts: [],
      semantic: false,
      limits: [],
      tokens: {inline: 0, excerpts: 0},
    };

    // The text and as much again for the answer have to fit.
    const alone = inChat
      ? await documents.markdown(files[0]).then(
          text => (count(text) < runtime.nCtx * 0.4 ? text.trim() : ''),
          () => '',
        )
      : '';
    if (documents && alone) {
      documents.onTurn(
        context,
        true,
        files[0].kind === 'pptx' ? 'as a PowerPoint' : 'as a Word document',
        {
          file: files[0],
          text: alone,
          translated: translatesAll(context.userText),
        },
      );
      soleMessage.set(context, rewriteMessages(context.userText, alone));
      meta.inline.push(files[0].id);
      return {meta: {files: meta}};
    }
    // Newest files keep their place in the prompt; older ones fall back to
    // search when the whole-text budget is used up.
    const inlineParts: string[] = [];
    const searched: FileRow[] = [];
    let left = budget.inlineTokens;
    for (const file of [...files].reverse()) {
      if (file.mode === 'vision' && vision) {
        meta.images.push(file.id);
        // Text in the picture helps a small vision model; keep it short.
        const text = file.data.pages?.[0]?.text ?? '';
        if (text.length > 40 && count(text) <= Math.min(left, 600)) {
          inlineParts.unshift(
            `<file name="${file.name}" note="text read from the image">\n${text}\n</file>`,
          );
          left -= count(text);
        }
        continue;
      }
      if (file.mode === 'vision' && !file.data.pages?.length) {
        meta.limits.push(
          limit('vision_unavailable', 'info', {name: file.name}),
        );
        continue;
      }
      if (file.mode === 'table') {
        meta.tables.push(file.id);
      }
      const whole = await textOf(
        file,
        left * perToken,
        isPage(file.name)
          ? !asksQuestion(context.userText)
          : ordersChange(context.userText, false),
      );
      const cost = whole ? count(whole) : Infinity;
      if (whole && cost <= left) {
        inlineParts.unshift(whole);
        meta.inline.push(file.id);
        left -= cost;
      } else if (file.mode !== 'table') {
        searched.unshift(file);
        meta.searched.push(file.id);
      }
    }
    meta.tokens.inline = budget.inlineTokens - left;
    setWholeFiles(
      files
        .filter(file => meta.inline.includes(file.id))
        .map(file => file.name),
    );

    const blocks: string[] = [];
    const tools: ToolDefinition[] = [];
    const names = files.map(file => {
      const pages = file.pageCount
        ? `, ${file.pageCount} ${file.data.pageLabel ?? 'page'}${file.pageCount === 1 ? '' : 's'}`
        : '';
      const use = meta.inline.includes(file.id)
        ? 'full text below'
        : meta.searched.includes(file.id)
          ? 'searched per question'
          : meta.images.includes(file.id)
            ? 'image, shown to you'
            : file.mode === 'table'
              ? 'table, query with sql_query'
              : 'text below';
      const made = file.made
        ? file.version > 1
          ? `version ${file.version}, changed by you; `
          : 'made by you; '
        : '';
      return `- ${file.name} (${file.kind}${pages}; ${made}${use})`;
    });
    blocks.push(
      `${
        files.some(file => file.made)
          ? 'Files in this chat:'
          : 'The user attached these files to this chat:'
      }\n${names.join('\n')}`,
    );
    if (inlineParts.length > 0) {
      blocks.push(inlineParts.join('\n\n'));
    }

    const tables = await store.tables(meta.tables);
    if (tables.length > 0) {
      const samples = new Map<number, unknown[][]>();
      for (const table of tables) {
        const rows = await store.db.all(
          `SELECT * FROM ${table.sqlName} LIMIT 2`,
        );
        samples.set(
          table.id,
          rows.map(row => table.columns.map(column => row[column.name])),
        );
      }
      blocks.push(`${describeTables(tables, samples)}\n${TABLE_RULE}`);
      tools.push(SQL_QUERY_DEFINITION);
    }

    const seen = `${names.join(' ')} ${inlineParts.join(' ')}`;
    const turnContext: string[] = [];
    if (searched.length > 0) {
      const ids = searched.map(file => file.id);
      const result = asksForOverview(context.userText)
        ? {chunks: [], semantic: false, unmentioned: false}
        : await retrieveChunks(store, context.userText, ids, {
            limit: budget.retrievedChunks,
            embedder: options.embedder,
          });
      meta.semantic = result.semantic;
      const found = result.chunks.length > 0;
      if (!found) {
        // An overview, or words the file does not use: parts from start to
        // end say more than nothing.
        result.chunks = await spreadChunks(
          store,
          ids,
          Math.max(left, budget.inlineTokens / 2) * perToken,
        );
      }
      if (result.chunks.length > 0) {
        const byId = new Map(searched.map(file => [file.id, file]));
        const lines = result.chunks.map((chunk, index) => {
          const file = byId.get(chunk.fileId)!;
          meta.excerpts.push({
            n: index + 1,
            fileId: file.id,
            name: file.name,
            chunkId: chunk.id,
            pageStart: chunk.pageStart,
            pageEnd: chunk.pageEnd,
            how: chunk.how,
          });
          return `[${file.name}, ${where(file, chunk.pageStart, chunk.pageEnd)}]\n${chunk.text}`;
        });
        const text = `${result.unmentioned ? `${UNMENTIONED}\n\n` : ''}${
          found
            ? 'Excerpts from the attached files that may answer this:'
            : 'Parts spread over the attached files, from start to end (the files are longer than this):'
        }\n\n${lines.join('\n\n')}`;
        meta.tokens.excerpts = count(text);
        turnContext.push(text);
      }
      tools.push(SEARCH_FILES_DEFINITION);
    }
    if (inlineParts.length > 0 || searched.length > 0) {
      blocks.push(citeRule(files));
    }
    if (documents) {
      for (const file of files) {
        const fields = await documents.fields(file);
        if (fields.length > 0) {
          blocks.push(describeFields(file, fields));
        }
      }
      const office = files.some(file =>
        /^(?:docx|xlsx|pptx|csv|html)$/.test(file.kind),
      );
      const change =
        changes(context.userText, seen) ||
        (files.some(file => isPage(file.name)) &&
          changesPage(context.userText));
      if (office && change) {
        withChange.add(context);
      }
      if (office && !asksForOther(context.userText) && change) {
        wantsFile = false;
      }
      tools.push(
        ...documents.definitions(
          files,
          wantsFile || files.some(file => file.made),
          context.userText,
        ),
      );
      documents.onTurn(context, wantsFile);
      const names = files.slice(-4).map(file => file.name);
      turnContext.push(
        `You have the text of ${names.join(', ')} above`,
        ...answerIn(context.userText ?? '', inlineParts.join('\n')),
        ...(wantsFile ? [`${makeHint(context.userText)} ${CONVERT_HINT}`] : []),
        ...(wantsFile ? lastTopic(context, files) : []),
        ...(tools.some(tool => tool.function.name === 'edit_file') &&
        !asksQuestion(context.userText ?? '')
          ? [
              await editHint(
                files,
                context.userText ?? '',
                !ordersChange(context.userText, false) &&
                  changes(context.userText, seen),
              ),
            ]
          : []),
        ...(tools.some(tool => tool.function.name === 'pdf_action')
          ? [PAGES_HINT]
          : []),
      );
    }

    return {
      systemBlocks: [filesBlock(blocks)],
      turnContext,
      tools,
      ...mustCall(
        context.userText,
        tools,
        seen,
        files.some(file => isPage(file.name)) && changesPage(context.userText),
      ),
      meta: {files: meta},
    };
  };

  // Before the tool selection (30), which asks whether the chat has files.
  return {id: FILES_PROVIDER_ID, order: 25, contribute};
}

/**
 * An order for a file or a change is carried out at once. Thinking first took
 * Gemma E2B over a minute on a Galaxy S24, and the results are no better.
 */
const withoutThinking = (
  draft: RequestDraft,
  context: RequestContext,
): RequestDraft => {
  const next = onlyNeeded(draft, context);
  const params = {...next.params} as Record<string, unknown>;
  if (
    context.runtime.remote ||
    !withFileTools.has(context) ||
    (params.tool_choice !== 'required' && next.tools.length > 0)
  ) {
    return next;
  }
  return {
    ...next,
    params: {
      ...params,
      ...thinkingParams({family: context.runtime.family, enabled: false}),
      // Gemma thinks with tools in the prompt even when told not to: the
      // engine closes the block at once. Only there: LFM3 starts with an open
      // block, and closing it breaks the grammar of a required call.
      ...(context.runtime.family === 'gemma4'
        ? {thinking_budget_tokens: 0}
        : {}),
    } as RequestDraft['params'],
  };
};

/** Runs after the tool selection, which puts its own list together. */
export const fileOrderProvider: RequestProvider = {
  id: `${FILES_PROVIDER_ID}.order`,
  order: 95,
  transform: withoutThinking,
};
