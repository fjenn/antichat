import {withDirectCall} from '../direct';
import {inEnglish, onlyOneStep} from '../intent';
import {sentenceIn, withSentence} from '../said';

it('carries the sentence of the app through a tool result', () => {
  const text = withSentence('Saved form.pdf.', 'I filled in “Name”.');
  expect(sentenceIn(text)).toBe('I filled in “Name”.');
  expect(sentenceIn('Saved form.pdf.')).toBeNull();
});

it('is the answer, without asking the model', async () => {
  const engine = {completion: jest.fn(async () => ({content: 'model'}))};
  const own = withDirectCall(
    engine as any,
    async () => null,
    key => key,
  );
  const tools = [{function: {name: 'pdf_action'}}];
  const user = {role: 'user', content: 'merge these'};
  await own.completion({messages: [user], tools});
  const onData = jest.fn();
  const answer = await own.completion(
    {
      messages: [
        user,
        {role: 'tool', content: withSentence('Saved.', 'I did.')},
      ],
      tools,
    },
    onData,
  );
  expect(answer.content).toBe('I did.');
  expect(onData).toHaveBeenCalledWith(
    expect.objectContaining({content: 'I did.'}),
  );
  expect(engine.completion).toHaveBeenCalledTimes(1);
});

it('only for one thing to do, in English', () => {
  expect(onlyOneStep('Merge these two into one')).toBe(true);
  expect(onlyOneStep('Merge these and remove page 2')).toBe(false);
  expect(onlyOneStep('rotate page 1, what does it say?')).toBe(false);
  expect(inEnglish('My name is Eva Costa and I live in Porto')).toBe(true);
  expect(inEnglish('Mein Name ist Eva Costa und ich wohne in Porto')).toBe(
    false,
  );
});
