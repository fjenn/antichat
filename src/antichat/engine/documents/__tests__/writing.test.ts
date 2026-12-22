import {
  finishWriting,
  partialField,
  setWriting,
  watchWriting,
  writingNow,
} from '../writing';

const open = (content: string, name = 'Trip.pdf') =>
  JSON.stringify({name, content}).slice(0, -2);

describe('a file while it is being written', () => {
  beforeEach(() => setWriting(null));

  it('reads a field that is not finished', () => {
    expect(partialField('{"name":"Trip.pdf","content":"# Tr', 'name')).toBe(
      'Trip.pdf',
    );
    expect(partialField('{"content":"a \\"b\\" \\u00', 'content')).toBe(
      'a "b" ',
    );
    expect(partialField('{"content":"line\\nnext\\', 'content')).toBe(
      'line\nnext',
    );
    expect(partialField('{"na', 'content')).toBeUndefined();
  });

  it('says what is being written and how far it is', () => {
    const room = {used: 10, max: 1000};
    expect(watchWriting(open('one two three'), room)).toBeNull();
    expect(writingNow()).toEqual({name: 'Trip.pdf', words: 3});
    watchWriting(open('word '.repeat(27)), room);
    expect(writingNow()?.words).toBe(20);
  });

  it('keeps what there is when the context is nearly full', () => {
    const args = watchWriting(open('# Trip\n\nFirst part.\n\nSecond pa'), {
      used: 1000,
      max: 1000,
    });
    expect(JSON.parse(args!)).toEqual({
      name: 'Trip.pdf',
      content: '# Trip\n\nFirst part.',
      cut: true,
    });
  });

  it('ends a text that repeats itself, without the repeats', () => {
    const loop = 'Remember to bring water and a map for the long walk. ';
    const args = watchWriting(
      open(`# Trip\n\nStart early.\n\n${loop.repeat(40)}`),
      {
        used: 0,
        max: 10_000,
      },
    );
    const {content, cut} = JSON.parse(args!);
    expect(cut).toBeUndefined();
    expect(content).toContain('Start early.');
    expect(content.split('Remember').length).toBeLessThan(6);
  });

  it('leaves a varied day by day list alone', () => {
    const days = Array.from(
      {length: 7},
      (_, i) =>
        `### Day ${i + 1}\n- Breakfast\n- Lunch\n- Camera\n- Water bottles\n- Snacks\n`,
    ).join('\n');
    expect(watchWriting(open(days), {used: 0, max: 10_000})).toBeNull();
  });

  it('only looks at create_file and never limits a remote model', () => {
    const params = {messages: [{role: 'user', content: 'hi'}]};
    const call = {name: 'web_search', arguments: open('x')};
    expect(
      finishWriting(call, {params, chunks: 9e9, contextTokens: 4096}),
    ).toBeNull();
    const file = {name: 'create_file', arguments: open('Some text\nmore')};
    expect(finishWriting(file, {params, chunks: 9e9})).toBeNull();
    expect(
      finishWriting(file, {params, chunks: 4000, contextTokens: 4096})?.name,
    ).toBe('create_file');
  });
});
