import fs from 'fs';
import path from 'path';

import {createEstimatingCounter} from '../context/tokenCounter';
import {installEngine, uninstallEngine} from '../install';
import {clearRequestProviders, prepareRequest} from '../prompt/registry';
import {ConversationStore} from '../store/ConversationStore';
import {Db} from '../store/driver';
import {FakeUpstream} from '../store/__tests__/support/fakeUpstream';
import {openNodeSqlite} from '../store/__tests__/support/nodeDriver';
import {resetToolInstall} from '../tools/install';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

const mockConnectivity = {
  online: true,
  subscribe: jest.fn(() => () => undefined),
};
const mockStartConnectivity = jest.fn().mockResolvedValue(undefined);
jest.mock('../../adapters/connectivity', () => ({
  connectivity: mockConnectivity,
  startConnectivity: () => mockStartConnectivity(),
}));

let mockStore: ConversationStore;
let mockOpened: Promise<void> | null = null;
jest.mock('../../adapters/conversation', () => ({
  conversationAdapter: () => ({
    // As in the app: the database is opened (and migrated) on first use,
    // which is after the installer has registered every schema.
    store: async () => {
      await (mockOpened ??= mockStore.init());
      return mockStore;
    },
    setProject: jest.fn(),
    deleteSessions: jest.fn(),
  }),
}));

const mockModels = {
  engine: {
    deviceClass: 'E' as const,
    activeModelId: null,
    subscribe: jest.fn(() => () => undefined),
  },
  backend: {
    isVerified: jest.fn().mockResolvedValue(false),
    pathFor: jest.fn(() => '/models/e.gguf'),
    availableMemoryBytes: jest.fn().mockResolvedValue(8e9),
  },
  catalogStore: {catalog: {embedding: undefined}},
  start: jest.fn().mockResolvedValue(undefined),
  stop: jest.fn(),
};

/**
 * Chats without files send the model exactly what they sent before documents
 * came: the golden file was written by this test on `main` (a335b927).
 * Re-write it there only when a change to plain chats is meant:
 * ANTICHAT_GOLDEN=1 jest plainChats
 */
const GOLDEN = path.join(__dirname, 'fixtures', 'plain-requests.json');

const long = (turns: number) =>
  Array.from({length: turns}, (_, i) => [
    {
      role: 'user',
      content: `Question ${i}: ${'tell me more about old harbours and ships. '.repeat(12)}`,
    },
    {
      role: 'assistant',
      content: `Answer ${i}: ${'harbours grew where rivers met the sea. '.repeat(30)}`,
    },
  ]).flat();

const ASK = [
  'Hi',
  'What is the capital of France?',
  'Write a poem about the sea',
  'Who won the election yesterday?',
  'Is Excel better than Google Sheets?',
  'My presentation is tomorrow and I am nervous',
  'What is 18% of 4,250?',
  'Remember that I am vegetarian',
  'How do I freeze rows in Excel?',
  'I want to learn PowerPoint, where do I start?',
  'I need help with an Excel formula that adds up a column',
  'My PDF is too large, how do I make it smaller?',
  'Explain what a PDF is',
  'Teach me how to make a PowerPoint',
  'Can you open PDF files?',
  'Make it shorter',
  'Continue',
  'Schreib mir eine kurze Geschichte über einen Leuchtturm',
  '写一首关于月亮的诗',
  'Translate "good morning" into Dutch',
  'Give me a table with three planets and their size',
];

describe('a chat without files', () => {
  it('sends the same request as before', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('no network'));
    clearRequestProviders();
    resetToolInstall();
    const driver = openNodeSqlite();
    mockOpened = null;
    mockStore = new ConversationStore({
      db: new Db(driver),
      upstream: new FakeUpstream(),
    });
    await installEngine({modelRuntime: () => mockModels as never});

    const out: Record<string, unknown> = {};
    const run = async (
      name: string,
      messages: unknown[],
      runtime: {family: string; deviceClass: string; nCtx: number},
    ) => {
      const {
        messages: sent,
        tools,
        params,
      } = await prepareRequest({
        messages: messages as never,
        session: {id: `chat-${name}`, locale: 'en'} as never,
        params: {temperature: 0.7} as never,
        runtime: {
          ...runtime,
          tokenCounter: createEstimatingCounter(4),
          now: new Date('2026-12-18T15:00:00Z'),
          timeZone: 'Europe/Berlin',
        } as never,
      });
      out[name] = JSON.parse(
        JSON.stringify({messages: sent, tools, params})
          // Call ids hold the time.
          .replace(/:[a-z0-9]{8}:\d+"/g, ':id"'),
      );
    };
    for (const runtime of [
      {family: 'lfm3', deviceClass: 'A', nCtx: 4096},
      {family: 'gemma4', deviceClass: 'C', nCtx: 8192},
      {family: 'qwen35', deviceClass: 'E', nCtx: 16384},
    ]) {
      for (const ask of ASK) {
        await run(
          `${runtime.family}: ${ask}`,
          [{role: 'user', content: ask}],
          runtime,
        );
      }
      for (const turns of [3, 40]) {
        await run(
          `${runtime.family}: after ${turns} turns`,
          [...long(turns), {role: 'user', content: 'Make it shorter'}],
          runtime,
        );
      }
    }
    uninstallEngine();
    clearRequestProviders();
    driver.close();
    if (process.env.ANTICHAT_GOLDEN) {
      fs.mkdirSync(path.dirname(GOLDEN), {recursive: true});
      fs.writeFileSync(GOLDEN, `${JSON.stringify(out, null, 1)}\n`);
    }
    const golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
    for (const name of Object.keys(golden)) {
      expect([name, out[name]]).toEqual([name, golden[name]]);
    }
  }, 60_000);
});
