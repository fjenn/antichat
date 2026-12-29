/**
 * Replays whole answers through the code that runs for every token: the agent
 * runner, the chat store, its persistence, the chat adapter and the thread
 * controller. Only the engine, the database file and the native markdown view
 * are doubles. Prints one JSON line per scenario.
 */
import {chatSessionStore} from '../../../src/store/ChatSessionStore';
import {runAgent} from '../../../src/services/agent/AgentRunner';
import {agentStateReducer} from '../../../src/services/agent/agentStateReducer';
import {initialAgentUiState} from '../../../src/services/agent';
import {UpstreamChat} from '../../../src/antichat/adapters/chat';
import {
  silentThinkers,
  watchStep,
} from '../../../src/antichat/engine/prompt/hygiene/stepWatch';
import {ThreadController} from '../../../src/antichat/ui/chat/thread/ThreadController';
import {answer, tokens} from './answers';
import {getRow, putRow, written} from './fakeDatabase';
import {shown} from './stubs/markdown';

const bench = (globalThis as any).__bench;
const print = (globalThis as any).print ?? console.log;

interface Scenario {
  name: string;
  thinking: number;
  answer: number;
  /** Tokens per second. */
  speed: number;
  /** Earlier turns in the chat. */
  history: number;
  rich?: boolean;
}

const SCENARIOS: Scenario[] = [
  {name: 'short', thinking: 0, answer: 1000, speed: 30, history: 4},
  {name: 'typical', thinking: 0, answer: 3000, speed: 30, history: 10},
  {name: 'long', thinking: 0, answer: 8000, speed: 30, history: 20},
  {name: 'thinking', thinking: 6000, answer: 3000, speed: 30, history: 10},
  {name: 'rich', thinking: 0, answer: 5000, speed: 30, history: 10, rich: true},
  {name: 'fast', thinking: 0, answer: 8000, speed: 60, history: 20},
];

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) {
    h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  }
  return `${text.length}:${h.toString(16)}`;
}

async function run(scenario: Scenario) {
  const sessionId = `s-${scenario.name}`;
  const turnId = `turn-${scenario.name}`;
  const messages: any[] = [];
  for (let i = 0; i < scenario.history; i++) {
    messages.push(
      {
        id: `${sessionId}u${i}`,
        type: 'text',
        text: `Question ${i}?`,
        author: {id: 'me'},
        createdAt: i,
      },
      {
        id: `${sessionId}a${i}`,
        type: 'assistant_turn',
        author: {id: 'model'},
        steps: [{content: answer(1500, i + 20), partial: false}],
        metadata: {copyable: true},
        createdAt: i,
      },
    );
  }
  messages.push(
    {
      id: `${sessionId}q`,
      type: 'text',
      text: 'Tell me more.',
      author: {id: 'me'},
      createdAt: 90,
    },
    {
      id: turnId,
      type: 'assistant_turn',
      author: {id: 'model'},
      steps: [],
      metadata: {},
      createdAt: 91,
    },
  );
  putRow(turnId, {text: '', metadata: '{}'});
  chatSessionStore.sessions = [
    {
      id: sessionId,
      title: 't',
      date: new Date(0).toISOString(),
      messages: messages.reverse(),
      completionSettings: {} as any,
      settingsSource: 'pal',
      messagesLoaded: true,
    },
  ];
  chatSessionStore.activeSessionId = sessionId;

  const chat = new UpstreamChat({
    userId: 'me',
    activeSessionId: () => chatSessionStore.activeSessionId,
    messagesOf: (id: string) =>
      chatSessionStore.sessions.find(item => item.id === id)?.messages,
    isGenerating: () => chatSessionStore.isGenerating,
    activeModelId: () => 'bench-model',
    classifySystemRow: () => null,
    versions: async () => new Map(),
    onStoreChange: () => () => {},
    onFollowUps: () => () => {},
    updateMetadata: async () => {},
    starters: () => [],
  } as any);
  chat.start();
  chatSessionStore.setIsGenerating(true);
  (chat as any).run = {
    sessionId,
    turnId,
    startedAt: Date.now(),
    stopRequested: false,
    ended: false,
    reasoningStartedAt: null,
    thinkingMs: null,
    emittedText: '',
    emittedReasoning: '',
    modelId: 'bench-model',
  };
  const thread = new ThreadController(chat, sessionId);
  thread.attach();

  const thinkingText = scenario.thinking ? answer(scenario.thinking, 3) : '';
  const answerText = answer(scenario.answer, 7, scenario.rich);
  const pieces = [
    ...tokens(thinkingText).map(text => ({text, thinking: true})),
    ...tokens(answerText).map(text => ({text, thinking: false})),
  ];
  const engine = {
    stopCompletion: async () => {},
    completion: (_params: unknown, onData: (data: any) => void) =>
      new Promise<any>(resolve => {
        // llama.rn sends all the text so far with every token.
        let content = '';
        let reasoning = '';
        pieces.forEach((piece, index) => {
          bench.at(Date.now() + ((index + 1) * 1000) / scenario.speed, () => {
            if (piece.thinking) {
              reasoning += piece.text;
            } else {
              content += piece.text;
            }
            onData({
              token: piece.text,
              content,
              reasoning_content: reasoning || undefined,
            });
            if (index === pieces.length - 1) {
              resolve({text: content, content, reasoning_content: reasoning});
            }
          });
        });
      }),
  };

  // The loop of `useChatSession`, without React.
  const consume = async () => {
    let ui = initialAgentUiState;
    for await (const event of runAgent({
      engine: engine as any,
      initialParams: {messages: [], tools: []} as any,
      allowedTalentNames: [],
      talentLookup: () => undefined,
      triggerMarkers: ['<tool_call>', '<|tool_call'],
      messageId: turnId,
      watchStep: step =>
        watchStep(step, {silent: silentThinkers.has('bench-model')}),
    })) {
      const next = agentStateReducer(ui, event);
      if (next !== ui) {
        ui = next;
        chatSessionStore.setAgentUiState(next);
      }
      if (event.type === 'step_started') {
        await chatSessionStore.pushAgentStep(turnId, sessionId, {
          partial: true,
        });
      } else if (event.type === 'token') {
        const partial: any = {};
        if (event.delta.content !== undefined) {
          partial.content = event.delta.content.replace(/^\s+/, '');
        }
        if (event.delta.reasoningContent) {
          partial.reasoningContent = event.delta.reasoningContent;
        }
        if (Object.keys(partial).length > 0) {
          chatSessionStore.updateActiveStepStreaming(
            turnId,
            sessionId,
            partial,
          );
        }
      } else if (event.type === 'step_finished') {
        await chatSessionStore.finalizeActiveStep(turnId, sessionId);
      }
    }
    chatSessionStore.setIsGenerating(false);
  };

  written.writes = 0;
  written.bytes = 0;
  shown.text = '';
  const tasks: number[] = [];
  let started = 0;
  let finished: Promise<void> | null = null;
  bench.at(Date.now(), () => {
    finished = consume();
  });
  await bench.drain({
    begin: () => {
      started = bench.hostNow();
    },
    end: () => {
      tasks.push(bench.hostNow() - started);
    },
  });
  await finished;
  const final = chat.messages(sessionId).find(item => item.id === turnId);
  const stored = JSON.parse(getRow(turnId).metadata);
  const total = tasks.reduce((sum, ms) => sum + ms, 0);
  const lateTasks = tasks.slice(-Math.floor(tasks.length / 10));
  const seconds = pieces.length / scenario.speed;
  thread.dispose();
  chat.dispose();
  return {
    name: scenario.name,
    tokens: pieces.length,
    totalMs: +total.toFixed(1),
    msPerToken: +(total / pieces.length).toFixed(3),
    lateMsPerToken: +(
      lateTasks.reduce((sum, ms) => sum + ms, 0) /
      (pieces.length / 10)
    ).toFixed(3),
    maxTaskMs: +Math.max(...tasks).toFixed(1),
    jsThreadPercent: +((total / 1000 / seconds) * 100).toFixed(1),
    dbWrites: written.writes,
    dbMB: +(written.bytes / 1e6).toFixed(2),
    // What the reader sees and what is on disk: must not change.
    seen: hash(shown.text),
    final: hash(`${final?.text}|${final?.reasoning?.text ?? ''}`),
    disk: hash(JSON.stringify(stored.steps)),
  };
}

async function main() {
  // The store loads (nothing) by itself first.
  await bench.drain({begin() {}, end() {}});
  const only = (globalThis as any).__only as string | undefined;
  for (const scenario of SCENARIOS) {
    if (!only || only.split(',').includes(scenario.name)) {
      print(JSON.stringify(await run(scenario)));
    }
  }
}
main().catch(error => print(`FAILED ${error?.stack ?? error}`));
