import { describe, expect, it } from "vitest";
import { createChatCacheStore, mergeMessages } from "../storage/chatCache";
import type { SyncStoragePort } from "../ports/platform";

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
