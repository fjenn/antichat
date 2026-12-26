import {chatSessionStore, modelStore} from '../../../store';
import type {CompletionEngine} from '../../../utils/completionTypes';

const YIELD_POLL_MS = 120;

export interface IdleModel {
  engine: CompletionEngine;
  signal: AbortSignal;
  end(): void;
}

/**
 * The generation lease for a background job; null while the model is busy.
 * A new send queues behind the lease and flags `isStopping`. The job gives
 * way at once: the user's message always beats a background job.
 */
export function takeIdleModel(): IdleModel | null {
  const lease = modelStore.tryAcquireGeneration();
  if (!lease) {
    return null;
  }
  const yieldToUser = setInterval(() => {
    if (chatSessionStore.isStopping) {
      lease.abort();
    }
  }, YIELD_POLL_MS);
  return {
    engine: lease.engine,
    signal: lease.signal,
    end: () => {
      clearInterval(yieldToUser);
      lease.end();
    },
  };
}
