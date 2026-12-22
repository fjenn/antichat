import {withFollowThrough} from '../followThrough';

const tools = [{type: 'function', function: {name: 'edit_file'}}];

it('asks once more when the answer only promises the file', async () => {
  const seen: any[] = [];
  const answers = [
    {
      content:
        'I found some news from today. I will now update the document with this information.',
    },
    {
      content: '',
      tool_calls: [{function: {name: 'edit_file', arguments: '{}'}}],
    },
  ];
  const engine = withFollowThrough({
    completion: async (params: any, _onData?: unknown) => {
      seen.push(params);
      return answers.shift();
    },
  });
  const result = await engine.completion({
    messages: [{role: 'user', content: 'Can find news of today.'}],
    tools,
  });
  expect(result?.tool_calls).toHaveLength(1);
  expect(seen[1].messages.at(-1).content).toContain('You said you will');
});

it('leaves other answers and chats without file tools alone', async () => {
  let calls = 0;
  const engine = withFollowThrough({
    completion: async (_params: unknown, _onData?: unknown) => {
      calls += 1;
      return {content: 'I will now update the document.'};
    },
  });
  await engine.completion({
    messages: [],
    tools: [{function: {name: 'web_search'}}],
  });
  expect(calls).toBe(1);
  const other = withFollowThrough({
    completion: async (_params: unknown, _onData?: unknown) => {
      calls += 1;
      return {content: 'Here are the headlines of today.'};
    },
  });
  await other.completion({messages: [], tools});
  expect(calls).toBe(2);
});
