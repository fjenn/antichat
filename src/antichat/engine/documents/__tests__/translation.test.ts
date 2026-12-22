import {copies, translation, withSecondTry} from '../translation';

const TEXT =
  '# Letter\n\nDear Mr. Peeters,\n\nI am writing to thank you for the friendly service in the house.';
const GOOD =
  '# Carta\n\nEstimado Sr. Peeters,\n\nLe escribo para agradecerle el servicio amable en la casa.';

/** Gives these answers in turn, word by word, until it is stopped. */
function fake(answers: string[]) {
  const asked: string[] = [];
  let stopped = false;
  const engine = {
    stops: 0,
    async stopCompletion() {
      engine.stops += 1;
      stopped = true;
    },
    async completion(params: any, onData?: (data: any) => void) {
      asked.push(params.messages[0].content);
      stopped = false;
      let content = '';
      for (const token of answers[asked.length - 1].split(/(?<= )/)) {
        if (stopped) {
          break;
        }
        content += token;
        onData?.({token});
      }
      return {content};
    },
  };
  return {engine, asked};
}

const {system, user} = translation('Translate it into Spanish.', TEXT);
const params = {
  messages: [
    {role: 'system', content: system},
    {role: 'user', content: user},
  ],
};

it('tells a copy from a translation by its first long line', () => {
  expect(copies(TEXT, '# Letter\n\nDear Mr.')).toBeNull();
  expect(copies(TEXT, TEXT)).toBe(true);
  expect(copies(TEXT, GOOD)).toBe(false);
});

it('stops a copy early, asks in other words and shows only the good one', async () => {
  const {engine, asked} = fake([`${TEXT}\n\n${'More. '.repeat(50)}`, GOOD]);
  let seen = '';
  const result = await withSecondTry(engine).completion(params, data => {
    seen += data.token;
  });
  expect(result.content).toBe(GOOD);
  expect(seen).toBe(GOOD);
  expect(engine.stops).toBe(1);
  expect(asked[1]).not.toBe(asked[0]);
  expect(asked[1]).toContain('Translate it into Spanish.');
});

it('ends after four copies, and at once when the user stops', async () => {
  const always = fake(Array(9).fill(TEXT));
  await withSecondTry(always.engine).completion(params);
  expect(always.asked).toHaveLength(4);

  const halted = fake(Array(9).fill(TEXT));
  const engine = withSecondTry(halted.engine);
  const running = engine.completion(params);
  engine.stopCompletion();
  await running;
  expect(halted.asked).toHaveLength(1);
});

it('leaves every other request alone', async () => {
  const {engine, asked} = fake([TEXT]);
  const other = {messages: [{role: 'system', content: 'You are AntiChat.'}]};
  await withSecondTry(engine).completion(other);
  expect(asked).toEqual(['You are AntiChat.']);
});
