import {edition, USAGE_URL} from '../usage';

describe('usage count', () => {
  it('names the edition from the bundle id', () => {
    expect(edition('ai.antichat.app')).toBe('plain');
    expect(edition('ai.antichat.app.publik')).toBe('publik');
    expect(edition('ai.antichat.app.publik.dev')).toBe('publik');
  });
  it('goes to the owner worker', () => {
    expect(USAGE_URL).toMatch(/^https:\/\/antichat-usage\./);
  });
});
