import type {FileRow} from '../../files/FilesStore';
import {
  beyondStandIn,
  directCall,
  withDirectCall,
  type DirectCall,
} from '../direct';

const CV = [
  '1 [Heading 1] Ana Lima',
  '2 Accountant in Porto since 2019.',
  '3 [bullet] Runs the books of 12 shops',
];
const DECK = ['slide 1: Bees', 'slide 2: Now', '  - They fly'];
const SHEET = [
  'Sheet "S"',
  'A1=Name  B1=Town',
  'A2=Ann  B2=Ghent',
  'A3=Bob  B3=Lier',
];
const service = (names: string[], lines = CV) => ({
  files: async () => names.map(name => ({name})) as FileRow[],
  outline: async () => lines,
});
const call = (said: string, names = ['cv.docx'], lines = CV, before = '') =>
  directCall(service(names, lines), 's', said, before);

describe('orders that need no model', () => {
  it.each([
    ['Can I have this as a PDF?', 'cv.docx', 'cv.pdf'],
    ['pdf please', 'cv.docx', 'cv.pdf'],
    ['Save the CV as a PDF', 'cv.docx', 'cv.pdf'],
    ['convert this to word', 'lease.pdf', 'lease.docx'],
    ['Kan ik dit als pdf krijgen?', 'cv.docx', 'cv.pdf'],
    ['export to csv', 'costs.xlsx', 'costs.csv'],
    ['Can I have this as plain text?', 'cv.docx', 'cv.txt'],
    ['Save it as a text file', 'lease.pdf', 'lease.txt'],
    ['convert this to markdown', 'cv.docx', 'cv.md'],
    ['Put this text file in a PDF', 'notes.txt', 'notes.pdf'],
  ])('%s', async (said, from, name) =>
    expect(await call(said, [from])).toMatchObject({
      tool: 'create_file',
      args: {name, from},
    }),
  );
  it.each([
    'Make it shorter and put it in a PDF',
    'Make a PDF in Spanish',
    'Put the first page in a PDF',
    'Make a PDF about bees',
    'Can I have this as a presentation?',
    'What is a PDF?',
    'What does the text say?',
    'Add a line of text to it',
    'Make the text shorter',
  ])('left to the model: %s', async said =>
    expect(await call(said)).toBeNull(),
  );
  it('"that" is the answer before it', async () => {
    const table = 'Totals:\n\n| Region | Sum |\n| --- | --- |\n| East | 9 |';
    for (const before of ['word '.repeat(200), table]) {
      expect(
        await call('Put that in a Word document', ['sales.xlsx'], CV, before),
      ).toMatchObject({args: {from: 'last answer'}});
    }
    // Too little to make a file of, and not the file either.
    expect(
      await call('Put that in a PDF', ['cv.docx'], CV, 'She is 34.'),
    ).toBeNull();
    expect(
      await call('Save the CV as a PDF', ['cv.docx'], CV, 'She is 34.'),
    ).toMatchObject({args: {from: 'cv.docx'}});
  });
  it('"this" depends on what came before', async () => {
    const long = 'She keeps the books of twelve shops. '.repeat(15);
    const from = async (asked: string, before: string, made = false) =>
      (
        await directCall(
          {
            files: async () => [{name: 'cv.docx', made} as unknown as FileRow],
            outline: async () => CV,
          },
          's',
          'Can I have this as a PDF?',
          before,
          asked,
        )
      )?.args.from;
    expect(await from('Which job is this CV for?', long)).toBe('cv.docx');
    expect(await from('Which job is this CV for?', 'A baker.')).toBe('cv.docx');
    expect(await from('Make this shorter', long, true)).toBe('cv.docx');
    for (const asked of [
      'Milder please, and sign it as Ana Lima',
      'A bit more polite please',
      'Make it warmer',
    ]) {
      expect(await from(asked, long, true)).toBe('cv.docx');
    }
    expect(await from('Summarise this', long)).toBe('last answer');
    expect(
      await from('What are her strengths?', `${long}\n- a\n- b\n- c`),
    ).toBe('last answer');
  });
  it('not with two files to choose from', async () =>
    expect(await call('Save this as a PDF', ['a.docx', 'b.docx'])).toBeNull());

  it.each([
    'change Ana Lima to Eva Costa',
    'In the Word file, change Ana Lima to Eva Costa',
    'Please replace Ana Lima with Eva Costa.',
  ])('%s', async said =>
    expect(await call(said)).toMatchObject({
      tool: 'edit_file',
      args: {edits: [{find: 'Ana Lima', replace: 'Eva Costa', all: true}]},
      say: {key: 'swapped'},
    }),
  );
  it.each([
    'In section 2, change Porto to Braga',
    'change accountant to baker',
    'change 12 to 14 and remove the title',
    'Porto should be Braga',
  ])('left to the model: %s', async said =>
    expect(await call(said)).toBeNull(),
  );
  it('a name that also stands alone is left to the model', async () =>
    expect(
      await call(
        'change Ana Lima to Eva Costa',
        ['cv.docx'],
        [...CV, '4 Ana likes to sail.'],
      ),
    ).toBeNull());
  it('a part of another word is left to the model', async () =>
    expect(
      await call('change Ann to Eva', ['cv.docx'], ['1 Ann and Anna']),
    ).toBeNull());
  it('says at once that a name is not there', async () => {
    expect(await call('Change Tom Berg to Eva Costa')).toMatchObject({
      tool: null,
      say: {key: 'missing', values: {find: 'Tom Berg'}},
    });
    // "Ana" is not in "Analytical".
    expect(
      await call(
        'change Ana Lima to Eva Costa',
        ['cv.docx'],
        ['1 Analytical and calm'],
      ),
    ).toMatchObject({say: {key: 'missing'}});
    // "Lima" is there: the model looks closer.
    expect(await call('change Anna Lima to Eva Costa')).toBeNull();
  });
  it('cells, not the names of columns', async () => {
    expect(await call('change Lier to Mol', ['a.xlsx'], SHEET)).not.toBeNull();
    expect(await call('change Town to City', ['a.xlsx'], SHEET)).toBeNull();
  });
  it('the title of a slide', async () =>
    expect(
      await call('change the title of slide 2 to Plan', ['a.pptx'], DECK),
    ).toMatchObject({
      args: {edits: [{action: 'set_title', slide: 2, text: 'Plan'}]},
    }));

  it.each([
    ['remove page 2', {action: 'delete_pages', pages: '2'}],
    ['Keep only pages 1 to 3', {action: 'keep_pages', pages: '1-3'}],
    ['rotate page 2 to the left', {action: 'rotate', pages: '2', degrees: 270}],
  ])('%s', async (said, args) =>
    expect(await call(said, ['a.pdf'])).toMatchObject({args}),
  );
  it('merges the PDFs', async () => {
    expect(
      await call('Merge these two PDFs into one', ['a.pdf', 'b.pdf']),
    ).toMatchObject({args: {action: 'merge', files: ['a.pdf', 'b.pdf']}});
    expect(
      await call('Merge these but leave out page 3', ['a.pdf', 'b.pdf']),
    ).toBeNull();
  });
  it('the app only speaks English: the model words other answers', async () =>
    expect((await call('Kan ik dit als pdf krijgen?'))?.say).toBeNull());
});

describe('the engine with a call in front', () => {
  const tools = [{function: {name: 'create_file'}}];
  const plan: DirectCall = {
    tool: 'create_file',
    args: {name: 'cv.pdf', from: 'cv.docx'},
    say: {key: 'converted', values: {name: 'cv.pdf', from: 'cv.docx'}},
  };
  const engine = () => {
    const seen: unknown[] = [];
    return {
      seen,
      stops: 0,
      async completion(params: {messages?: unknown[]; tools?: unknown}) {
        seen.push(params);
        return {content: 'from the model'} as {
          content: string;
          tool_calls?: Array<{function: {name: string; arguments: string}}>;
        };
      },
      stopCompletion() {
        this.stops += 1;
      },
    };
  };
  const user = {role: 'user', content: 'pdf please'};
  const after = (content: string) => [
    user,
    {role: 'assistant', content: ''},
    {role: 'tool', content},
  ];

  it('makes the call and says what came of it, without the model', async () => {
    const real = engine();
    const own = withDirectCall(
      real,
      async () => plan,
      key => `said ${key}`,
    );
    const first = await own.completion({messages: [user], tools});
    expect(JSON.parse(first.tool_calls![0].function.arguments)).toEqual({
      name: 'cv.pdf',
      from: 'cv.docx',
      direct: true,
    });
    const second = await own.completion({
      messages: after('Made cv.pdf.'),
      tools,
    });
    expect(second.content).toBe('said converted');
    expect(real.seen).toHaveLength(0);
    own.stopCompletion();
    expect(real.stops).toBe(1);
  });
  it('a failed call leaves no trace: the model starts over', async () => {
    const real = engine();
    const own = withDirectCall(
      real,
      async () => plan,
      key => key,
    );
    await own.completion({messages: [user], tools});
    const second = await own.completion({
      messages: after('No file was made: …'),
      tools,
    });
    expect(second.content).toBe('from the model');
    expect(real.seen).toEqual([{messages: [user], tools}]);
  });
  it('a refusal is said even when the model gets no tools', async () => {
    const real = engine();
    const own = withDirectCall(
      real,
      async tools => {
        expect(tools).toBe(false);
        return {tool: null, args: {}, say: {key: 'tooSmall', values: {}}};
      },
      key => key,
    );
    expect((await own.completion({messages: [user]})).content).toBe('tooSmall');
    expect(real.seen).toHaveLength(0);
  });
  it('without a plan or without tools nothing changes', async () => {
    const real = engine();
    const params = {messages: [user], tools};
    await withDirectCall(
      real,
      async () => null,
      key => key,
    ).completion(params);
    await withDirectCall(
      real,
      async () => plan,
      key => key,
    ).completion({
      messages: [user],
    });
    expect(real.seen).toEqual([params, {messages: [user]}]);
  });
});

describe('the model that stands in on a phone without free memory', () => {
  const tried = (said: string, names: string[]) =>
    beyondStandIn(service(names), 's', said);
  it.each([
    ['What did I spend in total?', ['expenses.csv']],
    ['Which region sold the most?', ['sales.xlsx']],
    ['Make this shorter', ['cv.docx']],
    ['Put the items in an Excel file', []],
    ['Change the first amount to 99', ['sales.xlsx']],
  ])('does not try: %s', async (said, names) =>
    expect(await tried(said, names)).toMatchObject({
      tool: null,
      say: {key: 'tooSmall'},
    }),
  );
  it.each([
    ['What is the notice period?', ['lease.pdf']],
    ['Summarise this', ['lease.pdf']],
    ['What is the capital of Peru?', ['sales.xlsx']],
    ['Write a poem about bees', []],
    ['Thanks!', ['cv.docx']],
  ])('still answers: %s', async (said, names) =>
    expect(await tried(said, names)).toBeNull(),
  );
});
