import type { AsyncChatCachePort, StoredChatRecord } from "@dropnote/app-core";

const DB_NAME = "dropnote-chat-cache";
const DB_VERSION = 1;
const STORE_CHATS = "chats";
const STORE_MESSAGES = "messages";
const STORE_META = "meta";

let dbPromise: Promise<IDBDatabase> | null = null;
let availabilityCache: boolean | null = null;

function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CHATS)) {
          const chatsStore = db.createObjectStore(STORE_CHATS, { keyPath: "id" });
          chatsStore.createIndex("by_updatedAt", "updatedAt", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
          const msgStore = db.createObjectStore(STORE_MESSAGES, { keyPath: "chatId" });
          msgStore.createIndex("by_updatedAt", "updatedAt", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: "key" });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        reject(req.error ?? new Error("IndexedDB open failed."));
      };
      req.onblocked = () => {
        dbPromise = null;
        reject(new Error("IndexedDB open blocked."));
      };
    } catch (err) {
      dbPromise = null;
      reject(err);
    }
  });
  return dbPromise;
}

export async function closeChatCacheDatabase(): Promise<void> {
  if (!dbPromise) return;
  try {
    const db = await dbPromise;
    db.close();
  } catch {
    // ignore close errors
  } finally {
    dbPromise = null;
  }
}

export async function deleteChatCacheDatabase(): Promise<void> {
  await closeChatCacheDatabase();
  availabilityCache = null;
  if (!hasIndexedDb()) return;
  await new Promise<void>((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

function waitForTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed."));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted."));
  });
}

export const indexedDbChatCachePort: AsyncChatCachePort = {
  async isAvailable(): Promise<boolean> {
    if (availabilityCache !== null) return availabilityCache;
    if (!hasIndexedDb()) {
      availabilityCache = false;
      return false;
    }
    try {
      await openDb();
      availabilityCache = true;
      return true;
    } catch {
      availabilityCache = false;
      return false;
    }
  },

  async getChat<TMeta, TMessage>(
    chatId: string,
  ): Promise<StoredChatRecord<TMeta, TMessage> | null> {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MESSAGES, "readonly");
      const req = tx.objectStore(STORE_MESSAGES).get(chatId);
      req.onsuccess = () =>
        resolve((req.result as StoredChatRecord<TMeta, TMessage> | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  },

  async putChat<TMeta, TMessage>(record: StoredChatRecord<TMeta, TMessage>): Promise<void> {
    const db = await openDb();
    const tx = db.transaction(STORE_MESSAGES, "readwrite");
    tx.objectStore(STORE_MESSAGES).put(record);
    await waitForTransaction(tx);
  },

  async deleteChat(chatId: string): Promise<void> {
    const db = await openDb();
    const tx = db.transaction([STORE_MESSAGES, STORE_CHATS], "readwrite");
    tx.objectStore(STORE_MESSAGES).delete(chatId);
    tx.objectStore(STORE_CHATS).delete(chatId);
    await waitForTransaction(tx);
  },

  async getAllChatSummaries<T>(): Promise<T[]> {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CHATS, "readonly");
      const req = tx.objectStore(STORE_CHATS).getAll();
      req.onsuccess = () => {
        const rows = (req.result ?? []) as Array<T & { last_at?: string; updatedAt?: number }>;
        rows.sort((a, b) => {
          const tA = a.last_at ? Date.parse(a.last_at) : (a.updatedAt ?? 0);
          const tB = b.last_at ? Date.parse(b.last_at) : (b.updatedAt ?? 0);
          return tB - tA;
        });
        resolve(rows as T[]);
      };
      req.onerror = () => reject(req.error);
    });
  },

  async putAllChatSummaries<T extends { id: string }>(chats: T[]): Promise<void> {
    const db = await openDb();
    const tx = db.transaction(STORE_CHATS, "readwrite");
    const store = tx.objectStore(STORE_CHATS);
    store.clear();
    const now = Date.now();
    for (const chat of chats) {
      store.put({
        ...chat,
        updatedAt: now,
      });
    }
    await waitForTransaction(tx);
  },

  async pruneToChatIds(activeIds: Set<string>): Promise<void> {
    const db = await openDb();
    const tx = db.transaction([STORE_CHATS, STORE_MESSAGES], "readwrite");
    for (const storeName of [STORE_CHATS, STORE_MESSAGES] as const) {
      const store = tx.objectStore(storeName);
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = () => {
        const keys = keysReq.result ?? [];
        for (const key of keys) {
          if (typeof key === "string" && !activeIds.has(key)) {
            store.delete(key);
          }
        }
      };
    }
    await waitForTransaction(tx);
  },

  async getMeta<T = unknown>(key: string): Promise<T | null> {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, "readonly");
      const req = tx.objectStore(STORE_META).get(key);
      req.onsuccess = () => {
        const row = req.result as { key: string; value: T } | undefined;
        resolve(row ? row.value : null);
      };
      req.onerror = () => reject(req.error);
    });
  },

  async setMeta<T = unknown>(key: string, value: T): Promise<void> {
    const db = await openDb();
    const tx = db.transaction(STORE_META, "readwrite");
    tx.objectStore(STORE_META).put({ key, value });
    await waitForTransaction(tx);
  },

  async runAtomicMigration<TMeta, TMessage, TSummary extends { id: string }>(input: {
    chats: Array<StoredChatRecord<TMeta, TMessage>>;
    summaries: TSummary[];
    migrationKey: string;
    migratedAt: number;
  }): Promise<void> {
    const db = await openDb();
    const tx = db.transaction([STORE_CHATS, STORE_MESSAGES, STORE_META], "readwrite");
    const msgStore = tx.objectStore(STORE_MESSAGES);
    const chatStore = tx.objectStore(STORE_CHATS);
    const metaStore = tx.objectStore(STORE_META);

    for (const chat of input.chats) {
      msgStore.put(chat);
    }
    for (const summary of input.summaries) {
      chatStore.put({ ...summary, updatedAt: input.migratedAt });
    }
    metaStore.put({ key: input.migrationKey, value: { migratedAt: input.migratedAt } });

    await waitForTransaction(tx);
  },

  async clearAll(): Promise<void> {
    const db = await openDb();
    const tx = db.transaction([STORE_CHATS, STORE_MESSAGES, STORE_META], "readwrite");
    tx.objectStore(STORE_CHATS).clear();
    tx.objectStore(STORE_MESSAGES).clear();
    tx.objectStore(STORE_META).clear();
    await waitForTransaction(tx);
  },
};
