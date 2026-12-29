/**
 * The tool running right now, for the live answer's status line ("Searching
 * the web", "Using Gmail"). Fed by the engine's tool events, so it also
 * covers the search the app runs before the model writes.
 */
import {useSyncExternalStore} from 'react';

import {appTitle} from '../../../engine/mcp/apps';
import {
  setWriting,
  subscribeWriting,
  writingNow,
  type Writing,
} from '../../../engine/documents/writing';
import {
  subscribeToolEvents,
  type ToolEvent,
} from '../../../engine/tools/events';

let running: {callId: string; label: string} | null = null;
const listeners = new Set<() => void>();
let unsubscribe: (() => void) | null = null;

/** `{tools: [{tool_slug: 'GMAIL_SEND_EMAIL'}]}` → `Using Gmail`. */
export function labelOf(event: Extract<ToolEvent, {type: 'started'}>): string {
  if (/^COMPOSIO_MULTI_EXECUTE/.test(event.name)) {
    const args = event.args as {tools?: Array<{tool_slug?: unknown}>};
    const slug = args.tools?.[0]?.tool_slug;
    const head = typeof slug === 'string' ? slug.split('_')[0] : '';
    if (head) {
      return `Using ${appTitle(head)}`;
    }
  }
  if (/^COMPOSIO_/.test(event.name)) {
    return 'Looking for the right action';
  }
  return event.label;
}

function onEvent(event: ToolEvent): void {
  if (event.type === 'started') {
    setWriting(null);
    running = {callId: event.callId, label: labelOf(event)};
  } else if (event.type === 'result' || event.type === 'error') {
    if (running?.callId !== event.callId) {
      return;
    }
    running = null;
  } else {
    return;
  }
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  unsubscribe ??= subscribeToolEvents(onEvent);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      unsubscribe?.();
      unsubscribe = null;
      running = null;
    }
  };
}

const nothing = () => null;

/** The file the model is writing in the live answer, or null. */
export function useWriting(live: boolean): Writing | null {
  return useSyncExternalStore(
    subscribeWriting,
    live ? writingNow : nothing,
    nothing,
  );
}

const runningLabel = () => running?.label ?? null;

/** Label of the tool at work, or null for an answer that is finished. */
export function useRunningTool(live: boolean): string | null {
  return useSyncExternalStore(
    subscribe,
    live ? runningLabel : nothing,
    nothing,
  );
}
