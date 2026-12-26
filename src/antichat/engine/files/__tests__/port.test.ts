import type {AttachmentRef} from '../../../contracts/common';
import {Db} from '../../store/driver';
import {migrate} from '../../store/schema';
import {openNodeSqlite} from '../../store/__tests__/support/nodeDriver';
import {createFilesEngine, type FilesEngine} from '../engine';
import type {FileIo} from '../native';
import {createFilesPort, type AntichatFilesPort} from '../port';
import {registerFilesMigrations} from '../schema';

const io = {
  size: async () => 20,
  readBytes: async () => new TextEncoder().encode('The gate code is 4417.'),
} as unknown as FileIo;

const note = (name: string): AttachmentRef => ({
  id: '',
  kind: 'document',
  name,
  uri: `/antichat-files/${name}`,
  mimeType: 'text/plain',
});

describe('files of a message that could not be sent', () => {
  let db: Db;
  let close: () => void;
  let engine: FilesEngine;
  let port: AntichatFilesPort;

  beforeEach(async () => {
    registerFilesMigrations();
    const driver = openNodeSqlite();
    db = new Db(driver);
    close = () => driver.close();
    await migrate(db);
    engine = createFilesEngine({db, io});
    port = createFilesPort(engine);
  });
  afterEach(() => close());

  const names = (chat: string | null) =>
    port.drafts(chat).map(draft => draft.attachment.name);
  /** What the composer does on send: the files leave the tray at once. */
  const send = (chat: string | null): AttachmentRef[] => {
    const attachments = port.drafts(chat).map(draft => draft.attachment);
    port.markSent(chat);
    expect(port.drafts(chat)).toEqual([]);
    return attachments;
  };

  it.each([['s1'], [null]])('return to the composer of %s', async chat => {
    await port.add(chat, note('a.txt'));
    await port.add(chat, note('b.txt'));
    const before = port.drafts(chat);
    const listener = jest.fn();
    port.subscribe(listener);

    const attachments = send(chat);
    listener.mockClear();
    // Not awaited in between: the message may fail before the files are
    // marked as sent.
    await port.restore(chat, attachments);

    expect(port.drafts(chat)).toEqual(before);
    expect(listener).toHaveBeenCalled();
    // Drafts again for the store too: another chat does not take them, and
    // they are cleared away when the app is closed without sending.
    expect(await engine.store.adoptDrafts('other')).toBe(0);
    expect(await engine.store.abandoned()).toEqual(
      attachments.map(attachment => attachment.id),
    );
  });

  it('go out with the next try', async () => {
    await port.add(null, note('a.txt'));
    await port.restore(null, send(null));
    const [file] = send(null);
    // Waits for the marking, which runs behind the send.
    await port.restore(null, []);
    expect(await engine.store.adoptDrafts('s1')).toBe(1);
    expect(await engine.store.get(file.id)).toMatchObject({sessionId: 's1'});
    expect(port.drafts(null)).toEqual([]);
  });

  it('stand before what was added meanwhile, and never twice', async () => {
    await port.add('s1', note('a.txt'));
    const attachments = send('s1');
    await port.add('s1', note('later.txt'));
    await port.restore('s1', attachments);
    await port.restore('s1', attachments);
    expect(names('s1')).toEqual(['a.txt', 'later.txt']);
  });

  it('stay away when the file itself is gone', async () => {
    await port.add('s1', note('a.txt'));
    await port.add('s1', note('b.txt'));
    const attachments = send('s1');
    await engine.remove(attachments[0].id);
    await port.restore('s1', attachments);
    expect(names('s1')).toEqual(['b.txt']);
  });

  it('come back also when the database cannot be written', async () => {
    await port.add('s1', note('a.txt'));
    const attachments = send('s1');
    jest
      .spyOn(engine.store, 'markFilesUnsent')
      .mockRejectedValue(new Error('disk full'));
    await port.restore('s1', attachments);
    expect(names('s1')).toEqual(['a.txt']);
  });
});
