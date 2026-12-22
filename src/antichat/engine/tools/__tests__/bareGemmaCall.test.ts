import {parseToolCallsFromText} from '../textFallback';

describe('bare Gemma call (special tokens stripped)', () => {
  it('parses call:x{k:v} for an offered tool and hides it', () => {
    const r = parseToolCallsFromText(
      'call:get_weather{location:Buenos Aires}',
      ['get_weather'],
    );
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0].name).toBe('get_weather');
    expect(JSON.parse(r.calls[0].argumentsText)).toEqual({
      location: 'Buenos Aires',
    });
    expect(r.text).toBe('');
  });

  it('leaves the text alone for a tool that is not offered', () => {
    const r = parseToolCallsFromText('call:get_weather{location:Paris}', [
      'web_search',
    ]);
    expect(r.calls).toHaveLength(0);
    expect(r.text).toContain('call:get_weather');
  });

  it('ignores prose mentioning call:', () => {
    const r = parseToolCallsFromText('You can call:me maybe later today.', [
      'me',
    ]);
    expect(r.calls).toHaveLength(0);
  });
});

describe('the insides of a file tool as the whole answer', () => {
  const known = ['sql_query', 'edit_file'];
  const read = (text: string, names = known) => {
    const {calls, text: left} = parseToolCallsFromText(text, names);
    return calls.length
      ? [calls[0].name, JSON.parse(calls[0].argumentsText), left]
      : left;
  };

  it('is carried out instead of shown', () => {
    expect(read('sql_query: SELECT MAX(D) FROM Sheet1')).toEqual([
      'sql_query',
      {sql: 'SELECT MAX(D) FROM Sheet1'},
      '',
    ]);
    const edit = {action: 'rewrite', text: 'Short {now}. "Yes"'};
    for (const tail of ['', '"}']) {
      expect(read(JSON.stringify(edit) + tail)).toEqual([
        'edit_file',
        {edits: [edit]},
        '',
      ]);
    }
  });

  it('but not in an answer about it, or without the tool', () => {
    for (const text of [
      'You can use sql_query: SELECT MAX(D) FROM Sheet1',
      'Example: {"action":"rewrite"}',
    ]) {
      expect(read(text)).toBe(text);
    }
    const query = 'sql_query: SELECT 1';
    expect(read(query, ['web_search'])).toBe(query);
  });
});
