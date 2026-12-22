/** Making and changing files, as the rest of the app sees it. */
import {parseDelimited} from '../files/extract/csv';
import {messageText} from '../context/tokenCounter';
import type {FileRow} from '../files/FilesStore';
import type {FilesEngine} from '../files/engine';
import type {DocumentsForChat} from '../files/provider';
import type {FileIo} from '../files/native';
import {isSmallModel} from '../prompt/modelFamily';
import type {ChatMessage} from '../prompt/types';
import type {AntichatTool} from '../tools/types';
import type {CreateFormat} from './create';
import {
  asksForFile,
  asksForPage,
  asksForPages,
  asksQuestion,
  asksToReword,
  onlyRemarks,
  ordersFile,
} from './intent';
import {EditError} from './edit';
import {pageIn} from './edit/page';
import {SHORTER} from './edit/section';
import {
  DocumentService,
  formatNamed,
  type MadeResult,
  nameFor,
  otherFormat,
} from './service';
import {createDocumentTools, documentDefinitions} from './tools';

export type {MadeResult} from './service';
export type {CreateFormat} from './create';

export interface Documents extends DocumentsForChat {
  readonly service: DocumentService;
  readonly tools: AntichatTool[];
  /** An answer as a file ("Save as…"); named after its first line. */
  fromAnswer(
    sessionId: string | null,
    text: string,
    format: CreateFormat,
  ): Promise<MadeResult>;
  /**
   * The user asked for a file and the model wrote the text without calling
   * the tool (small models do): the answer becomes the file. Null when
   * nothing was asked for, or the answer is not a document.
   */
  completeTurn(
    sessionId: string | null,
    answer: string,
    madeSomething: boolean,
  ): Promise<MadeResult | 'untranslated' | 'notReworded' | 'pageCut' | null>;
  /** The app answered by itself: its sentence is not the file. */
  answeredItself(sessionId: string | null): void;
}

/** Most of the lines came back as they were. */
function sameText(original: string, answer: string): boolean {
  const lines = (text: string) =>
    text
      .split('\n')
      .map(line => line.replace(/[^\p{L}\p{N}]+/gu, ' ').trim())
      .filter(line => line.length > 12);
  const there = new Set(lines(answer));
  const before = lines(original).slice(1);
  return before.filter(line => there.has(line)).length > before.length * 0.4;
}

/** A csv block in an answer, as a table. */
const csvTable = (csv: string): string => {
  const rows = parseDelimited(csv).filter(row => row.some(Boolean));
  const line = (row: string[]) =>
    `| ${row.map(cell => cell.replace(/\|/g, '\\|')).join(' | ')} |`;
  return rows.length > 1
    ? [
        line(rows[0]),
        line(rows[0].map(() => '---')),
        ...rows.slice(1).map(line),
      ].join('\n')
    : csv;
};

const without = (text: string) =>
  text
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/^```(?:markdown|md|text)?\n([\s\S]*?)\n```$/gm, '$1')
    .replace(/^```csv\n([\s\S]*?)\n```$/gm, (_, csv) => csvTable(csv))
    .trim();

/**
 * The document in an answer: "Here is your letter:" in front of it and
 * "Let me know…" after it are talk, not part of the file.
 */
export function documentPart(answer: string): string {
  // A mark of the model's thinking is never text of a file.
  const parts = without(answer.replace(/^\s*<\/?think>\s*/i, '')).split(
    /\n{2,}/,
  );
  const talk = (text: string) => !/^(?:[#|>*-]|\d+[.)])/.test(text.trim());
  if (
    parts.length > 2 &&
    talk(parts[0]) &&
    /[:.!]\s*$/.test(parts[0]) &&
    parts[0].length < 220 &&
    /\b(?:here(?:'s| is| are)|below|sure|certainly|of course|hier|aquí|voici|ecco|aqui)\b/i.test(
      parts[0],
    )
  ) {
    parts.shift();
  }
  const last = parts[parts.length - 1];
  if (
    parts.length > 1 &&
    talk(last) &&
    last.length < 320 &&
    /\b(?:let me know|would you like|feel free|you can (?:copy|save|download)|do you want|if you(?:'d| would)? (?:like|want|need)|lass mich|möchtest du|avísame|quieres que|n'hésite|dis-moi|laat me|fammi sapere)\b/i.test(
      last,
    )
  ) {
    parts.pop();
  }
  if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(parts[0] ?? '')) {
    parts.shift();
  }
  if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(parts[parts.length - 1] ?? '')) {
    parts.pop();
  }
  return parts.join('\n\n').trim();
}

export {nameFor};

export function createDocuments(options: {
  engine: Pick<FilesEngine, 'add' | 'store'>;
  io: FileIo;
  locale?: () => string | undefined;
  currentSessionId: () => string | null | undefined;
}): Documents {
  const service = new DocumentService(options);
  const answers = new Map<string, string>();
  const wanted = new Map<string, CreateFormat>();
  const originals = new Map<
    string,
    {file: FileRow; text: string; translated: boolean; said: string}
  >();
  const small = new Set<string>();
  const said = new Map<string, string[]>();
  // The files of each chat at its last turn: what is new at the next one was
  // attached with that message (`attachedNow`).
  const seen = new Map<string, Set<string>>();
  const attachedNow = new Map<string, Promise<FileRow[]>>();
  const tools = createDocumentTools({
    attachedNow: sessionId =>
      attachedNow.get(sessionId ?? '') ?? Promise.resolve([]),
    service,
    currentSessionId: options.currentSessionId,
    lastAnswer: sessionId => answers.get(sessionId ?? ''),
    userTexts: sessionId => said.get(sessionId ?? '') ?? [],
    smallModel: sessionId => small.has(sessionId ?? ''),
  });
  const fromAnswer: Documents['fromAnswer'] = (sessionId, text, format) => {
    const content = documentPart(text);
    return service.create(sessionId, {
      name: `${nameFor(content)}.${format}`,
      content,
    });
  };

  return {
    service,
    tools,
    wanted: asksForFile,
    definitions: (files, wantsFile, userText) =>
      documentDefinitions(tools, onlyRemarks(userText) ? [] : files, {
        // "Put it in a PDF" is no change to the Word file it came from.
        edit: !asksQuestion(userText) && !otherFormat(userText, files),
        reword: asksToReword(userText),
        page: asksForPage(userText),
        file: wantsFile && !onlyRemarks(userText),
        // A form has its fields in the prompt: it is there to be filled in.
        pages:
          asksForPages(userText) ||
          files.some(file => (file.data.fields?.length ?? 0) > 0),
      }),
    outline: file => service.outline(file),
    fields: file => service.fields(file),
    markdown: file => service.markdownOf(file),
    fromAnswer,
    onTurn(context, wantsFile, order = context.userText, rewrites) {
      const key = context.session.id ?? '';
      const before = seen.get(key);
      const now = service.files(key || null).then(
        files => {
          seen.set(key, new Set(files.map(file => file.rootId)));
          return before
            ? files.filter(file => !file.made && !before.has(file.rootId))
            : [];
        },
        () => [],
      );
      attachedNow.set(key, now);
      answers.clear();
      wanted.clear();
      small.clear();
      originals.clear();
      said.clear();
      said.set(
        key,
        context.messages
          .filter(message => message.role === 'user')
          .map(message => messageText(message as ChatMessage).text),
      );
      if (rewrites) {
        originals.set(key, {...rewrites, said: context.userText});
      }
      if (isSmallModel(context.runtime)) {
        small.add(key);
      }
      const last = [...context.messages]
        .reverse()
        .find(
          message =>
            message.role === 'assistant' &&
            messageText(message as ChatMessage).text.trim().length > 0,
        );
      if (last) {
        answers.set(key, documentPart(messageText(last as ChatMessage).text));
      }
      // "A document where you put in the news": a document, so Word.
      const format = wantsFile
        ? (formatNamed(order) ??
          (ordersFile(order) &&
          /(?<![\p{L}])(?:documents?|docs?|dokument|documento|fichier|archivo)(?![\p{L}])/iu.test(
            order,
          )
            ? 'docx'
            : undefined))
        : undefined;
      if (format) {
        wanted.set(key, format);
      }
    },
    answeredItself(sessionId) {
      wanted.delete(sessionId ?? '');
    },
    async completeTurn(sessionId, answer, madeSomething) {
      const key = sessionId ?? '';
      const format = wanted.get(key);
      wanted.delete(key);
      if (!format || madeSomething) {
        return null;
      }
      const page =
        format === 'html' && /<(?:!doctype|html|body|style)\b/i.test(answer);
      // The window filled before the page was done: half a page is no page.
      if (page && !/<\/(?:body|html)>/i.test(answer)) {
        return 'pageCut';
      }
      const content = page ? pageIn(answer) : documentPart(answer);
      const original = originals.get(key);
      if (original?.translated && sameText(original.text, content)) {
        return 'untranslated';
      }
      const sheet = format === 'xlsx' || format === 'csv';
      // "I cannot merge the two files" is not a document.
      if (
        /^\W*(?:(?:i(?:['’]m| am)? (?:sorry|afraid|apologi[sz]e|can(?:no|['’])?t|could(?:n['’]t| not)|am (?:not able|unable)|need|was(?:n['’]t| not) able|do(?:n['’]t| not) (?:have|see))|sorry|unfortunately|leider|lo siento|désolé|ich kann)(?!\p{L}))/iu.test(
          content,
        ) ||
        /[?？؟]\s*$/.test(answer.trim())
      ) {
        return null;
      }
      if (sheet ? !/^\s*\|.+\|\s*$/m.test(content) : content.length < 200) {
        return null;
      }
      if (original && format === 'docx') {
        const [was, now] = [original.text.length, content.length];
        if (
          !original.translated &&
          // The same sentences with another name under them are no new text.
          (sameText(original.text, content) ||
            now < was * 0.15 ||
            now > was * (SHORTER.test(original.said) ? 0.9 : 2.5))
        ) {
          return 'notReworded';
        }
        // Into the file itself: its looks stay, and it can be undone.
        try {
          return await service.edit(sessionId, {
            file: original.file.name,
            edits: [{action: 'rewrite', text: content}],
          });
        } catch (error) {
          if (!(error instanceof EditError)) {
            throw error;
          }
          return original.translated ? 'untranslated' : 'notReworded';
        }
      }
      return fromAnswer(sessionId, answer, format);
    },
  };
}
