// The document part of the unattended run on real phones (selftest.ts): makes,
// shortens, changes and reads files the way a user asks for it, and reports
// for each step whether a real file came out of it.
import {getPorts} from '../adapters';
import {madeFile} from '../adapters/madeFiles';
import {turnExtrasFor} from '../adapters/turnExtras';
import {diagEvent} from './diagnostics';

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

interface Step {
  ask: string;
  /** A new chat starts here. */
  fresh?: boolean;
  /** Attach the newest file with this ending first. */
  attach?: string;
  file?: RegExp;
  version?: number;
  /** What the text of the file, or the answer, has to contain. */
  has?: RegExp;
  /** The smallest model leaves this kind of change alone, and says so. */
  limited?: boolean;
}

const LIMITED = /too small to change/i;

const STEPS: Step[] = [
  {
    fresh: true,
    ask: 'Write a short CV for Ana Lima, a junior accountant in Porto, as a Word document',
    file: /\.docx$/,
    has: /Ana Lima/i,
  },
  {
    ask: 'In the Word file, change Ana Lima to Eva Costa',
    file: /\.docx$/,
    version: 2,
    has: /Eva Costa/i,
  },
  {ask: 'Make it shorter and put it in a PDF', file: /\.pdf$/},
  {
    fresh: true,
    attach: 'pdf',
    ask: 'Whose CV is this, and what is their job?',
    has: /account/i,
  },
  {
    fresh: true,
    ask: 'Make an Excel list of 4 fruits with the price of each and a total row',
    file: /\.xlsx$/,
    has: /SUM|total/i,
  },
  {
    ask: 'Rename the price column to Cost',
    file: /\.xlsx$/,
    version: 2,
    has: /Cost/,
    limited: true,
  },
  // A sum, not "the query failed".
  {
    ask: 'What do all the fruits cost together?',
    has: /^(?!.*(?:quer(?:y|ies)|column name|failed)).*\d/is,
  },
  {
    fresh: true,
    ask: 'Make a 3 slide PowerPoint about bees',
    file: /\.pptx$/,
    has: /bee/i,
  },
  {ask: 'Can I have this as a PDF?', file: /\.pdf$/, has: /bee/i},
  {
    fresh: true,
    attach: 'docx',
    ask: 'Translate it into Spanish',
    file: /\.docx$/,
    has: /contab|contad|experiencia|información|educación/i,
  },
];

const textOf = (data: {pages?: Array<{text: string}>} | undefined) =>
  (data?.pages ?? []).map(page => page.text).join('\n');

export async function documentCheck(): Promise<void> {
  const {chat, files} = getPorts();
  let conversationId: string | null = null;
  const last = new Map<string, string>();
  let passed = 0;
  for (const step of STEPS) {
    const started = Date.now();
    try {
      if (step.fresh) {
        conversationId = null;
      }
      const source = step.attach ? last.get(step.attach) : undefined;
      const stored = source ? await madeFile(source) : null;
      let attachments;
      if (stored) {
        const draft = await files.add(null, {
          id: `selftest-${Date.now()}`,
          kind: 'document',
          name: stored.name,
          uri: stored.uri,
        });
        const until = Date.now() + 60_000;
        const ready = () =>
          files
            .drafts(null)
            .find(item => item.attachment.id === draft.attachment.id)?.state
            .status === 'ready';
        while (!ready() && Date.now() < until) {
          await sleep(300);
        }
        attachments = files.drafts(null).map(item => item.attachment);
      }
      const sent = await chat.send(conversationId, {
        text: step.ask,
        attachments,
      });
      if (attachments) {
        files.markSent(null);
      }
      conversationId = sent.conversationId;
      await sleep(300);
      while (
        chat.isGenerating(conversationId) &&
        Date.now() - started < 420_000
      ) {
        await sleep(500);
      }
      await sleep(1500);
      const list = chat.messages(conversationId);
      const answer = list[list.length - 1];
      const made = turnExtrasFor(answer.id).files ?? [];
      const view = made.find(file => !step.file || step.file.test(file.name));
      const row = view ? await madeFile(view.id) : null;
      const text = row ? textOf(row.data) : (answer.text ?? '');
      const declined =
        !!step.limited && !view && LIMITED.test(answer.text ?? '');
      const pass =
        declined ||
        ((!step.file || (!!view && (row?.size ?? 0) > 500)) &&
          (!step.version || view?.version === step.version) &&
          (!step.has || step.has.test(text)));
      if (view) {
        last.set(view.name.split('.').pop()!, view.id);
      }
      passed += pass ? 1 : 0;
      diagEvent('selftest_document', {
        pass,
        declined,
        ask: step.ask,
        file: view?.name ?? null,
        version: view?.version ?? null,
        bytes: row?.size ?? 0,
        seconds: (Date.now() - started) / 1000,
        text: text.slice(0, 160),
        answer: (answer.text ?? '').slice(0, 120),
      });
    } catch (error) {
      diagEvent('selftest_document', {
        pass: false,
        ask: step.ask,
        error: String(error),
        seconds: (Date.now() - started) / 1000,
      });
    }
  }
  diagEvent('selftest_documents', {passed, of: STEPS.length});
}
