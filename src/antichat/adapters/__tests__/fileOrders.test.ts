import {withFileOrders} from '../fileOrders';

let mockModel = '';
jest.mock('../../../store', () => ({
  modelStore: {
    context: {},
    get activeModel() {
      return {name: mockModel, id: mockModel};
    },
  },
}));
jest.mock('../turnExtras', () => ({hasLargerModel: () => false}));
const mockDocuments = {
  service: {
    files: async () => [{name: 'cv.docx', data: {}}],
    outline: async () => ['1 Ana Lima'],
  },
  answeredItself: jest.fn(),
};
jest.mock('../../engine/files/install', () => ({
  getFilesEngine: () => ({engine: {documents: mockDocuments}}),
}));

const tools = [{function: {name: 'create_file'}}];
const ask = (text: string, offered?: object[]) =>
  withFileOrders(
    {completion: async (_: object) => ({content: 'from the model'})},
    {
      sessionId: 's',
      text,
      messages: [
        {role: 'assistant', content: 'This CV is for a Junior Accountant.'},
      ],
    },
  ).completion({messages: [], tools: offered});

it('the model that stands in still converts a file after an answer', async () => {
  mockModel = 'Llama 3.2 1B';
  const reply = await ask('Can I have this as a PDF?', tools);
  expect(
    JSON.parse((reply as any).tool_calls[0].function.arguments),
  ).toMatchObject({name: 'cv.pdf', from: 'cv.docx'});
});

it('and says what it does not try, with tools or without', async () => {
  mockModel = 'Llama 3.2 1B';
  for (const offered of [tools, undefined]) {
    expect((await ask('Make this shorter', offered)).content).toContain(
      'too little free memory',
    );
  }
  expect(mockDocuments.answeredItself).toHaveBeenCalledTimes(2);
  mockModel = 'gemma-4-E2B-it';
  expect((await ask('Make this shorter')).content).toBe('from the model');
});
