import { describe, expect, it } from "vitest";
import {
  createAsyncChatCacheStore,
  createChatCacheStore,
  mergeMessages,
} from "../storage/chatCache";
import type {
  AsyncChatCachePort,
  StoredChatRecord,
  SyncStoragePort,
} from "../ports/platform";

function createMemoryStorage(): SyncStoragePort {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

describe("@dropnote/app-core createChatCacheStore", () => {
  it("deduplicates synthetic opener messages against real DB openers", () => {
    const merged = mergeMessages(
      [
        {
          id: "opener-c1",
          sender_slot: "a",
          body: "Hello there",
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ],
      [
        {
          id: "db-1",
          sender_slot: "a",
          body: "Hello there",
          created_at: "2026-01-01T00:00:01.000Z",
        },
      ],
    );

    expect(merged).toHaveLength(1);
    expect(merged[0]!.id).toBe("db-1");
  });

  it("evicts expired chats on read and clears snapshot storage", () => {
    let nowMs = 1_700_000_000_000;
    const storage = createMemoryStorage();
    const store = createChatCacheStore(storage, { now: () => nowMs });

    store.mergeAndCacheMessages(
      "chat-1",
      [
        {
          id: "m1",
          sender_slot: "a",
          body: "Hi",
          created_at: new Date(nowMs).toISOString(),
        },
      ],
      new Date(nowMs + 10_000).toISOString(),
    );

    expect(store.readCachedChat("chat-1").messages).toHaveLength(1);

    nowMs += 20_000;
    const afterExpiry = store.readCachedChat("chat-1");
    expect(afterExpiry.expired).toBe(true);
    expect(afterExpiry.messages).toEqual([]);

    store.writeCachedChatsSnapshot([
      { id: "c-live", expires_at: new Date(nowMs + 5000).toISOString() },
      { id: "c-old", expires_at: new Date(nowMs - 5000).toISOString() },
    ]);
    expect(
      store
        .readCachedChatsSnapshot<{ id: string; expires_at?: string | null }>()
        .map((c) => c.id),
    ).toEqual(["c-live"]);

    store.clearCachedChatsSnapshot();
    expect(store.readCachedChatsSnapshot()).toEqual([]);
  });

  it("sorts equal-timestamp messages deterministically and progressively evicts on quota errors", () => {
    const sorted = mergeMessages(
      [
        {
          id: "msg-b",
          sender_slot: "a",
          body: "Second",
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ],
      [
        {
          id: "msg-a",
          sender_slot: "b",
          body: "First",
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ],
    );
    expect(sorted.map((m) => m.id)).toEqual(["msg-a", "msg-b"]);

    const backing = new Map<string, string>();
    const quotaStorage: SyncStoragePort = {
      getItem: (k) => backing.get(k) ?? null,
      setItem: (k, v) => {
        if (v.length > 2200) {
          throw new Error("QuotaExceededError");
        }
        backing.set(k, v);
      },
      removeItem: (k) => {
        backing.delete(k);
      },
    };

    let nowMs = 1_700_000_000_000;
    const store = createChatCacheStore(quotaStorage, { now: () => nowMs });
    for (let i = 0; i < 6; i++) {
      nowMs += 1000;
      store.mergeAndCacheMessages(
        `chat-${i}`,
        [
          {
            id: `m-${i}`,
            sender_slot: "a",
            body: "x".repeat(400),
            created_at: new Date(nowMs).toISOString(),
          },
        ],
        null,
      );
    }

    // Most recent chat survived quota eviction without crashing
    expect(store.readCachedMessages("chat-5")).toHaveLength(1);
    store.clearAll();
    expect(store.readCachedMessages("chat-5")).toEqual([]);
  });
});

function createMemoryAsyncPort(options: { available?: boolean; failMigration?: boolean } = {}) {
  const chats = new Map<string, StoredChatRecord<unknown, unknown>>();
  const summaries = new Map<string, { id: string }>();
  const meta = new Map<string, unknown>();

  const port: AsyncChatCachePort = {
    async isAvailable() {
      return options.available ?? true;
    },
    async getChat<TMeta, TMessage>(chatId: string) {
      return (chats.get(chatId) as StoredChatRecord<TMeta, TMessage> | undefined) ?? null;
    },
    async putChat<TMeta, TMessage>(record: StoredChatRecord<TMeta, TMessage>) {
      chats.set(record.chatId, record as StoredChatRecord<unknown, unknown>);
    },
    async deleteChat(chatId: string) {
      chats.delete(chatId);
      summaries.delete(chatId);
    },
    async getAllChatSummaries<T>() {
      return Array.from(summaries.values()) as T[];
    },
    async putAllChatSummaries<T extends { id: string }>(rows: T[]) {
      summaries.clear();
      for (const r of rows) summaries.set(r.id, r);
    },
    async pruneToChatIds(activeIds: Set<string>) {
      for (const id of Array.from(chats.keys())) {
        if (!activeIds.has(id)) chats.delete(id);
      }
      for (const id of Array.from(summaries.keys())) {
        if (!activeIds.has(id)) summaries.delete(id);
      }
    },
    async getMeta<T = unknown>(key: string) {
      return (meta.get(key) as T | undefined) ?? null;
    },
    async setMeta<T = unknown>(key: string, value: T) {
      meta.set(key, value);
    },
    async runAtomicMigration(input) {
      if (options.failMigration) throw new Error("IDB commit aborted");
      for (const c of input.chats) chats.set(c.chatId, c as StoredChatRecord<unknown, unknown>);
      for (const s of input.summaries) summaries.set(s.id, s);
      meta.set(input.migrationKey, { migratedAt: input.migratedAt });
    },
    async clearAll() {
      chats.clear();
      summaries.clear();
      meta.clear();
    },
  };

  return { port, chats, summaries, meta };
}

describe("@dropnote/app-core createAsyncChatCacheStore", () => {
  it("migrates legacy localStorage atomically into IDB and removes legacy keys only after commit", async () => {
    const nowMs = 1_700_000_000_000;
    const legacy = createMemoryStorage();
    legacy.setItem(
      "matchbox.chat_messages.v1",
      JSON.stringify({
        "chat-migrated": {
          expiresAt: null,
          updatedAt: nowMs - 1000,
          messages: [
            {
              id: "m1",
              sender_slot: "a",
              body: "Legacy hello",
              created_at: new Date(nowMs - 1000).toISOString(),
            },
          ],
        },
        "chat-expired": {
          expiresAt: new Date(nowMs - 5000).toISOString(),
          updatedAt: nowMs - 5000,
          messages: [],
        },
      }),
    );
    legacy.setItem(
      "dropnote.chats_snapshot.v1",
      JSON.stringify([{ id: "chat-migrated", expires_at: null }]),
    );

    const { port, chats, summaries, meta } = createMemoryAsyncPort();
    const store = createAsyncChatCacheStore(port, {
      legacyStorage: legacy,
      now: () => nowMs,
    });

    await store.init();

    // Legacy keys cleaned up ONLY after commit succeeded
    expect(legacy.getItem("matchbox.chat_messages.v1")).toBeNull();
    expect(legacy.getItem("dropnote.chats_snapshot.v1")).toBeNull();
    expect(meta.has("legacy_migration_v1")).toBe(true);
    expect(chats.has("chat-migrated")).toBe(true);
    expect(chats.has("chat-expired")).toBe(false);
    expect(summaries.has("chat-migrated")).toBe(true);

    const read = await store.readCachedChatAsync("chat-migrated");
    expect(read.messages).toHaveLength(1);
    expect(read.messages[0]!.body).toBe("Legacy hello");

    // Pruning removes orphan chats from both hot memory and IDB
    store.writeCachedChatsSnapshot([
      { id: "chat-migrated", expires_at: null },
      { id: "chat-orphan", expires_at: null },
    ]);
    store.pruneRemovedChats(["chat-kept"]);
    expect(store.readCachedChat("chat-migrated").messages).toEqual([]);
    await Promise.resolve();
    expect(chats.has("chat-migrated")).toBe(false);
  });

  it("keeps legacy localStorage keys intact and falls back cleanly when migration fails", async () => {
    const legacy = createMemoryStorage();
    legacy.setItem(
      "matchbox.chat_messages.v1",
      JSON.stringify({
        "chat-safe": {
          expiresAt: null,
          updatedAt: 1_700_000_000_000,
          messages: [
            {
              id: "m1",
              sender_slot: "a",
              body: "Still safe",
              created_at: "2026-01-01T00:00:00.000Z",
            },
          ],
        },
      }),
    );

    const { port } = createMemoryAsyncPort({ failMigration: true });
    const store = createAsyncChatCacheStore(port, { legacyStorage: legacy });
    await store.init();

    expect(store.isUsingLegacyFallback()).toBe(true);
    expect(legacy.getItem("matchbox.chat_messages.v1")).not.toBeNull();
    expect(store.readCachedChat("chat-safe").messages[0]?.body).toBe("Still safe");
  });

  it("keeps legacy localStorage intact when IndexedDB is unavailable", async () => {
    const legacy = createMemoryStorage();
    legacy.setItem(
      "dropnote.chats_snapshot.v1",
      JSON.stringify([{ id: "chat-priv", expires_at: null }]),
    );
    const { port } = createMemoryAsyncPort({ available: false });
    const store = createAsyncChatCacheStore(port, { legacyStorage: legacy });
    await store.init();

    expect(store.isUsingLegacyFallback()).toBe(true);
    expect(legacy.getItem("dropnote.chats_snapshot.v1")).not.toBeNull();
    expect(
      store
        .readCachedChatsSnapshot<{ id: string; expires_at?: string | null }>()
        .map((c) => c.id),
    ).toEqual(["chat-priv"]);
  });

  it("skips redundant port.isAvailable() probes on writes after init() succeeds", async () => {
    const { port } = createMemoryAsyncPort({ available: true });
    let probeCount = 0;
    const origIsAvailable = port.isAvailable.bind(port);
    port.isAvailable = async () => {
      probeCount += 1;
      return origIsAvailable();
    };

    const store = createAsyncChatCacheStore(port);
    await store.init();
    const probesAfterInit = probeCount;
    expect(probesAfterInit).toBeGreaterThanOrEqual(1);

    store.mergeAndCacheMessages("chat-1", [
      { id: "m1", sender_slot: "a", body: "hi", created_at: "2026-01-01T00:00:00.000Z" },
    ]);
    store.writeCachedChatsSnapshot([{ id: "chat-1", expires_at: null }]);
    await Promise.resolve();

    expect(probeCount).toBe(probesAfterInit);
  });
});
