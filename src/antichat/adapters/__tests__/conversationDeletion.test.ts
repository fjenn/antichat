jest.mock('@nozbe/watermelondb', () => ({}));
jest.mock('../../../database', () => ({}));
jest.mock('../../../utils/chat', () => ({}));
jest.mock('../../../utils/completionSettingsVersions', () => ({}));
jest.mock('../../../repositories/ChatSessionRepository', () => ({}));
jest.mock('../../../store/ChatSessionStore', () => ({
  chatSessionStore: require('mobx').observable({sessions: []}),
}));

import {runInAction} from 'mobx';

import {chatSessionStore} from '../../../store/ChatSessionStore';
import {FakeUpstream} from '../../engine/store/__tests__/support/fakeUpstream';
import {openNodeSqlite} from '../../engine/store/__tests__/support/nodeDriver';
import {createConversationAdapter} from '../conversation';

it('reconciles upstream deletions without reading other chats', async () => {
  const up = new FakeUpstream();
  const gone = up.addSession('First');
  const hidden = up.addSession('Second');
  const kept = up.addSession('Third');
  up.say(gone, 'xylophone');
  up.say(hidden, 'piano');
  up.say(kept, 'guitar');
  const sessions = await up.listSessions();
  runInAction(() => {
    Object.assign(chatSessionStore, {sessions});
  });
  const adapter = createConversationAdapter({
    openDriver: openNodeSqlite,
    gateway: up,
  });
  try {
    const store = await adapter.store();
    const reads = jest.spyOn(up, 'getMessages');
    await up.deleteSessions([gone]);
    // The UI can also lose sight of a chat that still exists upstream.
    runInAction(() => {
      chatSessionStore.sessions = chatSessionStore.sessions.filter(
        entry => entry.id === kept,
      );
    });
    // Queue behind the write started by the MobX reaction.
    await store.db.transaction(async () => undefined);

    expect(await store.getMeta(gone)).toBeNull();
    expect(await adapter.search('xylophone')).toEqual([]);
    expect(await store.getMeta(hidden)).not.toBeNull();
    expect(await store.getMeta(kept)).not.toBeNull();
    expect(reads).not.toHaveBeenCalled();
  } finally {
    adapter.dispose();
  }
});
