/**
 * Truncation rules for single messages (H9, H11, H13):
 *
 *  - A tool result is cut when it is INSERTED (head kept, marker appended);
 *    it is never shortened again later, so the cached prefix stays valid. The
 *    full text stays in the database.
 *  - Pasted or attached text in one message may use at most half the prompt
 *    budget; the middle is removed (the start and the end of a document carry
 *    the title and the conclusion).
 *  - The newest user message is cut only as a last resort, when it alone does
 *    not fit the window.
 */
import {fileWasShortened} from '../files/visible';
import type {ChatMessage} from '../prompt/types';
import type {TokenCounter} from './tokenCounter';

export const HEAD_MARKER = '\n[… truncated]';
export const MIDDLE_MARKER = '\n\n[… middle omitted to fit this model …]\n\n';

/** Keep the first `maxTokens` tokens' worth of text. */
export async function truncateHead(
  text: string,
  maxTokens: number,
  counter: TokenCounter,
): Promise<string> {
  // A token is at least one character, so short texts need no count.
  if (text.length <= maxTokens) {
    return text;
  }
  const tokens = await counter.countText(text);
  if (tokens <= maxTokens) {
    return text;
  }
  let keep = Math.floor((text.length * maxTokens) / tokens);
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = text.slice(0, keep).trimEnd() + HEAD_MARKER;
    if ((await counter.countText(candidate)) <= maxTokens) {
      return candidate;
    }
    keep = Math.floor(keep * 0.85);
  }
  return text.slice(0, Math.max(0, keep)).trimEnd() + HEAD_MARKER;
}

/** Keep the start and the end; drop the middle. */
export async function truncateMiddle(
  text: string,
  maxTokens: number,
  counter: TokenCounter,
  headShare = 0.6,
): Promise<string> {
  if (text.length <= maxTokens) {
    return text;
  }
  const tokens = await counter.countText(text);
  if (tokens <= maxTokens) {
    return text;
  }
  let keep = Math.floor((text.length * maxTokens) / tokens);
  for (let attempt = 0; attempt < 6; attempt++) {
    const head = Math.floor(keep * headShare);
    const tail = keep - head;
    const candidate =
      text.slice(0, head).trimEnd() +
      MIDDLE_MARKER +
      text.slice(text.length - tail).trimStart();
    if ((await counter.countText(candidate)) <= maxTokens) {
      return candidate;
    }
    keep = Math.floor(keep * 0.85);
  }
  const head = Math.floor(keep * headShare);
  return text.slice(0, head).trimEnd() + MIDDLE_MARKER;
}

/**
 * A user message: the words the user typed outlive what the app added to
 * them (excerpts, reminders), which stands in brackets at the end.
 */
export async function truncateUserText(
  text: string,
  maxTokens: number,
  counter: TokenCounter,
): Promise<string> {
  const added = text.endsWith(']') ? text.indexOf('\n\n[') : -1;
  if (added <= 0 || text.length <= maxTokens) {
    return truncateMiddle(text, maxTokens, counter);
  }
  if ((await counter.countText(text)) <= maxTokens) {
    return text;
  }
  const words = await truncateMiddle(
    text.slice(0, added),
    Math.ceil(maxTokens * 0.7),
    counter,
  );
  const left = maxTokens - (await counter.countText(words));
  return left < 24
    ? words
    : words + (await truncateMiddle(text.slice(added), left, counter));
}

const FILE_TEXT = /(<file name="[^"\n]*"[^>\n]*>\n)([\s\S]*?)(\n<\/file>)/g;

/**
 * Takes `over` tokens out of the attached files' text in the system message,
 * largest file first. Null when it holds no file text to take from.
 */
export async function shrinkFileText(
  system: string,
  over: number,
  counter: TokenCounter,
): Promise<string | null> {
  const files = [...system.matchAll(FILE_TEXT)].filter(
    match => match[2].length > 200,
  );
  if (!files.length) {
    return null;
  }
  const largest = files.reduce((a, b) => (b[2].length > a[2].length ? b : a));
  const tokens = await counter.countText(largest[2]);
  const text = await truncateMiddle(
    largest[2],
    Math.max(40, tokens - over - 8),
    counter,
  );
  if (text.length < largest[2].length) {
    fileWasShortened(/name="([^"]*)"/.exec(largest[1])![1]);
  }
  return text.length < largest[2].length
    ? system.slice(0, largest.index! + largest[1].length) +
        text +
        system.slice(largest.index! + largest[1].length + largest[2].length)
    : null;
}

const mapText = async (
  message: ChatMessage,
  transform: (text: string) => Promise<string>,
): Promise<ChatMessage> => {
  if (typeof message.content === 'string') {
    const next = await transform(message.content);
    return next === message.content ? message : {...message, content: next};
  }
  if (Array.isArray(message.content)) {
    let changed = false;
    const parts: unknown[] = [];
    for (const part of message.content) {
      const typed = part as {type?: string; text?: string};
      if (typed?.type === 'text' && typeof typed.text === 'string') {
        const next = await transform(typed.text);
        changed = changed || next !== typed.text;
        parts.push({...typed, text: next});
      } else {
        parts.push(part);
      }
    }
    return changed ? {...message, content: parts} : message;
  }
  return message;
};

export interface TruncationLimits {
  toolResultTokens: number;
  attachmentTokens: number;
}

/**
 * Apply the insertion rules to every message. Deterministic: the same input
 * always gives the same output, so applying it on every turn does not change
 * earlier messages and the prefix stays cached.
 */
export async function applyInsertionLimits(
  messages: ChatMessage[],
  limits: TruncationLimits,
  counter: TokenCounter,
): Promise<ChatMessage[]> {
  const out: ChatMessage[] = [];
  for (const message of messages) {
    if (message.role === 'tool') {
      out.push(
        await mapText(message, text =>
          truncateHead(text, limits.toolResultTokens, counter),
        ),
      );
    } else if (message.role === 'user') {
      out.push(
        await mapText(message, text =>
          truncateUserText(text, limits.attachmentTokens, counter),
        ),
      );
    } else {
      out.push(message);
    }
  }
  return out;
}

/** Last resort: shrink the text of one message to `maxTokens`. */
export function shrinkMessage(
  message: ChatMessage,
  maxTokens: number,
  counter: TokenCounter,
): Promise<ChatMessage> {
  return mapText(message, text =>
    message.role === 'user'
      ? truncateUserText(text, maxTokens, counter)
      : truncateMiddle(text, maxTokens, counter),
  );
}
