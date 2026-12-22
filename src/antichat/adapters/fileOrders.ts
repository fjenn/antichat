/**
 * File orders the app carries out by itself (documents/direct.ts), put in
 * front of the engine of a turn. A chat without files is not touched.
 */
import {withAnswer} from '../engine/documents/answer';
import {
  beyondStandIn,
  directCall,
  withDirectCall,
} from '../engine/documents/direct';
import {withFollowThrough} from '../engine/documents/followThrough';
import {withSecondTry} from '../engine/documents/translation';
import {getFilesEngine} from '../engine/files/install';
import {detectModelFamily, isStandInModel} from '../engine/prompt/modelFamily';
import {translate} from '../locales';
import {hasLargerModel} from './turnExtras';

interface Turn {
  sessionId: string | null;
  text: string;
  messages?: unknown[];
}

const textOf = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map(part => String(part?.text ?? '')).join(' ')
      : '';

/** Llama 3.2 1B and the like, when LFM3 has no room on the phone. */
function onStandIn(): boolean {
  const {modelStore} = require('../../store') as typeof import('../../store');
  const model = modelStore.activeModel;
  return (
    !!modelStore.context &&
    isStandInModel({
      family: detectModelFamily({name: model?.name, id: model?.id}),
      modelName: model?.name,
    })
  );
}

export function withFileOrders<
  E extends {completion: (...args: any[]) => Promise<any>},
>(engine: E, turn: Turn): E {
  const documents = getFilesEngine()?.engine.documents;
  if (!documents) {
    return engine;
  }
  const {service} = documents;
  const last = (messages: unknown[], role: string) =>
    messages.map(one => (one as {role?: string})?.role).lastIndexOf(role);
  const messages = turn.messages ?? [];
  const at = last(messages, 'assistant');
  const textAt = (index: number) =>
    textOf((messages[index] as {content?: unknown} | undefined)?.content);
  const before = textAt(at);
  const asked = textAt(last(messages.slice(0, Math.max(0, at)), 'user'));
  return withDirectCall(
    withSecondTry(withAnswer(withFollowThrough(engine))),
    async tools => {
      const call =
        // A small model rewrites a text in the chat, without tools.
        (tools
          ? await directCall(service, turn.sessionId, turn.text, before, asked)
          : null) ??
        (onStandIn()
          ? // "Can I have this as a PDF?" after a short answer: the file. A
            // larger model sorts that out itself.
            ((await directCall(service, turn.sessionId, turn.text, '')) ??
            (await beyondStandIn(service, turn.sessionId, turn.text)))
          : null);
      if (call && !call.tool) {
        documents.answeredItself(turn.sessionId);
      }
      return call;
    },
    (key, values) =>
      translate(
        `files.result.${key === 'tooSmall' && hasLargerModel() ? 'tooSmallHere' : key}`,
        values,
      ),
  );
}
