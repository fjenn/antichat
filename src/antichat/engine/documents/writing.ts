/**
 * A file while the model is still writing it: what the status line says, and
 * when to stop. A small model can start repeating itself or run out of
 * context in the middle of a long text; what it has written by then is worth
 * more to the user than an error, so the call is finished for it.
 */
import {subscribeContextEvents} from '../context/events';
import {estimateTokens} from '../context/tokenCounter';
import {cleanModelOutput} from '../prompt/hygiene';
import {looksRunaway} from '../tools/loopGuard';

export interface Writing {
  /** Null until the model has written it. */
  name: string | null;
  words: number;
}

let current: Writing | null = null;
const listeners = new Set<() => void>();

export function setWriting(next: Writing | null): void {
  if (
    next?.name === current?.name &&
    next?.words === current?.words &&
    !next === !current
  ) {
    return;
  }
  current = next;
  listeners.forEach(listener => listener());
}

export const writingNow = (): Writing | null => current;

export function subscribeWriting(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A string field of a JSON object that may stop anywhere. */
export function partialField(json: string, field: string): string | undefined {
  const match = new RegExp(
    `"${field}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`,
    's',
  ).exec(json);
  if (!match) {
    return undefined;
  }
  // The last escape may be half there.
  const text = match[1].replace(/\\u[0-9a-fA-F]{0,3}$/, '');
  try {
    return JSON.parse(
      `"${text.replace(/[\n\r\t]/g, c => JSON.stringify(c).slice(1, -1))}"`,
    );
  } catch {
    return undefined;
  }
}

const countWords = (text: string): number =>
  text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;

/**
 * Looks at the arguments of `create_file` so far. Returns the finished
 * arguments when writing has to end here, else null.
 */
export function watchWriting(
  args: string,
  room: {used: number; max: number},
): string | null {
  const content = partialField(args, 'content');
  if (!content) {
    return null;
  }
  const name = partialField(args, 'name') ?? null;
  const words = countWords(content);
  setWriting({name, words: words < 20 ? words : words - (words % 10)});

  const cleaned = cleanModelOutput(content, {
    streaming: true,
    repairMarkdown: false,
  });
  const looping = cleaned.loopDetected || looksRunaway(content);
  if (!looping && room.used < room.max) {
    return null;
  }
  const kept = cleaned.loopDetected ? cleaned.content : content;
  // Up to the last whole line; the one being written is half a thought.
  const whole = kept.includes('\n')
    ? kept.slice(0, kept.lastIndexOf('\n'))
    : kept;
  return JSON.stringify({
    ...(name ? {name} : {}),
    content: whole.trimEnd(),
    ...(looping ? {} : {cut: true}),
  });
}

/** The answer after the file needs the call in its prompt, plus a sentence. */
const CLOSING_TOKENS = 260;

// The size context fitting measured for this request, with the model's own
// tokeniser where there is one.
let promptTokens = 0;
subscribeContextEvents(event => {
  if (event.type === 'usage') {
    promptTokens = event.usage.promptTokens;
  }
});

/** For the agent loop: the call to run when this one has to end here. */
export function finishWriting(
  call: {name: string; arguments: string},
  step: {
    params: {messages?: unknown; tools?: unknown};
    /** Messages this run added to them (a search, a first attempt). */
    added?: unknown[];
    /** Tokens of this step so far. */
    chunks: number;
    /** Unknown for a model that runs elsewhere. */
    contextTokens?: number;
  },
): {name: string; arguments: string} | null {
  if (call.name !== 'create_file') {
    return null;
  }
  const size = (value: unknown) => estimateTokens(JSON.stringify(value));
  const prompt =
    (promptTokens || size([step.params.messages, step.params.tools ?? []])) +
    (step.added?.length ? size(step.added) : 0);
  const args = watchWriting(call.arguments, {
    used: prompt + step.chunks,
    max: step.contextTokens ? step.contextTokens - CLOSING_TOKENS : Infinity,
  });
  return args ? {name: call.name, arguments: args} : null;
}
