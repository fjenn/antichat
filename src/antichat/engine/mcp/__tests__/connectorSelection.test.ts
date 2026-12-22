/**
 * The TestFlight 1.0.0 (3) report: "check my last email" with Gmail
 * connected, then "I connected through composio", then "list your tools".
 * Real built-in tools, real connector tools, the real selection provider,
 * and a stand-in for the memory provider's three tools (the extras that
 * pushed `search_tools` out of every request).
 */
import {runInAction} from 'mobx';

import {
  clearRequestProviders,
  prepareRequest,
  registerRequestProvider,
} from '../../prompt/registry';
import type {RequestProvider, ToolDefinition} from '../../prompt/types';
import {ToolCatalog, createSearchToolsTool} from '../../tools/catalog';
import {resetChipState} from '../../tools/chips';
import {createConnectivityFlag} from '../../tools/connectivity';
import {builtinTools} from '../../tools/install';
import {createToolSelectionProvider} from '../../tools/selection';
import {COMPOSIO_EXECUTE, COMPOSIO_SEARCH} from '../composio';
import {
  CONNECT_APP,
  connectorHint,
  createConnectorHintProvider,
  registerConnectorTools,
} from '../tools';
import {makeStore} from './support';

const memoryTool = (name: string): ToolDefinition => ({
  type: 'function',
  function: {name, description: `${name}.`, parameters: {type: 'object'}},
});
const memoryProvider: RequestProvider = {
  id: 'test.memory',
  order: 50,
  contribute: () => ({
    tools: ['save_memory', 'forget_memory', 'search_chats'].map(memoryTool),
  }),
};

const runtime = {
  nCtx: 8192,
  family: 'gemma4' as const,
  modelName: 'gemma-4-E4B-it-Q4_K_M',
  now: new Date(2026, 10, 26, 3, 40),
};

async function setup(
  connected: boolean,
  toolkit = 'gmail',
  rt: Record<string, unknown> = runtime,
) {
  const {store, storage} = makeStore([]);
  if (connected) {
    await storage.setItem(
      'antichat.connectors.connections.v1',
      JSON.stringify([{id: 'ca_1', toolkit, status: 'active'}]),
    );
  }
  await store.load();
  const catalog = new ToolCatalog();
  builtinTools().forEach(tool => catalog.register(tool));
  catalog.register(createSearchToolsTool({catalog}));
  registerConnectorTools(store, catalog);
  const flag = createConnectivityFlag(true);
  clearRequestProviders();
  registerRequestProvider(
    createToolSelectionProvider({
      catalog,
      online: flag.isOnline,
      directSearch: false,
    }),
  );
  registerRequestProvider(memoryProvider);
  registerRequestProvider(createConnectorHintProvider(store));
  const history: string[] = [];
  const ask = async (text: string) => {
    history.push(text);
    const prepared = await prepareRequest({
      messages: history.map(content => ({role: 'user' as const, content})),
      session: {id: `${toolkit}-${connected}`},
      runtime: rt as typeof runtime,
    });
    const last = prepared.messages[prepared.messages.length - 1];
    return {
      tools: prepared.tools.map(tool => tool.function.name),
      user: String(last.content),
      toolChoice: (prepared.params as any).tool_choice,
      verdict: (prepared.meta as any).tools?.verdict?.decision as string,
    };
  };
  return {store, ask};
}

describe('connector tools reach the request', () => {
  beforeEach(() => resetChipState());
  afterAll(() => clearRequestProviders());

  it('offers the Gmail tools with Gmail connected, also on follow-ups', async () => {
    const {ask} = await setup(true);
    const first = await ask('Could you check my last email I sent?');
    expect(first.tools).toEqual(
      expect.arrayContaining([COMPOSIO_SEARCH, COMPOSIO_EXECUTE]),
    );
    expect(first.tools.length).toBeLessThanOrEqual(8);
    expect(first.toolChoice).toBeUndefined();
    expect(first.user).toContain('Connected apps: Gmail');

    // No app named: the tools stay switched on for the chat.
    const second = await ask('I connected through composio');
    expect(second.tools).toEqual(
      expect.arrayContaining([COMPOSIO_SEARCH, COMPOSIO_EXECUTE]),
    );
    expect(second.user).toContain('Connected apps: Gmail');
  });

  it('keeps search_tools when the memory tools take seats', async () => {
    const {ask} = await setup(true);
    const listed = await ask('What tools do you have?');
    expect(listed.tools).toContain('search_tools');
    expect(listed.tools).toContain('save_memory');
    expect(listed.tools.length).toBeLessThanOrEqual(8);
    expect(listed.user).toContain('Connected apps: Gmail');
  });

  it('offers the Connect card when Gmail is not connected', async () => {
    const {ask} = await setup(false);
    const first = await ask('Could you check my last email I sent?');
    expect(first.tools[0]).toBe(CONNECT_APP);
    expect(first.tools).not.toContain(COMPOSIO_SEARCH);
    expect(first.user).toContain('Gmail is not connected yet');
    const second = await ask('Ok, how do I do that?');
    expect(second.tools).toContain(CONNECT_APP);
  });

  it('takes "email" to mean Outlook when Outlook is the connected one', async () => {
    const {ask} = await setup(true, 'outlook');
    for (const text of [
      'Check my latest email',
      'Kan je mijn laatste mails bekijken?',
    ]) {
      const asked = await ask(text);
      expect(asked.tools).toEqual(
        expect.arrayContaining([COMPOSIO_SEARCH, COMPOSIO_EXECUTE]),
      );
      expect(asked.user).toContain('Connected apps: Outlook');
      expect(asked.user).not.toContain('Gmail is not connected');
    }
  });

  it('offers the Outlook tools after Outlook is connected mid-chat', async () => {
    const {store, ask} = await setup(false, 'outlook');
    const first = await ask('Check my emails in Outlook');
    expect(first.tools[0]).toBe(CONNECT_APP);
    expect(first.user).toContain('Outlook is not connected yet');
    runInAction(() =>
      (store as any).applyConnections([
        {id: 'ca_1', toolkit: 'outlook', status: 'active'},
      ]),
    );
    const second = await ask('Done, I logged in. Try again');
    expect(second.tools).toEqual(
      expect.arrayContaining([COMPOSIO_SEARCH, COMPOSIO_EXECUTE]),
    );
  });

  it('offers a connected app to a message that does not name it', async () => {
    const {ask} = await setup(true, 'slack');
    const asked = await ask('Any new messages from my team?');
    expect(asked.tools).toContain(COMPOSIO_SEARCH);
  });

  it('says nothing for a message about no app', async () => {
    const {store} = await setup(true);
    expect(connectorHint('What is 2 plus 2?', store)).toBeNull();
  });

  it('takes "notes" in a request for a file as what the file is about', async () => {
    const {store} = await setup(false, 'none-files');
    const hint = (text: string) => connectorHint(text, store);
    expect(
      hint('Make a PowerPoint from these notes: launch 4 March'),
    ).toBeNull();
    expect(hint('Make a calendar for 2027 in Excel')).toBeNull();
    expect(hint('Make a PDF of my unread emails')).toContain('Gmail');
    expect(hint('Make a Word document from my Notion page')).toContain(
      'Notion',
    );
    // Without a file nothing changes.
    expect(hint('Find my notes about the launch')).toContain('Notion');
  });
});

describe('a server model', () => {
  beforeEach(() => resetChipState());
  afterAll(() => clearRequestProviders());

  it('decides on the web itself; a phone model gets the search forced', async () => {
    const question = 'Who won the Formula 1 race last weekend?';
    const phone = await (await setup(false, 'none-phone')).ask(question);
    expect(phone.verdict).toBe('force');
    const cloud = await (
      await setup(false, 'none-cloud', {
        ...runtime,
        modelName: 'publik-balanced',
        family: 'generic',
        nCtx: 128000,
        remote: true,
      })
    ).ask(question);
    expect(cloud.verdict).toBe('auto');
    expect(cloud.tools).toContain('web_search');
  });
});
