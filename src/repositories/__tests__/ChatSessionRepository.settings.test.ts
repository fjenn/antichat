import {chatSessionRepository} from '../ChatSessionRepository';

const mockFetch = jest.fn();
const mockQuery = jest.fn((..._clauses: unknown[]) => ({fetch: mockFetch}));
const mockGet = jest.fn((_table: string) => ({query: mockQuery}));

jest.mock('../../database', () => ({
  database: {collections: {get: (table: string) => mockGet(table)}},
}));

jest.unmock('../ChatSessionRepository');

const row = (id: string, sessionId: string) => ({id, sessionId});

describe('getCompletionSettingsBySession', () => {
  beforeEach(() => jest.clearAllMocks());

  it('reads the settings of all chats with one query', async () => {
    mockFetch.mockResolvedValue([row('a', 's1'), row('b', 's2')]);

    const settings =
      await chatSessionRepository.getCompletionSettingsBySession();

    expect(settings.get('s1')).toMatchObject({id: 'a'});
    expect(settings.get('s2')).toMatchObject({id: 'b'});
    expect(settings.get('s3')).toBeUndefined();
    expect(mockGet.mock.calls).toEqual([['completion_settings']]);
    expect(mockQuery.mock.calls).toEqual([[]]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('takes the first row of a chat that has two, like the single read', async () => {
    mockFetch.mockResolvedValue([row('first', 's1'), row('second', 's1')]);

    const settings =
      await chatSessionRepository.getCompletionSettingsBySession();

    expect(settings.size).toBe(1);
    expect(settings.get('s1')).toMatchObject({id: 'first'});
  });
});
