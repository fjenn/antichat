import {createDocumentTools} from '../tools';
import fs from 'fs';
import path from 'path';

import {beginTurn, endTurn} from '../../tools/turnState';
import {LOOP_POLICY, LoopGuard} from '../../tools/loopGuard';
import {RepairState} from '../../tools/repair';
import {documentPart, nameFor} from '..';
import {
  clearRequestProviders,
  prepareRequest,
  registerRequestProvider,
} from '../../prompt/registry';
import {asksForFile} from '../intent';
import {plainMarkdown} from '../markdown';
import {pageList, pdfFields} from '../pdf';
import {fileNameOf, formatNamed} from '../service';
import {sentenceIn} from '../said';
import {openChat, pdfText} from './support/chat';

type Chat = Awaited<ReturnType<typeof openChat>>;
let chat: Chat;

beforeEach(async () => {
  clearRequestProviders();
  chat = await openChat();
  chat.engine.providers.forEach(registerRequestProvider);
});
afterEach(() => chat.close());

const ask = (text: string, before: any[] = [], runtime: object = {}) =>
  prepareRequest({
    messages: [
      {role: 'system', content: 'You are helpful.'},
      ...before,
      {role: 'user', content: text},
    ] as never,
    session: {id: 's1'},
    runtime: {nCtx: 8192, deviceClass: 'C', ...runtime} as never,
  });
const offered = (request: Awaited<ReturnType<typeof ask>>) =>
  request.tools.map(tool => tool.function.name);
const run = async (name: string, args: object) =>
  (await chat.engine.tools
    .find(tool => tool.name === name)!
    .execute(args, {} as never)) as any;

describe('which messages ask for a file', () => {
  it.each([
    'Make me a PDF about bees',
    'Write a cover letter as a Word document',
    'put that in a word doc',
    'as a pdf please',
    'PDF bitte',
    'Create a presentation about our winter menu',
    'turn my notes into slides',
    'Give me an Excel sheet with my expenses',
    'export this to csv',
    'Can you create a document with these notes?',
    'Erstelle eine Präsentation über Bienen',
    'Hazme un PDF con esto',
    'Fais-moi une présentation sur les abeilles',
    '做一个关于蜜蜂的 PDF',
  ])('%s', text => expect(asksForFile(text)).toBe(true));

  it.each([
    'What is a PDF?',
    'How do I freeze the top row in Excel?',
    'Write a poem about bees',
    'What does the word serendipity mean?',
    'Find another word for happy',
    'Explain this in one word',
    'Give me a word that rhymes with orange',
    'Write a cover letter for a bakery',
    'Should I file a complaint?',
    'I want to file a tax return',
    'hi',
    'What is the weather in Lisbon?',
    'Why does PowerPoint crash?',
  ])('not: %s', text => expect(asksForFile(text)).toBe(false));
});

it('changes nothing for a chat without files', async () => {
  for (const text of ['hi', 'Write a poem about bees', 'What is a PDF?']) {
    const request = await ask(text);
    expect(request.messages).toEqual([
      {role: 'system', content: 'You are helpful.'},
      {role: 'user', content: text},
    ]);
    expect(request.tools).toEqual([]);
    expect(request.params).toEqual({});
  }
});

it('offers only the tools the chat can use', async () => {
  expect(offered(await ask('Write a letter as a PDF'))).toEqual([
    'create_file',
  ]);
  await chat.service.create('s1', {
    name: 'Letter.docx',
    content: '# Letter\n\nDear Anna,\n\nsee you on Friday.',
  });
  const request = await ask('make it friendlier');
  expect(offered(request)).toEqual(['edit_file', 'create_file']);
  const system = String(request.messages[0].content);
  expect(system).toContain('Letter.docx (docx, 1 section; made by you');
  expect(system).toMatch(/\d+ Dear Anna,/);
});

it('carries out an order without thinking first, and takes its litter', async () => {
  const sent = async (text: string, runtime: object = {}) =>
    (
      (await prepareRequest({
        messages: [{role: 'user', content: text}] as never,
        session: {id: 's1', thinking: true},
        params: {enable_thinking: true} as never,
        runtime: {nCtx: 8192, deviceClass: 'C', ...runtime} as never,
      })) as any
    ).params;
  const thinks = async (text: string, runtime: object = {}) =>
    (await sent(text, runtime)).enable_thinking;
  expect(await thinks('Why is the sky blue?')).toBe(true);
  expect(await thinks('Write a letter as a PDF')).toBe(false);
  await chat.service.create('s1', {
    name: 'Letter.docx',
    content: '# Letter\n\nDear Anna,\n\nsee you on Friday.',
  });
  expect(await thinks('make this shorter')).toBe(false);
  const budget = async (family: string) =>
    (await sent('make this shorter', {family})).thinking_budget_tokens;
  expect(await budget('gemma4')).toBe(0);
  // "Unexpected empty grammar stack": LFM3 can't have its block closed.
  expect(await budget('lfm3')).toBeUndefined();
  expect(await budget('qwen35')).toBeUndefined();
  expect(await thinks('What would you think of this letter?')).toBe(true);
  const change = {action: 'replace_text', find: 'Anna', replace: 'Eva'};
  expect(
    (await run('edit_file', {edits: [change, [], 'Letter.docx']})).summary,
  ).toContain('Saved Letter.docx as version 2');
  expect(await thinks('make this shorter', {remote: true})).toBe(true);
});

it('a change that is made twice is not called a failure', async () => {
  await chat.service.create('s1', {
    name: 'Lease.docx',
    content: '# 合同\n\n每月租金为8500元，于每月5日前支付。',
  });
  const said = '把租金改成9000元';
  await ask(said);
  const call = (find: string) =>
    chat.engine.tools
      .find(tool => tool.name === 'edit_file')!
      .execute({edits: [{action: 'replace_text', find, replace: '9000元'}]}, {
        userText: said,
      } as never) as any;
  const first = await call('8500元');
  expect(first.summary).toContain('version 2');
  const again = await call('8500元');
  expect(again.type).not.toBe('error');
  expect(again.summary).toContain('already in Lease.docx');
  // Something that really is not there still fails.
  const other = (await chat.engine.tools
    .find(tool => tool.name === 'edit_file')!
    .execute(
      {edits: [{action: 'replace_text', find: '王芳', replace: '李明'}]},
      {userText: said} as never,
    )) as any;
  expect(other.type).toBe('error');
});

it('keeps the original and stacks versions', async () => {
  const first = await chat.service.create('s1', {
    name: 'Plan.docx',
    content: '# Plan\n\nWe open on Monday.\n\n- Paint\n- Clean',
  });
  const before = await chat.io.readBytes(first.file.uri);
  const answer = await run('edit_file', {
    edits: [{op: 'replace_text', find: 'Monday', replace: 'Tuesday'}],
  });
  expect(answer.summary).toContain('version 2');
  expect(answer.summary).toContain('Tuesday');
  const [now, ...others] = await chat.service.files('s1');
  expect(others).toEqual([]);
  expect(now).toMatchObject({name: 'Plan.docx', version: 2, made: true});
  expect(await chat.service.markdownOf(now)).toBe(
    '# Plan\n\nWe open on Tuesday.\n\n- Paint\n- Clean',
  );
  expect(await chat.io.readBytes(first.file.uri)).toEqual(before);
  // The same name again: version 3, then back to the first.
  await chat.service.create('s1', {name: 'plan.docx', content: 'All new.'});
  const back = await chat.service.restore(first.file.id);
  expect(back.file.version).toBe(4);
  expect(await chat.service.markdownOf(back.file)).toContain('Monday');
  expect(await chat.engine.store.versions(first.file.id)).toHaveLength(4);
  // Made files are never taken for drafts of a closed composer.
  expect(await chat.engine.store.abandoned()).toEqual([]);
});

it('says so when nothing was saved', async () => {
  await chat.service.create('s1', {name: 'A.docx', content: 'Text here.'});
  const wrong = await run('edit_file', {
    edits: [{op: 'replace_text', find: 'Nowhere', replace: 'x'}],
  });
  expect(wrong.type).toBe('error');
  expect(wrong.summary).toMatch(/was not changed.*Do not say it is done/s);
  expect((await chat.service.files('s1'))[0].version).toBe(1);
  const empty = await run('create_file', {name: 'B.pdf'});
  expect(empty.type).toBe('error');
});

it('uses the last answer, and takes calls however they are written', async () => {
  await ask('Put that in a Word file', [
    {role: 'user', content: 'Write a letter'},
    {
      role: 'assistant',
      content:
        'Sure, here is your letter:\n\n# Dear Anna\n\nSee you soon.\n\nLet me know if you want changes!',
    },
  ]);
  const made = await run('create_file', {
    filename: 'Letter',
    format: 'docx',
    from: 'last answer',
  });
  expect(made.type).toBe('text');
  const [file] = await chat.service.files('s1');
  expect(await chat.service.markdownOf(file)).toBe(
    '# Dear Anna\n\nSee you soon.',
  );
});

it('converts between formats without the model writing the text', async () => {
  await chat.attach('costs.csv', 'Item;Price\nLamp;12,50\nChair;40');
  await run('create_file', {name: 'Costs.xlsx', from: 'costs.csv'});
  await run('create_file', {name: 'Costs.docx', from: 'costs.csv'});
  await run('create_file', {name: 'Costs.pdf', from: 'Costs.docx'});
  const files = await chat.service.files('s1');
  expect(files.map(file => file.name)).toEqual([
    'costs.csv',
    'Costs.xlsx',
    'Costs.docx',
    'Costs.pdf',
  ]);
  expect(chat.io.printed[0]).toContain('Chair');
  pdfText.set('lease.pdf', [
    'Lease\n\nThe tenant pays 900 euros at the start of every month, and the\nlandlord repairs the roof when it leaks or when the gutters are\nblocked.\n\n• Notice: 3 months\n• Deposit: 2 rents',
  ]);
  const {PDFDocument} = require('@cantoo/pdf-lib');
  const doc = await PDFDocument.create();
  doc.addPage();
  await chat.attach('lease.pdf', await doc.save());
  await run('create_file', {name: 'Lease.docx', from: 'lease.pdf'});
  const lease = (await chat.service.files('s1')).pop()!;
  expect(await chat.service.markdownOf(lease)).toBe(
    'Lease\n\nThe tenant pays 900 euros at the start of every month, and the landlord repairs the roof when it leaks or when the gutters are blocked.\n\n- Notice: 3 months\n- Deposit: 2 rents',
  );
});

describe('PDF actions', () => {
  const form = async () => {
    const {PDFDocument} = require('@cantoo/pdf-lib');
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const fields = doc.getForm();
    fields.createTextField('applicant.full_name').addToPage(page);
    fields.createCheckBox('newsletter').addToPage(page);
    const country = fields.createDropdown('country');
    country.setOptions(['Germany', 'Spain']);
    country.addToPage(page);
    doc.addPage();
    doc.addPage();
    return (await doc.save()) as Uint8Array;
  };

  it('fills in a form the model knows the fields of', async () => {
    await chat.attach('form.pdf', await form());
    const request = await ask('Fill this in for Ana López from Spain');
    expect(offered(request)).toContain('pdf_action');
    expect(String(request.messages[0].content)).toContain(
      '- country (one of: Germany, Spain)',
    );
    await run('pdf_action', {
      action: 'fill_form',
      fields: {'Full name': 'Ana López', newsletter: true, country: 'spain'},
    });
    const [filled] = await chat.service.files('s1');
    expect(filled.version).toBe(2);
    expect(
      (await pdfFields(await chat.io.readBytes(filled.uri))).map(f => f.value),
    ).toEqual(['Ana López', 'yes', 'Spain']);
    // A script the form's font has no letters for.
    await ask('The name is محمد 李雷');
    await run('pdf_action', {
      action: 'fill',
      fields: {full_name: 'محمد 李雷'},
    });
    const [again] = await chat.service.files('s1');
    expect((await pdfFields(await chat.io.readBytes(again.uri)))[0].value).toBe(
      'محمد 李雷',
    );
    const wrong = await run('pdf_action', {
      action: 'fill_form',
      fields: {iban: 'x'},
    });
    expect(wrong.summary).toMatch(/no field "iban"/);
  });

  it('ticks a box only when the user said so', async () => {
    const pdf = createDocumentTools({
      service: chat.service,
      currentSessionId: () => 's1',
      lastAnswer: () => undefined,
    }).find(tool => tool.name === 'pdf_action')!;
    const fields = {full_name: 'Ana', newsletter: 'yes'};
    const fill = async (userText: string) => {
      const name = `${userText.length}.pdf`;
      await chat.attach(name, await form());
      const told = (await pdf.execute(
        {action: 'fill_form', files: [name], fields},
        {
          userText,
        } as never,
      )) as any;
      const made = (await chat.service.files('s1')).find(
        file => file.name === name,
      )!;
      const now = await pdfFields(await chat.io.readBytes(made.uri));
      return [now.map(field => field.value), told.text];
    };
    const [left, told] = await fill('fill in the form with my name, Ana');
    expect(left).toEqual(['Ana', undefined, undefined]);
    expect(told).toContain('did not mention it: newsletter');
    for (const said of [
      'my name is Ana and yes to the newsletters',
      'fill it in for Ana and tick the box',
    ]) {
      expect((await fill(said))[0]).toEqual(['Ana', 'yes', undefined]);
    }
  });

  it('an e-mail address is no street', async () => {
    const pdf = createDocumentTools({
      service: chat.service,
      currentSessionId: () => 's1',
      lastAnswer: () => undefined,
    }).find(tool => tool.name === 'pdf_action')!;
    await chat.attach('form.pdf', await form());
    const told = (await pdf.execute(
      {
        action: 'fill_form',
        fields: {full_name: 'ana.lima@example.com', country: 'Spain'},
      },
      {userText: 'Fill this in: ana.lima@example.com, Spain'} as never,
    )) as any;
    const said = sentenceIn(told.text);
    expect(said).toContain('- Country: Spain');
    expect(said).toContain('no field for ana.lima@example.com');
    const [file] = await chat.service.files('s1');
    expect(
      (await pdfFields(await chat.io.readBytes(file.uri))).map(f => f.value),
    ).toEqual([undefined, undefined, 'Spain']);
  });

  it('a town said once is no street, and a box is not empty', async () => {
    const pdf = createDocumentTools({
      service: chat.service,
      currentSessionId: () => 's1',
      lastAnswer: () => undefined,
    }).find(tool => tool.name === 'pdf_action')!;
    const {PDFDocument} =
      require('@cantoo/pdf-lib') as typeof import('@cantoo/pdf-lib');
    const doc = await PDFDocument.create();
    const page = doc.addPage([300, 300]);
    for (const [i, name] of ['full_name', 'street', 'city'].entries()) {
      doc
        .getForm()
        .createTextField(name)
        .addToPage(page, {y: 40 * i});
    }
    doc.getForm().createCheckBox('newsletter').addToPage(page, {y: 200});
    await chat.attach('form.pdf', await doc.save());
    const told = (await pdf.execute(
      {
        action: 'fill_form',
        fields: {full_name: 'Ana Lima', street: 'Porto', city: 'Porto'},
      },
      {userText: 'Fill this in: Ana Lima, Porto'} as never,
    )) as any;
    const said = sentenceIn(told.text);
    expect(said).toContain('- City: Porto');
    expect(said).not.toContain('- Street');
    expect(said).toContain('Still empty: Street. ');
    expect(said).toContain('I didn’t tick “Newsletter”');
  });

  it('asks for the items when there are none', async () => {
    const create = createDocumentTools({
      service: chat.service,
      currentSessionId: () => 's1',
      lastAnswer: () => undefined,
    }).find(tool => tool.name === 'create_file')!;
    const make = (userText: string, content: string) =>
      create.execute({name: 'items.xlsx', content}, {
        userText,
      } as never) as any;
    const blank = 'Item,Price\n[Item 1],[Price]\n[Item 2],[Price]';
    const none = await make('Put the items in an Excel file', blank);
    expect(none.isError).toBe(true);
    expect(sentenceIn(none.text)).toMatch(/Attach a file or photo/);
    expect(await chat.service.files('s1')).toHaveLength(0);
    // Invented ones are no better.
    const made = await make(
      'Put the items in an Excel file',
      'Item,Price\nLaptop,1500\nMouse,75',
    );
    expect(made.isError).toBe(true);
    const asked = await make('Make an empty Excel template for items', blank);
    expect(asked.isError).toBeUndefined();
  });

  it('sends back once what does not add up with the file', async () => {
    const create = createDocumentTools({
      service: chat.service,
      currentSessionId: () => 's1',
      lastAnswer: () => undefined,
    }).find(tool => tool.name === 'create_file')!;
    await chat.attach('form.pdf', await form());
    const content =
      'Item,Price\nFlat White,7,80 €\nFlat White,7,80 €\nJuice,4,50 €\nTotal,12,30 €';
    const make = () =>
      create.execute({name: 'items.xlsx', content}, {
        userText: 'Put the items in an Excel file',
      } as never) as any;
    expect((await make()).text).toContain('adds up to 20.1');
    expect((await make()).text).toContain('Made items.xlsx');
  });

  it('a form holds only what the user said', async () => {
    const pdf = createDocumentTools({
      service: chat.service,
      currentSessionId: () => 's1',
      lastAnswer: () => undefined,
      userTexts: () => ['I am from Germany'],
    }).find(tool => tool.name === 'pdf_action')!;
    await chat.attach('form.pdf', await form());
    const fill = (fields: object, userText: string) =>
      pdf.execute({action: 'fill_form', fields}, {userText} as never) as any;
    const values = async () => {
      const [file] = await chat.service.files('s1');
      return (await pdfFields(await chat.io.readBytes(file.uri))).map(
        field => field.value,
      );
    };
    const said = 'Please write Ana Lima in this form';
    const old = {full_name: 'Eva Costa', country: 'Spain'};
    const refused = await fill(old, said);
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('"Spain" (country)');
    // Still the same: those fields stay empty, and the user is told.
    const kept = await fill({full_name: 'Ana Lima', country: 'Spain'}, said);
    expect(await values()).toEqual(['Ana Lima', undefined, undefined]);
    expect(kept.text).toContain('Left empty');
    const alone = await fill(
      {full_name: 'Ana'},
      'My name is Ana and I like this',
    );
    expect(sentenceIn(alone.text)).toBe(
      'I filled in the form:\n\n- Applicant full name: Ana\n\nStill empty: Country. Tell me what goes there and I’ll add it.\n\nI didn’t tick “Newsletter”. Tell me if you want it.',
    );
    // A city for a country list: the rest is filled in, the list stays empty.
    const city = await fill(
      {full_name: 'Ana Lima', country: 'Porto'},
      'Fill this in: Ana Lima, Porto',
    );
    expect(city.isError).toBeFalsy();
    expect(await values()).toEqual(['Ana Lima', undefined, undefined]);
    expect(sentenceIn(city.text)).toContain('Still empty: Country');
    // Said earlier in the chat.
    await fill({country: 'Germany'}, said);
    expect((await values())[2]).toBe('Germany');
    // What is remembered is what is asked for.
    await fill({full_name: 'Eva Costa'}, 'fill it in with my details');
    expect((await values())[0]).toBe('Eva Costa');
  });

  it('the smallest model does not touch a spreadsheet', async () => {
    const bytes = new Uint8Array(
      fs.readFileSync(
        path.resolve(
          __dirname,
          '../../../../../tools/antichat/documents/test/fixtures/edit-inplace/sales.xlsx',
        ),
      ),
    );
    await chat.attach('sales.xlsx', bytes);
    const edit = {
      file: 'sales.xlsx',
      edits: [{action: 'set_cell', column: 'C', row: 6, value: 'West'}],
    };
    const tryWith = async (runtime: object) => {
      await prepareRequest({
        messages: [{role: 'user', content: 'set the region to West'}] as never,
        session: {id: 's1'},
        runtime: {nCtx: 8192, deviceClass: 'B', ...runtime} as never,
      });
      return run('edit_file', edit);
    };
    expect((await tryWith({family: 'lfm3'})).summary).toContain(
      'Too hard for this model',
    );
    expect((await chat.service.files('s1'))[0].version).toBe(1);
    // A model on a server is not small, whatever its name.
    expect((await tryWith({family: 'lfm3', remote: true})).type).not.toBe(
      'error',
    );
  });

  it('merges, keeps, deletes and turns pages', async () => {
    const {PDFDocument} = require('@cantoo/pdf-lib');
    const count = async (file: {uri: string}) =>
      (
        await PDFDocument.load(await chat.io.readBytes(file.uri))
      ).getPageCount();
    await chat.attach('a.pdf', await form());
    await chat.attach('b.pdf', await form());
    await run('pdf_action', {action: 'merge'});
    const files = await chat.service.files('s1');
    expect(await count(files[2])).toBe(6);
    expect(
      await run('pdf_action', {action: 'split', file: 'a.pdf', pages: '2-3'}),
    ).toMatchObject({type: 'text'});
    await run('pdf_action', {action: 'delete', file: 'b.pdf', pages: [1]});
    await run('pdf_action', {action: 'rotate', file: 'b', pages: 'all'});
    const now = await chat.service.files('s1');
    expect(await count(now.find(f => f.name === 'a.pdf')!)).toBe(2);
    expect(now.find(f => f.name === 'b.pdf')!.version).toBe(3);
    const none = await run('pdf_action', {
      action: 'keep_pages',
      file: 'a.pdf',
      pages: '9',
    });
    expect(none.summary).toMatch(/does not exist; this file has 2 pages/);
  });
});

it('saves a web page written as an answer, unless it was cut off', async () => {
  const head = `<!DOCTYPE html>\n<html><head><title>Pottery in Porto</title><style>body{color:#333}</style></head>\n<body><h1>Pottery</h1>\n<ul><li>Saturday 2027-01-09 at 10:00</li>\n`;
  await ask('Make a web page for my pottery workshops');
  expect(
    await chat.engine.documents.completeTurn(
      's1',
      `${head}<li>Saturday`,
      false,
    ),
  ).toBe('pageCut');
  await ask('Make a web page for my pottery workshops');
  const made = await chat.engine.documents.completeTurn(
    's1',
    `${head}<li>Saturday 2027-01-16 at 10:00</li></ul>\n<p>${'Learn to throw a bowl. '.repeat(6)}</p></body></html>`,
    false,
  );
  expect(made).toMatchObject({file: {name: 'Pottery in Porto.html'}});
});

it('turns an answer into the file when the model forgot the tool', async () => {
  const letter = `Here is your letter:\n\n# Application\n\n${'I would like to work at your bakery. '.repeat(8)}`;
  await ask('Write an application for a bakery as a PDF');
  const made = await chat.engine.documents.completeTurn('s1', letter, false);
  expect(made).toMatchObject({file: {name: 'Application.pdf'}});
  expect(documentPart('</think># Letter\n\nDear Ana')).toBe(
    '# Letter\n\nDear Ana',
  );
  // Not twice, not after a real file, not for a question back.
  expect(
    await chat.engine.documents.completeTurn('s1', letter, false),
  ).toBeNull();
  await ask('Write an application as a PDF');
  expect(
    await chat.engine.documents.completeTurn('s1', 'Which job?', false),
  ).toBeNull();
  await ask('Write an application as a PDF');
  expect(
    await chat.engine.documents.completeTurn('s1', letter, true),
  ).toBeNull();
  // "This phone has too little memory, so I haven't tried" is no file.
  await ask('Write an application as a PDF');
  chat.engine.documents.answeredItself('s1');
  expect(
    await chat.engine.documents.completeTurn('s1', letter, false),
  ).toBeNull();
});

it('reads names, formats, pages and answers', () => {
  expect(fileNameOf('/tmp/My: file.PDF')).toEqual({
    name: 'My file.pdf',
    title: 'My file',
    format: 'pdf',
  });
  expect(fileNameOf('Budget 2.0', 'xlsx').name).toBe('Budget 2.0.xlsx');
  expect(fileNameOf('launch_notes_pptx.pptx').name).toBe('launch notes.pptx');
  expect(fileNameOf('pdf.pdf').name).toBe('pdf.pdf');
  expect(fileNameOf('receipt_excel.xlsx').name).toBe('receipt.xlsx');
  expect(() => fileNameOf('song.mp3')).toThrow(/needs one of these endings/);
  expect(formatNamed('as a word document')).toBe('docx');
  expect(formatNamed('a deck about bees')).toBe('pptx');
  expect(pageList('1-3, last', 9)).toEqual([1, 2, 3, 9]);
  expect(pageList('pages 2 and 4', 9)).toEqual([2, 4]);
  expect(nameFor('# **Plan** for `May`\n\ntext')).toBe('Plan for May');
  expect(documentPart('Just one paragraph.')).toBe('Just one paragraph.');
  expect(plainMarkdown(['a\nb'])).toBe('a  \nb');
});

it('keeps bold and italic words in a conversion', async () => {
  const text =
    '# CV\n\n**Intern** at *Acme*, Porto\n\n- **Excel:** every day\n- Word';
  const {file} = await chat.service.create('s1', {
    name: 'CV.docx',
    content: text,
  });
  expect(await chat.service.markdownOf(file)).toBe(text);
});

it('never passes a plain copy off as a shorter text', async () => {
  await chat.service.create('s1', {
    name: 'CV.docx',
    content: '# CV\n\nTen years of bookkeeping in Porto.',
  });
  // The way to copy the text is not offered when the words have to change.
  const create = (request: Awaited<ReturnType<typeof ask>>) =>
    Object.keys(
      request.tools.find(tool => tool.function.name === 'create_file')!.function
        .parameters.properties as object,
    );
  expect(create(await ask('Make it shorter and put it in a PDF'))).toEqual([
    'name',
    'content',
  ]);
  expect(create(await ask('Turn it into a PDF'))).toContain('from');

  const copy = async (userText: string) => {
    beginTurn({
      turnId: 't',
      chatId: 's1',
      offered: [],
      guards: {repair: new RepairState(), guard: new LoopGuard(LOOP_POLICY.B)},
      context: {now: new Date(), userText},
    });
    const result = await run('create_file', {name: 'CV.pdf', from: 'CV.docx'});
    endTurn();
    return result.summary;
  };
  expect(await copy('Make it shorter, as a PDF')).toContain('word for word');
  expect(await copy('Turn it into a PDF')).toContain('same text as CV.docx');
});

it('offers no web search for a plain order, unless it needs one', async () => {
  const others = ['web_search', 'save_memory', 'search_tools'].map(name => ({
    type: 'function',
    function: {name, description: '', parameters: {}},
  })) as never[];
  registerRequestProvider({
    id: 'others',
    order: 30,
    contribute: () => ({tools: others}),
    // Like the tool selection: it makes its own list at the end.
    transform: draft => ({
      ...draft,
      tools: [
        ...others,
        ...draft.tools.filter(tool => /_file/.test(tool.function.name)),
      ],
    }),
  });
  expect(offered(await ask('Write a letter as a PDF')).sort()).toEqual([
    'create_file',
    'search_tools',
  ]);
  for (const text of [
    'Make a PDF about the latest iPhone',
    'Research solar panels and make a PDF report',
  ]) {
    expect(offered(await ask(text))).toContain('web_search');
  }
  expect(offered(await ask('hi'))).toContain('web_search');
});

it('a PDF of the Word file is a new file, not a change to it', async () => {
  await chat.service.create('s1', {name: 'CV.docx', content: '# CV\n\nPorto.'});
  expect(
    offered(await ask('Make it shorter and put it in a PDF')),
  ).not.toContain('edit_file');
  expect(offered(await ask('Make the Word file shorter'))).toContain(
    'edit_file',
  );
});

it('saves no stub when a chat has no room left', async () => {
  const result = await run('create_file', {content: '# CV\n\nAna', cut: true});
  expect(result.type).toBe('text');
  expect(result.summary).toContain('No file was made');
  const made = await run('create_file', {
    content: `Trip to Rome\n\n${'We walk to the next place. '.repeat(20)}`,
    cut: true,
  });
  expect(made.summary).toContain('Made Trip to Rome.docx. The text got too');
});

it('never lets a small part take the place of the whole document', async () => {
  const cv = fs.readFileSync(
    path.resolve(
      __dirname,
      '../../../../../tools/antichat/documents/test/fixtures/cv.docx',
    ),
  );
  await chat.attach('cv.docx', new Uint8Array(cv));
  const asked = 'Make my summary shorter and more confident';
  await ask(asked);
  const edit = chat.engine.tools.find(tool => tool.name === 'edit_file')!;
  const call = (edits: object[]) =>
    edit.execute({file: 'cv.docx', edits}, {userText: asked} as never) as any;
  const lost = await call([
    {
      action: 'rewrite',
      text: 'Confident accountant with strong skills.\n\nReady to start.',
    },
  ]);
  expect(lost.type).toBe('error');
  expect(lost.summary).toContain('set_paragraph');
  const good = await call([
    {action: 'set_paragraph', paragraph: 5, text: 'Confident accountant.'},
  ]);
  expect(good.type).toBe('text');
  expect(good.summary.match(/^- /gm)).toHaveLength(1);
});

describe('translating a Word file with the smallest model', () => {
  const word = async () => {
    const {file} = await chat.service.create('s1', {
      name: 'menu.docx',
      content: '# Lunch\n\nSoup of the day with fresh bread.\n\n- Salad',
    });
    return file;
  };
  it('is written in the chat and put into the file', async () => {
    await word();
    const request = await ask('Translate it into Spanish', [], {
      family: 'lfm3',
    });
    expect(offered(request)).toEqual([]);
    const prompt = JSON.stringify(request.messages);
    expect(prompt).toContain('# Lunch');
    expect(prompt).not.toContain('[Heading 1]');
    const answer = `# Almuerzo\n\n${'Sopa del día con pan fresco. '.repeat(10)}\n\n- Ensalada`;
    const made = await chat.engine.documents.completeTurn('s1', answer, false);
    expect(made).toMatchObject({file: {name: 'menu.docx', version: 2}});
  });
  it('a text that comes back as it was is not saved', async () => {
    const text = [
      'The clean-up is on Saturday 14 March.',
      'Meet at the boathouse on Quay Street.',
      'Children must stay with an adult at all times.',
      'Do not pick up glass with bare hands, please.',
      'Lunch is provided by Marta Nowak from noon on.',
    ].join('\n\n');
    await chat.service.create('s1', {
      name: 'memo.docx',
      content: `# Memo\n\n${text}`,
    });
    await ask('Translate it into German', [], {family: 'lfm3'});
    expect(
      await chat.engine.documents.completeTurn(
        's1',
        `# Memo\n\n${text}`,
        false,
      ),
    ).toBe('untranslated');
  });
  it('larger models change the file itself', async () => {
    await word();
    for (const runtime of [
      {family: 'gemma4'},
      {family: 'lfm3', remote: true},
    ]) {
      expect(
        offered(await ask('Translate it into Spanish', [], runtime)),
      ).toContain('edit_file');
    }
  });
});

it('a compliment is given no tool that could change the file', async () => {
  await chat.service.create('s1', {name: 'cv.docx', content: '# Ana\n\nBaker'});
  for (const said of ['That looks great!', 'thanks', 'Wow, I love it']) {
    expect(offered(await ask(said))).not.toContain('edit_file');
    expect(offered(await ask(said))).not.toContain('create_file');
  }
  for (const said of [
    'Looks great, but Ana is a cook',
    'Thanks, now make it shorter',
    'this is too boring, make it more fun',
  ]) {
    expect(offered(await ask(said))).toContain('edit_file');
  }
});

it('the smallest model rewrites a whole text in the chat', async () => {
  const line = 'We keep the books of twelve small shops in Porto. ';
  await chat.service.create('s1', {
    name: 'cv.docx',
    content: `# Ana\n\n${line.repeat(8)}`,
  });
  const small = {family: 'lfm3'};
  const done = (text: string) =>
    chat.engine.documents.completeTurn('s1', text, false);
  const long = await ask(
    'Make this shorter',
    [
      {role: 'user', content: 'hello there'},
      {role: 'assistant', content: 'Hi!'},
    ],
    small,
  );
  expect(offered(long)).toEqual([]);
  expect(JSON.stringify(long.messages)).not.toContain('hello there');
  expect(JSON.stringify(long.messages)).toContain('twelve small shops');
  expect(await done(`# Ana\n\n${line.repeat(8)}`)).toBe('notReworded');
  await ask('Make this shorter', [], small);
  expect(await done(`# Ana\n\n${line.repeat(4)}`)).toMatchObject({
    file: {name: 'cv.docx', version: 2},
  });
  for (const said of [
    'Make the first paragraph shorter',
    'Change Porto to Braga',
  ]) {
    expect(offered(await ask(said, [], small))).toContain('edit_file');
  }
});

it('"make it ... instead" after a stopped order is about that order', async () => {
  await chat.service.create('s1', {
    name: 'bees.docx',
    content: '# Bees\n\nBuzz.',
  });
  const order = 'Write a report about Lisbon as a Word document';
  const tools = async (answer: string, now = 'Make it one page instead') =>
    offered(
      await ask(now, [
        {role: 'user', content: order},
        {role: 'assistant', content: answer},
      ]),
    );
  expect(await tools('')).toEqual(['create_file']);
  expect(await tools('Here it is.')).toContain('edit_file');
  // Another topic is another document; another topic for a part is not.
  expect(await tools('Here it is.', 'Make it about wasps instead')).toEqual([
    'create_file',
  ]);
  expect(
    await tools('Here it is.', 'Make the last section about wasps instead'),
  ).toContain('edit_file');
});

it('without a name, the one file that has the words is changed', async () => {
  await chat.service.create('s1', {name: 'a.docx', content: 'Bees buzz.'});
  await chat.service.create('s1', {name: 'b.docx', content: 'Wasps sting.'});
  const change = (find: string) =>
    chat.service.edit('s1', {
      edits: [{action: 'replace_text', find, replace: 'Ants march'}],
    });
  expect(await change('Wasps sting')).toMatchObject({file: {name: 'b.docx'}});
  await expect(change('Cows')).rejects.toThrow('say which file');
});

it('names a file after its title, written as a heading or in bold', () => {
  expect(nameFor('**CV for Ana Lima**\n\n### Education\n\n- x')).toBe(
    'CV for Ana Lima',
  );
  expect(nameFor('Here it is.\n\n# Lease\n\n## Rent')).toBe('Lease');
  expect(
    nameFor(
      'I found several sources for December 22, 2026. From the New York Post there are items.\n\n- NIA raids in Tamil Nadu over links and bodies handed over in Asansol',
    ),
  ).toMatch(/^NIA raids in Tamil Nadu/);
});
