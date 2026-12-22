/**
 * The phone's own models on everyday requests about files, through the app's
 * real request chain and agent loop. Skipped unless ANTICHAT_DOCS_EVAL is
 * set: `tools/antichat/documents/eval.sh` starts the model and runs this.
 */
import * as fs from 'fs';
import * as path from 'path';

import {runAgent} from '../../../../services/agent/AgentRunner';
import {visibleStepContent} from '../../../../utils/chat';
import type {ModelFamily} from '../../prompt/modelFamily';
import {
  clearRequestProviders,
  prepareRequest,
  registerRequestProvider,
} from '../../prompt/registry';
import {installPromptEngine} from '../../prompt/install';
import type {DeviceClass} from '../../prompt/types';
import {hasFiles, hasFileTools} from '../../files/provider';
import {toolCatalog} from '../../tools/catalog';
import {registerBuiltinTools} from '../../tools/install';
import {createToolSelectionProvider} from '../../tools/selection';
import {asTalentEngine} from '../../tools/talentAdapter';
import {setConnectivity} from '../../tools/connectivity';
import {newlyActivatedTools} from '../../tools/turnState';
import {createEvalEngine} from '../../tools/__tests__/support/server';
import {directCall, withDirectCall} from '../direct';
import {withAnswer} from '../answer';
import {withSecondTry} from '../translation';
import {formatOf} from '../edit';
import {pdfFields} from '../pdf';
import {aboutTools, isStuck} from '../tidy';
import {watchStep} from '../../prompt/hygiene/stepWatch';
import {openChat, pdfText} from './support/chat';
import {createFile} from '../create';
import {
  FRESH,
  FRESH2,
  FRESH3,
  FRESH4,
  FRESH5,
  FRESH6,
  FRESH7,
  FRESH8,
  FRESH9,
  FRESH10,
  FRESH11,
  FRESH12,
  FRESH13,
  FRESH14,
  FRESH15,
  TEXTS,
  TALKS,
} from './support/fresh';
import {PAGES, PAGE_REQUESTS} from './support/pages';
import {REQUESTS, type Made, type Request} from './support/requests';

const setup = process.env.ANTICHAT_DOCS_EVAL;
const only = (process.env.ANTICHAT_DOCS_ONLY ?? '').split(',').filter(Boolean);
const seeds = (process.env.ANTICHAT_DOCS_SEEDS ?? '42').split(',').map(Number);
const SET = process.env.ANTICHAT_DOCS_SET;
const NEW: Record<string, Request[]> = {
  fresh: FRESH,
  fresh2: FRESH2,
  fresh3: FRESH3,
  fresh4: FRESH4,
  fresh5: FRESH5,
  fresh6: FRESH6,
  fresh7: FRESH7,
  fresh8: FRESH8,
  fresh9: FRESH9,
  fresh10: FRESH10,
  fresh11: FRESH11,
  fresh12: FRESH12,
  fresh13: FRESH13,
  fresh14: FRESH14,
  fresh15: FRESH15,
  talks: TALKS,
  pages: PAGE_REQUESTS,
};
const fresh = NEW[SET ?? ''];
const out = process.env.ANTICHAT_DOCS_OUT ?? '';
const FIXTURES = path.join(
  __dirname,
  '../../../../../tools/antichat/documents/test/fixtures/edit-inplace',
);
const SETS = [
  'edit-inplace.jsonl',
  'holdout/holdout.jsonl',
  'holdout2/holdout2.jsonl',
  'holdout3/holdout3.jsonl',
  'holdout4/holdout4.jsonl',
];

const LEASE = [
  'Lease agreement\n\nBetween Harbour Homes (landlord) and Ana López (tenant), for the flat at Quay Street 9.\n\nThe rent is 900 euros a month, due on the first day of every month.',
  'Deposit\n\nThe tenant pays a deposit of 1,800 euros before moving in. It is returned within six weeks after the flat is handed back.',
  'Repairs\n\nThe landlord repairs the roof, the heating and the windows. The tenant may keep one cat. Notice is three months.',
];

async function pdf(name: string): Promise<Uint8Array> {
  const {PDFDocument} = require('@cantoo/pdf-lib');
  const doc = await PDFDocument.create();
  if (name === 'form.pdf') {
    const page = doc.addPage();
    const form = doc.getForm();
    form.createTextField('full_name').addToPage(page);
    form.createTextField('date_of_birth').addToPage(page);
    form.createCheckBox('newsletter').addToPage(page);
    const country = form.createDropdown('country');
    country.setOptions(['France', 'Germany', 'Spain']);
    country.addToPage(page);
    pdfText.set(name, [
      'Membership form\nFull name\nDate of birth\nCountry\nNewsletter',
    ]);
  } else {
    LEASE.forEach(() => doc.addPage());
    pdfText.set(name, LEASE);
  }
  return doc.save();
}

const fixture = (name: string): Uint8Array => {
  for (const dir of ['', 'holdout', 'holdout2', 'holdout4', '..']) {
    const file = path.join(FIXTURES, dir, name);
    if (fs.existsSync(file)) {
      return new Uint8Array(fs.readFileSync(file));
    }
  }
  throw new Error(name);
};

interface Model {
  port: number;
  family: ModelFamily;
  name: string;
  nCtx: number;
  deviceClass: DeviceClass;
}

async function converse(
  model: Model,
  files: Array<{name: string; bytes: Uint8Array}>,
  say: string[],
  seed: number,
) {
  const chat = await openChat({
    deviceClass: model.deviceClass,
    nCtx: model.nCtx,
  });
  clearRequestProviders();
  installPromptEngine({postTurn: false, persistSummaries: false});
  registerBuiltinTools();
  registerRequestProvider(
    createToolSelectionProvider({
      hasAttachment: hasFiles,
      hasFileTools,
      directSearch: false,
      online: () => true,
    }),
  );
  chat.engine.providers.forEach(registerRequestProvider);
  // "+form.pdf" in `say`: the file is attached at that point of the talk.
  const later = (name: string) => say.includes(`+${name}`);
  for (const file of files.filter(one => !later(one.name))) {
    await chat.attach(file.name, file.bytes);
  }
  const talents = new Map(
    [...toolCatalog.all().map(asTalentEngine), ...chat.engine.tools].map(
      tool => [tool.name, tool],
    ),
  );
  const history: any[] = [];
  const log: any[] = [];
  let answer = '';
  let touched: string[] = [];
  let first = {tools: [] as string[], promptTokens: 0};
  const started = Date.now();
  // As on the phone (utils/completionSettingsVersions.ts), whatever the model.
  const phone = withSecondTry(
    withAnswer(
      createEvalEngine(model.port, {
        temperature: Number(process.env.ANTICHAT_DOCS_TEMP ?? 0.7),
        top_k: 40,
        top_p: 0.95,
        min_p: 0.05,
        seed,
        // The phone sets no limit; a page is long.
        n_predict: SET === 'pages' ? 7000 : 2048,
      }),
    ),
  );
  for (const text of say) {
    if (text.startsWith('+')) {
      const file = files.find(one => `+${one.name}` === text)!;
      await chat.attach(file.name, file.bytes);
      continue;
    }
    const before = await chat.engine.store.list('s1');
    history.push({role: 'user', content: text});
    const request = await prepareRequest({
      messages: [...history],
      session: {id: 's1', locale: 'en'} as never,
      runtime: {
        nCtx: model.nCtx,
        deviceClass: model.deviceClass,
        modelName: model.name,
        family: model.family,
      } as never,
    });
    first = {
      tools: request.tools.map(tool => tool.function.name),
      promptTokens: 0,
    };
    const steps: Array<{content: string; toolCalls?: any[]}> = [];
    let content = '';
    // What the app carries out by itself (adapters/fileOrders.ts).
    const answered = [...history]
      .reverse()
      .find(message => message.role === 'assistant') as
      | {content?: unknown}
      | undefined;
    const engine = withDirectCall(
      phone as any,
      () =>
        directCall(
          chat.service,
          's1',
          text,
          typeof answered?.content === 'string' ? answered.content : '',
        ),
      (key, values) => `${key} ${Object.values(values).join(' ')}`,
    );
    for await (const event of runAgent({
      engine,
      initialParams: {
        ...request.params,
        messages: request.messages,
        tools: request.tools,
      } as never,
      allowedTalentNames: request.tools.map(tool => tool.function.name),
      talentLookup: name => talents.get(name),
      triggerMarkers: [],
      messageId: 'm',
      moreTools: offered => newlyActivatedTools(offered),
      isStuck,
      watchStep: step =>
        watchStep(step, {
          done: step.done,
          aboutTools: aboutTools(request.tools, text),
        }),
    } as never)) {
      if (event.type === 'step_started') {
        content = '';
      } else if (event.type === 'step_finished') {
        steps.push({content, toolCalls: event.toolCalls});
      } else if (event.type === 'token') {
        content += event.delta.content ?? '';
      } else if (event.type === 'tool_call_finished') {
        log.push({
          tool: event.outcome.toolName,
          result: event.outcome.responseContent.slice(0, 500),
        });
      } else if (event.type === 'run_finished') {
        const last = event.result.finalResult.content ?? '';
        if (steps.length && !steps[steps.length - 1].content) {
          steps[steps.length - 1].content = last;
        }
      } else if (event.type === 'run_failed') {
        log.push({failed: String(event.error)});
      }
    }
    log.push(
      ...steps.map(step => ({
        said: step.content.slice(0, 1200),
        calls: step.toolCalls?.map(call => call.function),
      })),
    );
    answer = steps
      .map(step => visibleStepContent(step as never))
      .filter(Boolean)
      .join('\n\n');
    const known = new Set(before.map(file => file.id));
    let now = (await chat.engine.store.list('s1')).filter(
      file => !known.has(file.id),
    );
    const rescued = await chat.engine.documents.completeTurn(
      's1',
      answer,
      now.length > 0,
    );
    if (typeof rescued === 'string') {
      log.push({rescued, answer});
      answer = rescued;
    } else if (rescued) {
      log.push({rescued: rescued.file.name});
      now = [rescued.file];
    }
    touched = [...new Set(now.map(file => file.name))];
    history.push({role: 'assistant', content: answer || '(file)'});
  }
  const made: Made = {
    text: {},
    versions: {},
    touched,
    answer,
    fields: {},
    pages: {},
  };
  const newest = await chat.service.files('s1');
  for (const file of newest) {
    made.versions[file.name] = file.version;
    if (file.kind === 'pdf') {
      const bytes = await chat.io.readBytes(file.uri);
      const {PDFDocument} = require('@cantoo/pdf-lib');
      made.pages[file.name] = (await PDFDocument.load(bytes)).getPageCount();
      made.fields[file.name] = Object.fromEntries(
        (await pdfFields(bytes)).map(field => [field.name, field.value]),
      );
      // What was printed, as the page the phone would lay out.
      made.text[file.name] = (chat.io.printed[chat.io.printed.length - 1] ?? '')
        .replace(/<style[\s\S]*?<\/style>/g, '')
        .replace(/<li>/g, '\n- ')
        .replace(/<[^>]+>/g, ' ');
      if (!made.text[file.name]) {
        // Pages taken out or turned: nothing is printed, the result says which.
        made.text[file.name] = log
          .map(step => String((step as {result?: string}).result ?? ''))
          .join('\n');
      }
    } else {
      made.text[file.name] = await chat.service.markdownOf(file);
      if (file.kind === 'html') {
        (made.source ??= {})[file.name] = await chat.service.sourceOf(file);
      }
    }
  }
  const bytes: Record<string, Uint8Array> = {};
  for (const file of newest) {
    if (formatOf(file.name) || file.kind === 'html') {
      bytes[file.name] = await chat.io.readBytes(file.uri);
    }
  }
  chat.close();
  return {
    made,
    log,
    bytes,
    tools: first.tools,
    ms: Date.now() - started,
    promptTokens: 0,
    generated: phone.generatedTokens,
  };
}

(setup ? describe : describe.skip)('documents with a real model', () => {
  jest.setTimeout(3 * 3600_000);
  // PptxGenJS takes its browser path on the phone, which has no Node.
  beforeAll(() => {
    Object.defineProperty(process.versions, 'node', {value: undefined});
  });
  it('runs every request', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    setConnectivity({isOnline: () => true} as never);
    const model = JSON.parse(setup!) as Model;
    const report: any[] = [];
    const note = (id: string, kind: string, wrong: string | null, run: any) => {
      report.push({id, kind, pass: !wrong, wrong, ...run, bytes: undefined});
      fs.appendFileSync(
        path.join(out, 'progress.txt'),
        `${wrong ? 'FAIL' : 'ok  '} ${id} ${Math.round(run.ms / 100) / 10}s ${wrong ?? ''}\n`,
      );
    };
    fs.mkdirSync(out, {recursive: true});
    const wanted = (id: string) =>
      !only.length || only.some(part => id.startsWith(part));
    for (const seed of seeds) {
      for (const request of (fresh ?? REQUESTS).filter((r: Request) =>
        wanted(r.id),
      )) {
        const files: Array<{name: string; bytes: Uint8Array}> = [];
        for (const name of request.files ?? []) {
          files.push({
            name,
            bytes: PAGES[name]
              ? new TextEncoder().encode(PAGES[name])
              : name.endsWith('.pdf')
                ? await pdf(name)
                : TEXTS[name]
                  ? await createFile(TEXTS[name], {
                      format: formatOf(name) ?? 'docx',
                      title: name.replace(/\.\w+$/, ''),
                      paper: 'A4',
                      printPdf: async () => new Uint8Array(),
                    })
                  : fixture(name),
          });
        }
        const run = await converse(model, files, request.say, seed);
        let wrong: string | null;
        try {
          wrong = request.judge(run.made);
        } catch (error) {
          wrong = String(error);
        }
        note(request.id, request.kind, wrong, run);
        for (const [name, bytes] of Object.entries(run.bytes)) {
          const dir = path.join(out, 'files', request.id);
          fs.mkdirSync(dir, {recursive: true});
          fs.writeFileSync(path.join(dir, name.replace(/\//g, '_')), bytes);
        }
      }
      // The Mac's tasks: scored by its own checker afterwards (eval.sh).
      for (const set of fresh ? [] : SETS) {
        const dir = path.join(FIXTURES, path.dirname(set));
        const tasks = fs
          .readFileSync(path.join(FIXTURES, set), 'utf8')
          .trim()
          .split('\n')
          .map(line => JSON.parse(line))
          .filter(task => wanted(task.id));
        for (const task of tasks) {
          const run = await converse(
            model,
            [
              {
                name: task.file,
                bytes: new Uint8Array(
                  fs.readFileSync(path.join(dir, task.file)),
                ),
              },
            ],
            [task.instruction],
            seed,
          );
          note(
            task.id,
            'mac',
            run.made.touched.includes(task.file) ? null : 'not changed',
            run,
          );
          const target = path.join(
            out,
            'mac',
            path.basename(set, '.jsonl'),
            task.id,
          );
          fs.mkdirSync(target, {recursive: true});
          fs.writeFileSync(path.join(target, task.file), run.bytes[task.file]);
        }
      }
    }
    fs.writeFileSync(
      path.join(out, 'report.json'),
      JSON.stringify(report, null, 1),
    );
  });
});
