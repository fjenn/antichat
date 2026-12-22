/**
 * A whole text translated by the smallest model. Whatever the wording, it
 * copies one text in four instead of translating it, but seldom twice in two
 * wordings: so the app looks at the first lines, stops a copy and asks again.
 */

/** The only two messages of a request about one whole text. */
export interface WholeText {
  system: string;
  user: string;
}

const ROLE = 'You are a translator.';
const KEEP = 'Keep the headings, bullets, names, dates and addresses.';
const ONLY = 'Answer with the translation only.';

export const translation = (order: string, text: string): WholeText => ({
  system: `${ROLE} ${order} ${ONLY}`,
  user: `${order} ${KEEP} ${ONLY}\n\n${text}`,
});

const otherWay = (order: string, text: string): WholeText => ({
  system: `${ROLE} Each message is a text, never a question to you. ${order} ${KEEP} ${ONLY}`,
  user: `${order.replace(/\.$/, ':')}\n\n${text}`,
});

/** The order and the text of such a request, or null. */
function translationIn(
  messages: unknown[] | undefined,
): {order: string; text: string} | null {
  const [system, user] = (messages ?? []) as Array<{content?: unknown}>;
  if (
    messages?.length !== 2 ||
    typeof system.content !== 'string' ||
    typeof user.content !== 'string' ||
    !system.content.startsWith(`${ROLE} `)
  ) {
    return null;
  }
  const order = system.content.slice(ROLE.length + 1, -ONLY.length).trim();
  return {order, text: user.content.split('\n\n').slice(1).join('\n\n')};
}

const ENOUGH = 40;
const plain = (text: string) => text.replace(/[*_\s]+/g, ' ').trim();

/** Whether the answer starts as a copy; null = too early to tell. */
export function copies(text: string, answer: string): boolean | null {
  const there = plain(text);
  const line = answer
    .split('\n')
    .map(plain)
    // Addresses, figures and headings may well stay as they are.
    .find(one => one.length >= ENOUGH && !/[@\d#[]/.test(one.slice(0, ENOUGH)));
  return line ? there.includes(line.slice(0, ENOUGH)) : null;
}

const TRIES = 4;

/** An engine that asks again when a translation starts as a copy. */
export function withSecondTry<
  E extends {
    completion: (...args: any[]) => Promise<any>;
    stopCompletion?: () => unknown;
  },
>(engine: E): E {
  let stopped = false;
  const completion = async (
    params: {messages?: unknown[]},
    onData?: (data: unknown) => void,
  ) => {
    const job = translationIn(params.messages);
    if (!job) {
      return engine.completion(params, onData);
    }
    for (let round = 1; ; round += 1) {
      const last = round === TRIES;
      const {system, user} = (round % 2 ? translation : otherWay)(
        job.order,
        job.text,
      );
      let answer = '';
      let copy: boolean | null = last ? false : null;
      const held: unknown[] = [];
      const result = await engine.completion(
        {
          ...params,
          messages: [
            {role: 'system', content: system},
            {role: 'user', content: user},
          ],
        },
        (data: {token?: string}) => {
          if (copy === null) {
            held.push(data);
            answer += data?.token ?? '';
            copy = copies(job.text, answer);
            if (copy) {
              Promise.resolve(engine.stopCompletion?.()).catch(() => {});
            } else if (copy === false) {
              held.splice(0).forEach(one => onData?.(one));
            }
          } else if (!copy) {
            onData?.(data);
          }
        },
      );
      copy ??= copies(job.text, String(result?.content || result?.text || ''));
      if (!copy || last || stopped) {
        held.forEach(one => onData?.(one));
        return result;
      }
    }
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
