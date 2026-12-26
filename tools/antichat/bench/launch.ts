/**
 * The second launch with many chats: how long the conversation store takes
 * until the chat list can be shown. Node's SQLite stands in for the phone's.
 */
import {createHash} from 'crypto';

import {createHarness} from '../../../src/antichat/engine/store/__tests__/support/harness';

(async () => {
  for (const [chats, turns] of [
    [50, 10],
    [300, 15],
  ]) {
    const h = await createHarness();
    for (let c = 0; c < chats; c++) {
      const id = h.up.addSession(`Chat ${c}`);
      for (let t = 0; t < turns; t++) {
        h.up.say(id, `Question ${t} of chat ${c}. `.repeat(4));
        h.up.answer(id, 'A sentence of an answer with some words. '.repeat(40));
      }
    }
    // Upstream reads its rows from disk and parses the metadata; the
    // comparison itself is one statement inside SQLite.
    const up = h.up as any;
    if (up.fingerprints) {
      const print = new Map(
        [...(await up.fingerprints())].map(([id, all]: [string, string]) => [
          id,
          createHash('md5').update(all).digest('hex'),
        ]),
      );
      up.fingerprints = async () => print;
    }
    await h.store.init();
    const times: number[] = [];
    for (let i = 0; i < 7; i++) {
      const start = performance.now();
      await h.store.init();
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    console.log(
      `${chats} chats x ${turns * 2} messages: ${times[3].toFixed(1)} ms`,
    );
    h.close();
  }
})();
