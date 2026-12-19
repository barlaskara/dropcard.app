import {
  createAsyncChatCacheStore,
  mergeMessages,
  type CachedChatMessage,
  type CachedChatMeta,
  type SyncStoragePort,
} from "@dropnote/app-core";
import {
  closeChatCacheDatabase,
  deleteChatCacheDatabase,
  indexedDbChatCachePort,
} from "~/adapters/web/indexedDbChatCache";

export {
  closeChatCacheDatabase,
  deleteChatCacheDatabase,
  mergeMessages,
  type CachedChatMessage,
  type CachedChatMeta,
};

const browserStorage: SyncStoragePort = {
  getItem(key: string): string | null {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // ignore storage errors
    }
  },
  removeItem(key: string): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore storage errors
    }
  },
};

function notifySiblingTabs(chatId?: string): void {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const bc = new BroadcastChannel("dropnote-notifications");
    bc.postMessage({ kind: "chat-cache-updated", chatId });
    bc.close();
  } catch {
    // ignore BroadcastChannel errors
  }
}

const store = createAsyncChatCacheStore(indexedDbChatCachePort, {
  legacyStorage: browserStorage,
});

export const initChatCache = store.init;
export const readCachedMessages = store.readCachedMessages;
export const readCachedChat = store.readCachedChat;
export const readCachedChatAsync = store.readCachedChatAsync;
export const mergeAndCacheMessages = (
  chatId: string,
  incoming: CachedChatMessage[],
  expiresAt?: string | null,
  meta?: CachedChatMeta,
  mergeOptions?: { hasMore?: boolean },
): CachedChatMessage[] => {
  const result = store.mergeAndCacheMessages(chatId, incoming, expiresAt, meta, mergeOptions);
  notifySiblingTabs(chatId);
  return result;
};
export const removeCachedChat = (chatId: string): void => {
  store.removeCachedChat(chatId);
  notifySiblingTabs(chatId);
};
export const readCachedChatsSnapshot = store.readCachedChatsSnapshot;
export const readCachedChatsSnapshotAsync = store.readCachedChatsSnapshotAsync;
export const writeCachedChatsSnapshot = store.writeCachedChatsSnapshot;
export const pruneRemovedChats = store.pruneRemovedChats;
export const invalidateHotChat = store.invalidateHotChat;
export const invalidateHotSummaries = store.invalidateHotSummaries;
export const clearCachedChatsSnapshot = store.clearCachedChatsSnapshot;
export const clearAllChatCaches = store.clearAll;
