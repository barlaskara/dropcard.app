import type { SyncStoragePort } from "../ports/platform";

export type CachedChatMessage = {
  id: string;
  sender_slot: string;
  body: string;
  created_at: string;
  edited_at?: string | null;
  deleted_at?: string | null;
  updated_at?: string;
};

export type CachedChatMeta = {
  id: string;
  expires_at: string | null;
  bound: boolean;
  waiting_for_join: boolean;
  opener_message: string | null;
  short_id: string | null;
  label: string | null;
  doodle_hex: string | null;
  radius_m: number | null;
  location_label: string | null;
  kind: "note" | "contact";
  my_keep: boolean;
  their_keep: boolean;
  last_activity_at: string;
  peer_name?: string | null;
  frozen?: boolean;
  peer_left?: boolean;
  custom_title?: string | null;
  archived?: boolean;
  auto_archived?: boolean;
  archived_at?: string | null;
  auto_delete_at?: string | null;
  role: "a" | "b";
};

type CachedChatEntry = {
  expiresAt: string | null;
  updatedAt: number;
  meta?: CachedChatMeta;
  messages: CachedChatMessage[];
};

type ChatCacheMap = Record<string, CachedChatEntry>;

const CACHE_KEY = "matchbox.chat_messages.v1";
const SNAPSHOT_KEY = "dropnote.chats_snapshot.v1";
const MAX_CHATS = 60;
const MAX_MESSAGES_PER_CHAT = 300;

function isExpiredIso(expiresAt: string | null | undefined, now: number): boolean {
  if (!expiresAt) return false;
  const ts = new Date(expiresAt).getTime();
  return Number.isFinite(ts) && ts <= now;
}

export function mergeMessages(
  existing: CachedChatMessage[],
  incoming: CachedChatMessage[],
): CachedChatMessage[] {
  const byId = new Map<string, CachedChatMessage>();
  for (const m of existing) {
    if (m?.id) byId.set(m.id, m);
  }
  for (const m of incoming) {
    if (m?.id) byId.set(m.id, m);
  }
  // If a real DB opener message exists alongside a legacy synthetic opener id, deduplicate
  const hasRealFirstA = Array.from(byId.values()).some(
    (m) => !m.id.startsWith("opener-") && m.sender_slot === "a",
  );
  if (hasRealFirstA) {
    for (const key of Array.from(byId.keys())) {
      if (key.startsWith("opener-")) {
        const synthetic = byId.get(key);
        const duplicateReal = Array.from(byId.values()).find(
          (m) =>
            !m.id.startsWith("opener-") &&
            m.sender_slot === synthetic?.sender_slot &&
            m.body === synthetic?.body,
        );
        if (duplicateReal) byId.delete(key);
      }
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => {
      const diff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    })
    .slice(-MAX_MESSAGES_PER_CHAT);
}

export function createChatCacheStore(
  storage: SyncStoragePort,
  options: { now?: () => number } = {},
) {
  const nowFn = options.now ?? (() => Date.now());

  function readMap(): ChatCacheMap {
    try {
      const raw = storage.getItem(CACHE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as ChatCacheMap;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeMap(map: ChatCacheMap): void {
    const now = nowFn();
    const entries = Object.entries(map).filter(([, entry]) => {
      if (!entry || !Array.isArray(entry.messages)) return false;
      if (isExpiredIso(entry.expiresAt, now)) return false;
      return true;
    });

    entries.sort((a, b) => (b[1].updatedAt ?? 0) - (a[1].updatedAt ?? 0));

    const candidates: Array<{ chats: number; maxMessages: number }> = [
      { chats: MAX_CHATS, maxMessages: MAX_MESSAGES_PER_CHAT },
      { chats: Math.max(1, Math.ceil(entries.length / 2)), maxMessages: MAX_MESSAGES_PER_CHAT },
      { chats: 10, maxMessages: 50 },
      { chats: 3, maxMessages: 30 },
      { chats: 1, maxMessages: 20 },
    ];

    for (const plan of candidates) {
      const sliced = entries.slice(0, plan.chats).map(([id, entry]) => [
        id,
        plan.maxMessages < entry.messages.length
          ? { ...entry, messages: entry.messages.slice(-plan.maxMessages) }
          : entry,
      ]);
      try {
        storage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(sliced)));
        return;
      } catch {
        // Retry with smaller slice on QuotaExceededError
      }
    }
  }

  function readCachedMessages(chatId: string): CachedChatMessage[] {
    const map = readMap();
    const entry = map[chatId];
    if (!entry) return [];
    if (isExpiredIso(entry.expiresAt, nowFn())) {
      delete map[chatId];
      writeMap(map);
      return [];
    }
    return entry.messages;
  }

  function readCachedChat(chatId: string): {
    meta: CachedChatMeta | null;
    messages: CachedChatMessage[];
    expired: boolean;
  } {
    const map = readMap();
    const entry = map[chatId];
    if (!entry) return { meta: null, messages: [], expired: false };
    if (isExpiredIso(entry.expiresAt, nowFn())) {
      delete map[chatId];
      writeMap(map);
      return { meta: null, messages: [], expired: true };
    }
    return {
      meta: entry.meta ?? null,
      messages: Array.isArray(entry.messages) ? entry.messages : [],
      expired: false,
    };
  }

  function mergeAndCacheMessages(
    chatId: string,
    incoming: CachedChatMessage[],
    expiresAt?: string | null,
    meta?: CachedChatMeta,
  ): CachedChatMessage[] {
    const map = readMap();
    const prev = map[chatId];
    const merged = mergeMessages(prev?.messages ?? [], incoming);
    map[chatId] = {
      expiresAt: expiresAt !== undefined ? expiresAt : (prev?.expiresAt ?? null),
      updatedAt: nowFn(),
      meta: meta ?? prev?.meta,
      messages: merged,
    };
    writeMap(map);
    return merged;
  }

  function removeCachedChat(chatId: string): void {
    const map = readMap();
    if (chatId in map) {
      delete map[chatId];
      writeMap(map);
    }
  }

  function readCachedChatsSnapshot<T extends { expires_at?: string | null }>(): T[] {
    try {
      const raw = storage.getItem(SNAPSHOT_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const now = nowFn();
      return parsed.filter(
        (item): item is T =>
          Boolean(item && typeof item === "object" && "id" in item) &&
          !isExpiredIso(item.expires_at, now),
      );
    } catch {
      return [];
    }
  }

  function writeCachedChatsSnapshot<T extends { expires_at?: string | null }>(chats: T[]): void {
    try {
      const now = nowFn();
      const clean = chats
        .filter((item) => !isExpiredIso(item.expires_at, now))
        .slice(0, MAX_CHATS);
      storage.setItem(SNAPSHOT_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota errors
    }
  }

  function clearCachedChatsSnapshot(): void {
    try {
      storage.removeItem(SNAPSHOT_KEY);
    } catch {
      // ignore
    }
  }

  function clearAll(): void {
    try {
      storage.removeItem(CACHE_KEY);
    } catch {
      // ignore
    }
    clearCachedChatsSnapshot();
  }

  return {
    readCachedMessages,
    readCachedChat,
    mergeAndCacheMessages,
    removeCachedChat,
    readCachedChatsSnapshot,
    writeCachedChatsSnapshot,
    clearCachedChatsSnapshot,
    clearAll,
  };
}
