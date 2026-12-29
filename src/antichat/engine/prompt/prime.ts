/**
 * Has the model read the chat again after the after-reply jobs, so the next
 * message starts at once.
 *
 * The model keeps one prompt in its cache. Titles, follow-ups and the memory
 * pass are prompts of their own: each replaces the chat, and the next message
 * then waits until the whole chat has been read again. Here that reading
 * happens while the user is still reading the answer. Nothing is generated.
 *
 * What is read has to be the start of the next request, token for token:
 *  - without the notes that rode on the last message (`appendTurnContext`);
 *  - with the answer as the store holds it (its steps and tool results);
 *  - with a user message behind it, because templates write an answer in the
 *    middle of a chat differently from the newest one (thinking blocks).
 *
 * A wrong guess costs nothing but the reading: the model reuses what matches.
 * Measured with llama.rn's own completion code: tools/antichat/bench/cache.
 */
import {AppState} from 'react-native';

import {chatSessionStore, modelStore} from '../../../store';
import {convertToChatMessages, removeThinkingParts} from '../../../utils/chat';
import type {
  ApiCompletionParams,
  CompletionParams,
} from '../../../utils/completionTypes';
import type {MessageType} from '../../../utils/types';
import {budgetFor} from '../context/budget';
import {fitContext} from '../context/fit';
import {cleanHistory} from '../context/provider';
import {getContextStateStore} from '../context/summaryStore';
import {messageText} from '../context/tokenCounter';
import {applyInsertionLimits} from '../context/truncation';
import {takeIdleModel} from './idleModel';
import {getLastSentRequest, resolveSeamRuntime, type SentRequest} from './seam';
import type {ChatMessage, ToolDefinition} from './types';

/** Stands where the user's next message will be. */
const NEXT_MESSAGE: ChatMessage = {role: 'user', content: '.'};

/**
 * The next request up to the user's next message, or null when it cannot be
 * told from here. `rows` is the chat as the store holds it, newest first.
 */
export function nextTurnMessages(
  sent: readonly ChatMessage[],
  rows: readonly MessageType.Any[],
): ChatMessage[] | null {
  const asked = sent.map(message => message.role).lastIndexOf('user');
  const [answer, question] = rows;
  if (
    asked === -1 ||
    answer?.type !== 'assistant_turn' ||
    question?.type !== 'text' ||
    !messageText(sent[asked]).text.startsWith(question.text)
  ) {
    return null;
  }
  return [
    ...sent.slice(0, asked),
    ...(convertToChatMessages([answer, question]) as ChatMessage[]),
    NEXT_MESSAGE,
  ];
}

const hasMedia = (messages: readonly ChatMessage[]): boolean =>
  messages.some(message => messageText(message).images > 0);

async function primeRequest(
  sent: SentRequest,
): Promise<ApiCompletionParams | null> {
  const {prepared, sessionId} = sent;
  const session = chatSessionStore.sessions.find(s => s.id === sessionId);
  const next = nextTurnMessages(
    (prepared.meta.contextInput as ChatMessage[] | undefined) ?? sent.messages,
    session?.messages ?? [],
  );
  if (!next || !sessionId || hasMedia(next)) {
    return null;
  }
  const settings =
    (await chatSessionStore.getCurrentCompletionSettings()) as CompletionParams;
  const runtime = resolveSeamRuntime();
  const budget = budgetFor(runtime.nCtx);
  const messages = await applyInsertionLimits(
    cleanHistory(
      settings?.include_thinking_in_context === false
        ? next.map(message =>
            message.role === 'assistant' && typeof message.content === 'string'
              ? {...message, content: removeThinkingParts(message.content)}
              : message,
          )
        : next,
    ),
    budget,
    runtime.tokenCounter,
  );
  const tools =
    (prepared.meta.nextTools as ToolDefinition[] | undefined) ?? prepared.tools;
  const fit = await fitContext({
    messages,
    tools,
    budget,
    counter: runtime.tokenCounter,
    state: await getContextStateStore().get(sessionId),
  });
  if (fit.compacted || fit.shrunkNewest) {
    // The next send shortens the chat first; what it keeps is not known yet.
    return null;
  }
  return {
    ...prepared.params,
    messages: fit.messages,
    tools: tools.length > 0 ? tools : undefined,
    tool_choice: tools.length > 0 ? 'auto' : undefined,
    add_generation_prompt: false,
    n_predict: 0,
  } as ApiCompletionParams;
}

/** Reads the active chat into the model's cache. Gives way to the user. */
export async function primeNextTurn(): Promise<boolean> {
  const sent = getLastSentRequest();
  if (
    !sent?.sessionId ||
    sent.sessionId !== chatSessionStore.activeSessionId ||
    chatSessionStore.isGenerating ||
    !modelStore.context ||
    AppState.currentState === 'background'
  ) {
    return false;
  }
  const lease = takeIdleModel();
  if (!lease) {
    return false;
  }
  const {engine, signal} = lease;
  const stop = () => {
    engine.stopCompletion().catch(() => {});
  };
  signal.addEventListener('abort', stop);
  try {
    const request = await primeRequest(sent);
    if (!request || signal.aborted) {
      return false;
    }
    await engine.completion(request);
    return !signal.aborted;
  } finally {
    signal.removeEventListener('abort', stop);
    lease.end();
  }
}
