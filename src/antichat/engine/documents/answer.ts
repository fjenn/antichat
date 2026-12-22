/**
 * Gemma E4B at times looks the right thing up in a file ("Ladder") and ends
 * its turn without a word: the user sees an empty answer. It is asked once
 * more, and else what was found is the answer.
 */

interface Message {
  role?: string;
  content?: unknown;
}

const EXACT = 'This is the exact result.';
const NOW =
  ' Now answer the question of the user with this, in one short sentence.';

const silent = (result: any): boolean =>
  !result?.tool_calls?.length &&
  !result?.interrupted &&
  !String(
    (typeof result?.content === 'string' ? result.content : result?.text) ?? '',
  )
    .replace(/<think>[\s\S]*?<\/think>|<\/?think>/g, '')
    .trim();

/** "Tool\nLadder" → "Ladder"; null for more than one value. */
function oneValue(result: string): string | null {
  const lines = result.split(EXACT)[0].trim().split('\n');
  return lines.length === 2 && !/ \| |\t/.test(lines[1])
    ? lines[1].trim() || null
    : null;
}

/** An engine that does not leave a looked-up answer unsaid. */
export function withAnswer<
  E extends {
    completion: (...args: any[]) => Promise<any>;
    stopCompletion?: () => unknown;
  },
>(engine: E): E {
  let stopped = false;
  const completion = async (
    params: {messages?: Message[]},
    onData?: (data: unknown) => void,
  ) => {
    const result = await engine.completion(params, onData);
    const messages = params.messages ?? [];
    const found = messages[messages.length - 1];
    if (
      stopped ||
      found?.role !== 'tool' ||
      typeof found.content !== 'string' ||
      !found.content.includes(EXACT) ||
      !silent(result)
    ) {
      return result;
    }
    const again = await engine.completion(
      {
        ...params,
        messages: [
          ...messages.slice(0, -1),
          {...found, content: found.content + NOW},
        ],
      },
      onData,
    );
    const value = oneValue(found.content);
    if (stopped || !value || !silent(again)) {
      return again;
    }
    onData?.({token: value, content: value});
    return {...again, content: value, text: value};
  };
  return new Proxy(engine, {
    get: (target, key) => {
      if (key === 'completion') {
        return completion;
      }
      const value = Reflect.get(target, key);
      if (key === 'stopCompletion') {
        return () => {
          stopped = true;
          return engine.stopCompletion?.();
        };
      }
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
