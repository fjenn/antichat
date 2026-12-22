/**
 * "I found the news. I will now update the document." and then the answer
 * ends: nothing was updated. Asked once more, the model makes the call.
 */

/** A promise to act at the end of an answer, with no call after it. */
export const PROMISES_ACTION =
  /(?:^|[.!:]\s+)(?:(?:now )?i(?:'ll|’ll| will| am going to|'m going to|’m going to)(?: now)?|let me(?: now)?) (?:update|create|make|add|put|write|save|generate|edit|change|prepare|turn)\b[^.?!]*[.!]?\s*$/i;

export const PROMISE_NUDGE =
  '[System Notice] You said you will do it now, but no tool was called, so nothing has happened yet. Call the tool now with the right arguments; if it cannot be done, tell the user it was not done.';

const FILE_TOOL = /^(?:create_file|edit_file|pdf_action)$/;

interface Params {
  messages?: unknown[];
  tools?: Array<{function?: {name?: string}}>;
}

const offersFileTools = (params: Params) =>
  (params.tools ?? []).some(tool => FILE_TOOL.test(tool.function?.name ?? ''));

const textOf = (result: any): string =>
  String(result?.content || result?.text || '');

const called = (result: any): boolean =>
  (result?.tool_calls?.length ?? 0) > 0 ||
  /<\|?tool_call|"name"\s*:\s*"(?:create_file|edit_file|pdf_action)"/.test(
    textOf(result),
  );

export function withFollowThrough<
  E extends {completion: (...args: any[]) => Promise<any>},
>(engine: E): E {
  let nudged = false;
  const completion = async (params: Params, onData?: (data: any) => void) => {
    const result = await engine.completion(params, onData);
    const said = textOf(result).trim();
    if (
      nudged ||
      !offersFileTools(params) ||
      called(result) ||
      !PROMISES_ACTION.test(said)
    ) {
      return result;
    }
    nudged = true;
    return engine.completion(
      {
        ...params,
        messages: [
          ...(params.messages ?? []),
          {role: 'assistant', content: said},
          {role: 'user', content: PROMISE_NUDGE},
        ],
      },
      onData,
    );
  };
  return new Proxy(engine, {
    get: (target, key) =>
      key === 'completion' ? completion : Reflect.get(target, key),
  });
}
