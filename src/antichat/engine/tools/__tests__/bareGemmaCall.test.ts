import {parseToolCallsFromText} from '../textFallback';

describe('bare Gemma call (special tokens stripped)', () => {
  it('parses call:x{k:v} for an offered tool and hides it', () => {
    const r = parseToolCallsFromText('call:get_weather{location:Buenos Aires}', [
      'get_weather',
    ]);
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
