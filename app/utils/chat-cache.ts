/**
 * On-device chat message store (localStorage).
 *
 * Messages are transferred between anonymous or signed-in users via the
 * server database + Supabase Realtime, and cached locally on each device
 * so conversations load immediately and don't depend on long-term server
 * message retention.
 */

export type CachedChatMessage = {
  id: string;
  sender_slot: string;
  body: string;
  created_at: string;
};

type CachedChatEntry = {
  expiresAt: string | null;
  updatedAt: number;
  messages: CachedChatMessage[];
};

type ChatCacheMap = Record<string, CachedChatEntry>;

const CACHE_KEY = "matchbox.chat_messages.v1";
const MAX_CHATS = 60;
const MAX_MESSAGES_PER_CHAT = 300;

function readMap(): ChatCacheMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as ChatCacheMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeMap(map: ChatCacheMap): void {
  if (typeof window === "undefined") return;
  try {
    const now = Date.now();
    const entries = Object.entries(map).filter(([, entry]) => {
      if (!entry || !Array.isArray(entry.messages)) return false;
      if (entry.expiresAt && new Date(entry.expiresAt).getTime() < now) return false;
      return true;
    });

    entries.sort((a, b) => (b[1].updatedAt ?? 0) - (a[1].updatedAt ?? 0));
    const trimmed = Object.fromEntries(entries.slice(0, MAX_CHATS));
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

export function readCachedMessages(chatId: string): CachedChatMessage[] {
  const map = readMap();
  const entry = map[chatId];
  if (!entry) return [];
  if (entry.expiresAt && new Date(entry.expiresAt).getTime() < Date.now()) {
    delete map[chatId];
    writeMap(map);
    return [];
  }
  return entry.messages;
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
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .slice(-MAX_MESSAGES_PER_CHAT);
}

export function mergeAndCacheMessages(
  chatId: string,
  incoming: CachedChatMessage[],
  expiresAt?: string | null,
): CachedChatMessage[] {
  const map = readMap();
  const prev = map[chatId];
  const merged = mergeMessages(prev?.messages ?? [], incoming);
  map[chatId] = {
    expiresAt: expiresAt !== undefined ? expiresAt : (prev?.expiresAt ?? null),
    updatedAt: Date.now(),
    messages: merged,
  };
  writeMap(map);
  return merged;
}

export function removeCachedChat(chatId: string): void {
  const map = readMap();
  if (chatId in map) {
    delete map[chatId];
    writeMap(map);
  }
}
