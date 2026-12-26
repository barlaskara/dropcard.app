import { describe, expect, it } from "vitest";
import {
  CHAT_DRAFTS_STORAGE_KEY,
  LEGACY_CHAT_DRAFT_SESSION_PREFIX,
  clearAllChatDrafts,
  readAllChatDrafts,
  readChatDraft,
  removeChatDraft,
  writeChatDraft,
  type KeyValueStorageLike,
} from "../chatDrafts";

function createMemoryStorage(): KeyValueStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe("chatDrafts", () => {
  it("persists, reads, and removes drafts cleanly", () => {
    const ls = createMemoryStorage();
    const ss = createMemoryStorage();

    expect(readChatDraft("c1", ls, ss)).toBe("");
    writeChatDraft("c1", "hello world", ls, 1000);
    expect(readChatDraft("c1", ls, ss)).toBe("hello world");
    expect(readAllChatDrafts(ls)).toEqual({ c1: "hello world" });

    // Whitespace-only clears the draft
    writeChatDraft("c1", "   ", ls, 2000);
    expect(readChatDraft("c1", ls, ss)).toBe("");
    expect(ls.getItem(CHAT_DRAFTS_STORAGE_KEY)).toBeNull();
  });

  it("migrates legacy sessionStorage drafts into localStorage once", () => {
    const ls = createMemoryStorage();
    const ss = createMemoryStorage();
    ss.setItem(`${LEGACY_CHAT_DRAFT_SESSION_PREFIX}chat-99`, "saved before reload");

    expect(readChatDraft("chat-99", ls, ss)).toBe("saved before reload");
    expect(ss.getItem(`${LEGACY_CHAT_DRAFT_SESSION_PREFIX}chat-99`)).toBeNull();
    expect(readAllChatDrafts(ls)).toEqual({ "chat-99": "saved before reload" });
  });

  it("prunes oldest drafts past 100 entries (LRU)", () => {
    const ls = createMemoryStorage();
    for (let i = 0; i < 105; i++) {
      writeChatDraft(`chat-${i}`, `draft ${i}`, ls, i + 1);
    }
    const all = readAllChatDrafts(ls);
    expect(Object.keys(all).length).toBe(100);
    expect(all["chat-0"]).toBeUndefined();
    expect(all["chat-4"]).toBeUndefined();
    expect(all["chat-5"]).toBe("draft 5");
    expect(all["chat-104"]).toBe("draft 104");
  });

  it("removes single draft and clears all drafts", () => {
    const ls = createMemoryStorage();
    const ss = createMemoryStorage();
    writeChatDraft("c1", "one", ls, 1);
    writeChatDraft("c2", "two", ls, 2);
    ss.setItem(`${LEGACY_CHAT_DRAFT_SESSION_PREFIX}c1`, "old");

    removeChatDraft("c1", ls, ss);
    expect(readChatDraft("c1", ls, ss)).toBe("");
    expect(ss.getItem(`${LEGACY_CHAT_DRAFT_SESSION_PREFIX}c1`)).toBeNull();
    expect(readChatDraft("c2", ls, ss)).toBe("two");

    clearAllChatDrafts(ls, ss);
    expect(readAllChatDrafts(ls)).toEqual({});
  });
});
