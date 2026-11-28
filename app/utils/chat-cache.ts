import {
  createChatCacheStore,
  mergeMessages,
  type CachedChatMessage,
  type CachedChatMeta,
  type SyncStoragePort,
} from "@dropnote/app-core";

export { mergeMessages, type CachedChatMessage, type CachedChatMeta };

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

const store = createChatCacheStore(browserStorage);

export const readCachedMessages = store.readCachedMessages;
export const readCachedChat = store.readCachedChat;
export const mergeAndCacheMessages = store.mergeAndCacheMessages;
export const removeCachedChat = store.removeCachedChat;
export const readCachedChatsSnapshot = store.readCachedChatsSnapshot;
export const writeCachedChatsSnapshot = store.writeCachedChatsSnapshot;
export const clearCachedChatsSnapshot = store.clearCachedChatsSnapshot;
export const clearAllChatCaches = store.clearAll;
