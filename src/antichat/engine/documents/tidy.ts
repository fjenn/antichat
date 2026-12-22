/**
 * A small model sometimes thinks out loud after a file tool: it quotes the
 * tool, the notes it was given or its own plan. The user gets a plain line
 * instead. Only for answers that used one of the document tools.
 */
import {tells} from './intent';
import {CREATE_FILE, EDIT_FILE, PDF_ACTION, TOO_HARD_NOTE} from './tools';

/** "I can add that.", "What is the new text?": said instead of done. */
const PROMISES =
  /(?<![\p{L}])(?:i(?:['’]ll| will| can(?:['’]t|not)?| need| don['’]t have| am unable|['’]m unable)|shall i|should i|would you like|do you want|let me know|please (?:tell|provide|give|specify)|(?:what|which|where) (?:is|are|should|would|do)|without knowing|ich (?:kann|werde|brauche)|soll ich|möchtest du|puedo|necesito|quieres que|je (?:peux|vais)|voulez-vous|veux-tu|posso|vuoi|quer que|ik (?:kan|zal)|wil je)(?![\p{L}])/iu;
const INSIDE =
  /\b(?:edit_file|create_file|pdf_action|rewrite action|tool (?:response|call|result|reported|output)|function call|correct(?:ed)? call|reference the paragraph numbers|the user (?:said|asked|wants|sees|did)|you only see|in the prompt|system prompt)|["“'`]#+ ?Title|\[Heading \d\]|^\s*(?:```(?:sql)?\s*)?SELECT\s[\s\S]{1,300}?\sFROM\s/i;

/** An answer that is nothing but the name of a tool and a few scraps. */
const BARE_CALL = new RegExp(
  `^\\W*(${CREATE_FILE}|${EDIT_FILE}|${PDF_ACTION})(?![\\p{L}_])[^\\n]{0,80}\\s*$`,
  'u',
);

/** "They want me to call create_file": its notes, shown when no call came. */
const NAMES_TOOL = new RegExp(
  `(?:\\bme to|\\bi(?:['’]ll| will| should| need to| must| can)?|\\blet me|\\bnow) (?:call|use|invoke|run) (?:the )?(${CREATE_FILE}|${EDIT_FILE}|${PDF_ACTION})(?![\\p{L}_(])`,
  'iu',
);

const isDocumentTool = (name: string) =>
  name === CREATE_FILE || name === EDIT_FILE || name === PDF_ACTION;
const isFileTool = (name?: string) =>
  !!name && (isDocumentTool(name) || name === 'sql_query');

/**
 * The test for a running answer, when file tools were sent with it. Only
 * asked while no tool has worked yet, so "I've changed it" is untrue.
 */
export const aboutTools = (tools: unknown, said = '') =>
  Array.isArray(tools) && tools.some(tool => isFileTool(tool?.function?.name))
    ? (text: string, done = false) =>
        INSIDE.test(text) ||
        (done &&
          tools.some(tool => tool?.function?.name === EDIT_FILE) &&
          (claims(text) ||
            (text.length < 400 && tells(said) && PROMISES.test(text))))
    : undefined;

const isTooHard = (result: {type: string; summary?: string}): boolean =>
  !!result.summary?.includes(TOO_HARD_NOTE);

/** The same refused call once more: the model will not get it right now. */
export const isStuck = (
  outcomes: ReadonlyArray<{
    toolName: string;
    result: {type: string; summary?: string};
  }>,
): boolean =>
  outcomes.length > 0 &&
  outcomes.every(
    ({toolName, result}) =>
      isDocumentTool(toolName) &&
      result.type === 'error' &&
      /\[System Notice\] Call skipped/.test(result.summary ?? ''),
  );

/** "I've updated cv.docx": untrue when nothing was saved. */
const CLAIMS =
  /(?<![\p{L}])(?:i(?:['’]ve| have| just)? (?:successfully )?(?:updat|chang|add|edit|rewr|rewor|ma[dk]e|creat|sav|short|remov|delet|replac|translat|fill|merg|rotat|renam|insert|appl|set|adjust|correct|fix)\p{L}*|(?:has|have) been (?:\p{L}+ )?\p{L}+ed|here (?:is|are) (?:the|your) (?:updated|new|edited|revised)|is (?:now )?(?:ready|done|updated|saved)|ich habe \p{L}+|wurde \p{L}+|he (?:\p{L}+ado|\p{L}+ido|hecho)|se ha \p{L}+|j['’]ai \p{L}+|a été \p{L}+|ho \p{L}+[tsr]o|è stato|eu \p{L}+ei|foi \p{L}+d[oa]|ik heb \p{L}|is (?:aangepast|bijgewerkt|toegevoegd))(?!\p{L})/iu;
/** "I haven't changed it", "could not be saved": no claim. */
const DENIES =
  /(?:n['’]t|\bnot\b|\bunable\b|\bcannot\b|\bfailed\b|\bnicht\b|\bkein|\bno (?:he|se|pude|puedo)\b|\bpas\b|\bnon\b|\bnão\b|\bniet\b)/i;
/** Sentence by sentence: "I've updated it. However, I can't ..." claims. */
const claims = (text: string): boolean =>
  text
    .split(/(?<=[.!?])[*_"”)]*\s+|\n+/)
    .some(one => CLAIMS.test(one) && !DENIES.test(one));

interface Step {
  content?: string;
  toolOutcomes?: Array<{
    toolName: string;
    result: {type: string; summary?: string};
  }>;
}

/**
 * The steps with every leaking text replaced, or null when there is nothing
 * to tidy. `plain` words the line that takes its place.
 */
export function tidySteps<T extends Step>(
  all: readonly T[],
  plain: (result: 'made' | 'notMade' | 'notChanged' | 'tooHard') => string,
  /** The files the turn made, as saved (the cards under the answer). */
  made: readonly string[] = [],
): T[] | null {
  const steps = withNames(withoutToolTalk(withoutNotes(all)), made);
  return tidied(steps, plain) ?? (steps === all ? null : [...steps]);
}

const MADE =
  /\b(?:Made|Saved) (.+?\.(?:docx|pptx|xlsx|pdf|csv|md|txt|html))\b/g;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * "Launch_Presentation.pptx": the name the model asked for, saved as
 * "Launch Presentation.pptx". The answer names the file the user sees.
 */
function withNames<T extends Step>(
  steps: readonly T[],
  made: readonly string[],
): readonly T[] {
  const names = [
    ...made,
    ...steps
      .flatMap(step => step.toolOutcomes ?? [])
      .filter(outcome => isDocumentTool(outcome.toolName))
      .flatMap(({result}) =>
        [...(result.summary ?? '').matchAll(MADE)].map(found => found[1]),
      ),
  ].filter((name, at, all) => name.includes(' ') && all.indexOf(name) === at);
  if (names.length === 0) {
    return steps;
  }
  let changed = false;
  const out = steps.map(step => {
    let content = step.content ?? '';
    for (const name of names) {
      const asked = new RegExp(
        name
          .split(' ')
          .map(escape)
          .join('[_ ]+')
          .replace(/^/, '(?<![\\p{L}\\p{N}_])'),
        'giu',
      );
      content = content.replace(asked, found =>
        found === name ? found : ((changed = true), name),
      );
    }
    return content === (step.content ?? '') ? step : {...step, content};
  });
  return changed ? out : steps;
}

/**
 * "I lack a tool to make a Word file": said above the file the app made of
 * the answer. Those paragraphs go; the rest stays.
 */
const DENIAL =
  /(?:can(?:no|['’])?t|unable to|not able to|lack|do(?:n['’]t| not) have)[^.\n]{0,60}(?:tools?|create_file|functions?|(?:create|generate|make|write|save)[^.\n]{0,20}(?:files?|documents?))/iu;
export function withoutDenials(text: string): string {
  const parts = text.split(/\n{2,}/);
  const kept = parts.filter(part => !DENIAL.test(part));
  return kept.length === parts.length || !kept.join('').trim()
    ? text
    : kept.join('\n\n');
}

/** "(Note: I did not use any tools because …)": about the model, not for the user. */
const TOOL_TALK =
  /^\(?\s*(?:\*{0,2}note\*{0,2}:\s*)?i (?:did not|didn['’]t|do not|don['’]t|will not|won['’]t) (?:use|call|need) (?:any )?(?:of the )?(?:tools?|functions?|tool calls?)(?![\p{L}])[^\n]*$/iu;
function withoutToolTalk<T extends Step>(steps: readonly T[]): readonly T[] {
  let changed = false;
  const out = steps.map(step => {
    const parts = (step.content ?? '').split(/\n{2,}/);
    const kept = parts.filter(part => !TOOL_TALK.test(part.trim()));
    if (kept.length === parts.length || !kept.join('').trim()) {
      return step;
    }
    changed = true;
    return {...step, content: kept.join('\n\n')};
  });
  return changed ? out : steps;
}

/** "That failed, I will try again": notes between two tries are not news. */
function withoutNotes<T extends Step>(steps: readonly T[]): readonly T[] {
  const tried = (step: T) =>
    (step.toolOutcomes ?? []).filter(one => isDocumentTool(one.toolName));
  let failed = false;
  let changed = false;
  const out = steps.map(step => {
    const note = failed && tried(step).length > 0 && !!step.content?.trim();
    failed ||= tried(step).some(one => one.result.type === 'error');
    changed ||= note;
    return note ? {...step, content: ''} : step;
  });
  return changed ? out : steps;
}

function tidied<T extends Step>(
  steps: readonly T[],
  plain: (result: 'made' | 'notMade' | 'notChanged' | 'tooHard') => string,
): T[] | null {
  const used = steps
    .flatMap(step => step.toolOutcomes ?? [])
    .filter(outcome => isDocumentTool(outcome.toolName));
  const worked = used.some(
    ({result}) => result.type !== 'error' && !isTooHard(result),
  );
  const text = steps.map(step => step.content ?? '').join('\n');
  const bare =
    used.length === 0 ? (BARE_CALL.exec(text) ?? NAMES_TOOL.exec(text)) : null;
  if (bare) {
    const line = plain(bare[1] === CREATE_FILE ? 'notMade' : 'notChanged');
    return steps.map((step, i) => ({
      ...step,
      content: i === steps.length - 1 ? line : '',
    }));
  }
  const tooHard = !worked && used.some(outcome => isTooHard(outcome.result));
  const untrue = tooHard || (!worked && claims(text));
  if (used.length === 0 || !(INSIDE.test(text) || untrue)) {
    // Nothing was made and nothing was said: the user is told at least that.
    if (used.length === 0 || text.trim()) {
      return null;
    }
  }
  const line = plain(
    worked
      ? 'made'
      : tooHard
        ? 'tooHard'
        : used.every(outcome => outcome.toolName === CREATE_FILE)
          ? 'notMade'
          : 'notChanged',
  );
  let said = false;
  const texts = steps.map(step => {
    if (!step.content) {
      return step;
    }
    const kept = worked
      ? step.content
          .split(/\n{2,}/)
          .filter(part => !INSIDE.test(part))
          .join('\n\n')
          .trim()
      : '';
    said ||= kept.length > 0;
    return {...step, content: kept};
  });
  if (!said) {
    texts[texts.length - 1] = {...texts[texts.length - 1], content: line};
  }
  return texts;
}
