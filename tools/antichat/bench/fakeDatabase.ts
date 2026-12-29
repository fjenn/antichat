/**
 * WatermelonDB's surface as `ChatSessionRepository` uses it while an answer
 * streams, in memory. It counts what the phone would have to write; the
 * cost of SQLite itself is not part of the measured time.
 */
export const written = {writes: 0, bytes: 0};

const rows = new Map<string, any>();
let queue: Promise<unknown> = Promise.resolve();

export const putRow = (id: string, record: Record<string, unknown>) => {
  rows.set(id, {
    ...record,
    async update(change: (row: any) => void) {
      change(this);
      written.writes += 1;
      written.bytes += (this.metadata?.length ?? 0) + (this.text?.length ?? 0);
    },
  });
};
export const getRow = (id: string) => rows.get(id);

export const database = {
  collections: {
    get: () => ({
      async find(id: string) {
        const row = rows.get(id);
        if (!row) {
          throw new Error(`no row ${id}`);
        }
        return row;
      },
      query: () => ({fetch: async () => []}),
    }),
  },
  // Writers wait for each other, as in WatermelonDB.
  write(work: () => Promise<unknown>) {
    const next = queue.then(work, work);
    queue = next;
    return next;
  },
};
export const ChatSession = {};
export const Message = {};
export const CompletionSetting = {};
export const GlobalSetting = {};
