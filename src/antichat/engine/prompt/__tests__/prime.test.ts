/**
 * The chat is read back into the model's cache after the after-reply jobs.
 * The whole send pipeline runs here (prompt, tools, context), so a provider
 * that starts to change the beginning of the next request is caught.
 */
import {runInAction} from 'mobx';
import {AppState} from 'react-native';

import {chatSessionStore, modelStore} from '../../../../store';
import {convertToChatMessages} from '../../../../utils/chat';
import {
  createFakeEngine,
  filler,
  type FakeEngine,
} from '../../context/__tests__/support/fakeEngine';
import {
  createMemoryContextStateStore,
  setContextStateStore,
} from '../../context/summaryStore';
import {messageText} from '../../context/tokenCounter';
import {installToolEngine} from '../../tools/install';
import {installPromptEngine} from '../install';
import {installPostTurnHooks, runAfterReply} from '../postTurn';
import {nextTurnMessages, primeNextTurn} from '../prime';
import {applyRequestSeam, setSeamEnvironment} from '../seam';
import type {ChatMessage} from '../types';

const store = chatSessionStore as any;
const session = () =>
  store.sessions.find((s: any) => s.id === store.activeSessionId);

let engine: FakeEngine;
let lease: {signal: AbortSignal; end: jest.Mock; abort: () => void};
let removers: Array<() => void> = [];
let rows: any[];
let original: any;

beforeEach(() => {
  original = session().messages;
  rows = [];
  engine = createFakeEngine();
  store.getCurrentCompletionSettings = jest.fn(async () => ({}));
  store.isGenerating = false;
  store.isStopping = false;
  (modelStore as any).context = {id: 1};
  (modelStore as any).activeContextSettings = {n_ctx: 8192};
  (AppState as any).currentState = 'active';
  (modelStore.tryAcquireGeneration as jest.Mock).mockImplementation(() => {
    const controller = new AbortController();
    lease = {
      engine,
      signal: controller.signal,
      abort: () => controller.abort(),
      end: jest.fn(),
    } as never;
    return lease;
  });
  removers = [
    installPromptEngine({postTurn: false, persistSummaries: false}),
    installToolEngine({
      connectivity: {isOnline: () => true, subscribe: () => () => {}},
    } as never) as unknown as () => void,
  ];
  setContextStateStore(createMemoryContextStateStore());
  setSeamEnvironment({deviceClass: () => 'C'});
});

afterEach(() => {
  removers.forEach(remove => remove?.());
  session().messages = original;
  (modelStore as any).context = undefined;
  (modelStore as any).activeContextSettings = undefined;
  setSeamEnvironment({deviceClass: () => 'B'});
});

/** One exchange, through the pipeline a real send takes. */
async function send(text: string, steps?: any[]): Promise<ChatMessage[]> {
  const params: any = {
    messages: [
      ...convertToChatMessages(rows),
      {role: 'user', content: text},
    ] as ChatMessage[],
  };
  await applyRequestSeam(params, []);
  await engine.completion(params);
  rows = [
    {
      id: `a${rows.length}`,
      createdAt: rows.length + 2,
      type: 'assistant_turn',
      author: {id: 'assistant'},
      steps: steps ?? [{content: filler(rows.length + 3, 160)}],
    },
    {
      id: `u${rows.length}`,
      createdAt: rows.length + 1,
      type: 'text',
      text,
      author: {id: 'user-1'},
    },
    ...rows,
  ];
  session().messages = rows;
  return params.messages;
}

const lastCall = () => engine.calls[engine.calls.length - 1];

describe('reading the chat ahead', () => {
  it('leaves only the new message to read, where follow-ups cost the whole chat', async () => {
    await send('Tell me about the history of Lisbon');
    await send('And what happened after the earthquake?');
    await runAfterReply({title: false, compact: false});
    expect(lastCall().kind).toBe('followups');

    // Without reading ahead: nothing of the chat is left.
    await send('Who was Pombal?');
    expect(lastCall().cachedTokens).toBeLessThan(10);

    await runAfterReply({title: false, compact: false});
    expect(await primeNextTurn()).toBe(true);
    expect(lastCall().params).toMatchObject({
      n_predict: 0,
      add_generation_prompt: false,
    });
    await send('What did he rebuild first?');
    const {promptTokens, cachedTokens, messages} = lastCall();
    const newest = messageText(messages[messages.length - 1]).text;
    expect(promptTokens).toBeGreaterThan(900);
    expect(promptTokens - cachedTokens).toBeLessThan(newest.length / 3 + 20);
  });

  it('offers the tools the next plain message gets, not those of a special one', async () => {
    const tools = (index: number) =>
      (engine.calls[index].params.tools as any[]).map(t => t.function.name);
    await send('Explain what a noun is in two sentences');
    await send('What is the weather in Lisbon tomorrow? Set a timer too');
    await primeNextTurn();
    await send('Explain what a verb is in two sentences');
    expect(tools(1)).not.toEqual(tools(0));
    expect(tools(2)).toEqual(tools(3));
  });

  it('reads tool calls and their results as the next request writes them', async () => {
    await send('What is 12 times 12?', [
      {
        content: '',
        toolCalls: [
          {id: 'c1', type: 'function', name: 'calculator', arguments: '{}'},
        ].map(call => ({
          ...call,
          function: {name: 'calculator', arguments: '{"expression":"12*12"}'},
        })),
        toolOutcomes: [
          {callId: 'c1', toolName: 'calculator', responseContent: '144'},
        ],
      },
      {content: 'It is 144.'},
    ]);
    await primeNextTurn();
    const primed = lastCall().messages;
    const next = await send('And times 2?');
    expect(primed.slice(0, -1)).toEqual(next.slice(0, -1));
    expect(primed.map(message => message.role)).toEqual([
      'system',
      'user',
      'assistant',
      'tool',
      'assistant',
      'user',
    ]);
  });

  it('reads the chat again when the same model comes back, not another one', async () => {
    const stop = installPostTurnHooks();
    const load = (id: string | undefined) =>
      runInAction(() => {
        (modelStore as any).activeModelId = id;
        (modelStore as any).context = id ? {id: Math.random()} : undefined;
      });
    const settled = () => new Promise(resolve => setTimeout(resolve, 20));
    load('model-a');
    await settled();
    await send('Tell me about tides');
    const calls = engine.calls.length;
    load(undefined);
    load('model-a');
    await settled();
    expect(engine.calls).toHaveLength(calls + 1);
    expect(lastCall().params.n_predict).toBe(0);
    load(undefined);
    load('model-b');
    await settled();
    expect(engine.calls).toHaveLength(calls + 1);
    stop();
    load(undefined);
  });

  it('gives way when the user sends again', async () => {
    await send('Tell me about tides');
    let release: (() => void) | undefined;
    engine.completion = jest.fn(
      () => new Promise(resolve => (release = () => resolve({} as never))),
    ) as never;
    engine.stopCompletion = jest.fn(async () => release?.());
    const reading = primeNextTurn();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(engine.completion).toHaveBeenCalled();
    lease.abort();
    expect(await reading).toBe(false);
    expect(engine.stopCompletion).toHaveBeenCalled();
    expect(lease.end).toHaveBeenCalledTimes(1);
  });

  it('does nothing in the background, in another chat, or for a server model', async () => {
    await send('Tell me about tides');
    const calls = engine.calls.length;
    (AppState as any).currentState = 'background';
    expect(await primeNextTurn()).toBe(false);
    (AppState as any).currentState = 'active';
    (modelStore as any).context = undefined;
    expect(await primeNextTurn()).toBe(false);
    (modelStore as any).context = {id: 1};
    const id = store.activeSessionId;
    store.activeSessionId = 'another';
    expect(await primeNextTurn()).toBe(false);
    store.activeSessionId = id;
    session().messages = rows.slice(1); // the answer was deleted
    expect(await primeNextTurn()).toBe(false);
    expect(engine.calls).toHaveLength(calls);
  });

  it('needs the exchange that was sent', () => {
    const [answer, question] = [
      {type: 'assistant_turn', steps: [{content: 'Hi.'}]},
      {type: 'text', text: 'Hello', author: {id: 'user-1'}},
    ] as any[];
    const sent = [{role: 'user', content: 'Hello\n\n[It is Friday.]'}];
    expect(nextTurnMessages(sent, [answer, question])).toEqual([
      {role: 'user', content: 'Hello'},
      {role: 'assistant', content: 'Hi.'},
      {role: 'user', content: '.'},
    ]);
    expect(nextTurnMessages(sent, [question, answer])).toBeNull();
    expect(
      nextTurnMessages(sent, [answer, {...question, text: 'Other'}]),
    ).toBeNull();
    expect(nextTurnMessages([], [answer, question])).toBeNull();
  });
});
