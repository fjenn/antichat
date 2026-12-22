/**
 * Watches a step while it streams, so a small model that loops never leaves
 * the user looking at "Thinking" until the context runs out.
 *
 * - Thinking that repeats itself, or runs past a budget without reaching an
 *   answer: 'cut'. The runner stops the step and answers once more with
 *   thinking off.
 * - An answer that has started repeating itself: 'stop'. The runner stops;
 *   the repeated tail is already cut from the visible text.
 * - An answer that talks about its tools instead of calling one: 'call'. The
 *   runner drops the step and asks for the call itself.
 */
import {looksRunaway} from '../../tools/loopGuard';
import {balanceStepThink, cleanModelOutput} from './index';

/** Models seen closing a thinking block their template opened. */
export const silentThinkers = new Set<string>();

/** About 2,000 tokens of thinking with no answer yet. */
export const THINKING_BUDGET_CHARS = 8000;

export type StepVerdict = 'cut' | 'stop' | 'call' | null;

export function watchStep(
  step: {content: string; reasoning: string},
  options: {
    silent?: boolean;
    budgetChars?: number;
    /** Recognises talk about the tools; only given when they matter. */
    aboutTools?: (text: string, done?: boolean) => boolean;
    /** The step is over: this is all of it. */
    done?: boolean;
  } = {},
): StepVerdict {
  const cleaned = cleanModelOutput(
    balanceStepThink(step.content, {assumeOpen: options.silent}),
    {streaming: true, repairMarkdown: false},
  );
  const answer = cleaned.content.trim();
  if (answer) {
    if (options.aboutTools?.(answer, options.done)) {
      return 'call';
    }
    return cleaned.loopDetected || looksRunaway(answer) ? 'stop' : null;
  }
  const thinking = `${step.reasoning}${cleaned.reasoning ?? ''}`;
  if (looksRunaway(thinking)) {
    return 'cut';
  }
  return thinking.length > (options.budgetChars ?? THINKING_BUDGET_CHARS)
    ? 'cut'
    : null;
}
