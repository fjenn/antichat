import {withAnswer} from '../answer';

const FOUND =
  'Tool\nLadder\n\nThis is the exact result. Give the user the figure as it is.';

const ask = async (replies: object[], content = FOUND, role = 'tool') => {
  const completion = jest.fn(async (_params: any, _onData?: any) =>
    replies.shift(),
  );
  const told: string[] = [];
  const result: any = await withAnswer({completion}).completion(
    {
      messages: [
        {role: 'user', content: 'cheapest?'},
        {role, content},
      ],
    },
    (data: any) => told.push(data.token),
  );
  return {said: result.content, told, completion};
};

it('asks once more when the model found it and said nothing', async () => {
  const {said, completion} = await ask([
    {content: ''},
    {content: 'The ladder is the cheapest.'},
  ]);
  expect(said).toBe('The ladder is the cheapest.');
  const [params] = completion.mock.calls[1];
  expect(params.messages).toHaveLength(2);
  expect(params.messages[1].content).toMatch(/Ladder[\s\S]*Now answer/);
});

it('says the value itself when it stays silent', async () => {
  const {said, told} = await ask([{content: ''}, {content: '</think>'}]);
  expect([said, told]).toEqual(['Ladder', ['Ladder']]);
});

it('leaves every other turn alone', async () => {
  const call = {content: '', tool_calls: [{}]};
  for (const [reply, content, role] of [
    [{content: 'The ladder.'}, FOUND, 'tool'],
    [call, FOUND, 'tool'],
    [{content: '', interrupted: true}, FOUND, 'tool'],
    [{content: ''}, 'Saved a.docx.', 'tool'],
    [{content: ''}, FOUND, 'user'],
  ] as Array<[object, string, string]>) {
    expect(
      (await ask([reply], content, role)).completion,
    ).toHaveBeenCalledTimes(1);
  }
});
