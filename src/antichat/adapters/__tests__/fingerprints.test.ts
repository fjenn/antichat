import {Q} from '@nozbe/watermelondb';

import {database} from '../../../database';
import {openNodeSqlite} from '../../engine/store/__tests__/support/nodeDriver';
import {WatermelonGateway} from '../conversation';

/** The real statement on a real SQLite, with upstream's columns. */
describe('fingerprints of upstream chats', () => {
  const driver = openNodeSqlite();
  const run = (sql: string, params: any[] = []) => driver.execute(sql, params);
  const add = (id: string, session: string, position: number, text: string) =>
    run(
      `INSERT INTO messages VALUES (?, 'created', ?, 'user', ?, 'text', ?, '{}', ?)`,
      [id, session, text, 1000 + position, position],
    );

  beforeAll(async () => {
    await run(`CREATE TABLE messages (id TEXT PRIMARY KEY, _status TEXT,
      session_id TEXT, author TEXT, text TEXT, type TEXT, created_at REAL,
      metadata TEXT, position REAL)`);
    await add('m1', 'a', 0, 'one');
    await add('m2', 'a', 1, 'three');
    await add('m3', 'b', 0, 'other');
    (Q as any).unsafeSqlQuery = (sql: string) => ({type: 'sqlQuery', sql});
    jest.spyOn(database.collections, 'get').mockReturnValue({
      query: (clause: any) => ({unsafeFetchRaw: () => run(clause.sql)}),
    } as any);
  });
  afterAll(() => {
    delete (Q as any).unsafeSqlQuery;
    jest.restoreAllMocks();
    driver.close();
  });

  it.each([
    ['a text that grew', "UPDATE messages SET text = 'one!' WHERE id = 'm1'"],
    [
      'metadata',
      `UPDATE messages SET metadata = '{"steps":[]}' WHERE id = 'm2'`,
    ],
    [
      'a deleted row',
      "UPDATE messages SET _status = 'deleted' WHERE id = 'm2'",
    ],
    ['a removed row', "DELETE FROM messages WHERE id = 'm1'"],
  ])('notices %s, in that chat only', async (_what, sql) => {
    const gateway = new WatermelonGateway();
    const before = await gateway.fingerprints();
    expect([...before.keys()].sort()).toEqual(['a', 'b']);
    expect(await gateway.fingerprints()).toEqual(before);
    await run(sql);
    const after = await gateway.fingerprints();
    expect(after.get('a')).not.toBe(before.get('a'));
    expect(after.get('b')).toBe(before.get('b'));
  });
});
