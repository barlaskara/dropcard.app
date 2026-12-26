import { getCurrentInstance, onMounted } from "vue";
import {
  postNotificationsBroadcast,
  subscribeNotificationsBroadcast,
} from "../../utils/broadcast-channel";

export const CHAT_DRAFTS_STORAGE_KEY = "dropnote.chat_drafts.v1";
export const LEGACY_CHAT_DRAFT_SESSION_PREFIX = "dn_chat_draft:";
const MAX_CHAT_DRAFTS = 100;

export interface KeyValueStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface StoredDraftEntry {
  text: string;
  updatedAt: number;
}

type StoredDraftMap = Record<string, StoredDraftEntry>;

function getDefaultLocalStorage(): KeyValueStorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function getDefaultSessionStorage(): KeyValueStorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function readStoredMap(storage: KeyValueStorageLike | null): StoredDraftMap {
  if (!storage) return {};
  try {
    const raw = storage.getItem(CHAT_DRAFTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const result: StoredDraftMap = {};
    for (const [id, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (!entry || typeof entry !== "object") continue;
      const text = (entry as { text?: unknown }).text;
      const updatedAt = (entry as { updatedAt?: unknown }).updatedAt;
      if (typeof text === "string" && text.trim().length > 0) {
        result[id] = {
          text,
          updatedAt: typeof updatedAt === "number" && Number.isFinite(updatedAt) ? updatedAt : 0,
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeStoredMap(storage: KeyValueStorageLike | null, map: StoredDraftMap): void {
  if (!storage) return;
  try {
    const entries = Object.entries(map);
    if (entries.length === 0) {
      storage.removeItem(CHAT_DRAFTS_STORAGE_KEY);
      return;
    }
    const trimmed =
      entries.length > MAX_CHAT_DRAFTS
        ? Object.fromEntries(
            entries
              .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
              .slice(0, MAX_CHAT_DRAFTS),
          )
        : map;
    storage.setItem(CHAT_DRAFTS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

function mapToTextRecord(map: StoredDraftMap): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, entry] of Object.entries(map)) {
    out[id] = entry.text;
  }
  return out;
}

export function readAllChatDrafts(
  storage: KeyValueStorageLike | null = getDefaultLocalStorage(),
): Record<string, string> {
  return mapToTextRecord(readStoredMap(storage));
}

export function readChatDraft(
  chatId: string,
  storage: KeyValueStorageLike | null = getDefaultLocalStorage(),
  sessionStorage: KeyValueStorageLike | null = getDefaultSessionStorage(),
): string {
  if (!chatId) return "";
  const map = readStoredMap(storage);
  if (map[chatId]) return map[chatId]!.text;

  // Transparently migrate legacy sessionStorage draft if present
  if (sessionStorage) {
    try {
      const legacyKey = `${LEGACY_CHAT_DRAFT_SESSION_PREFIX}${chatId}`;
      const legacy = sessionStorage.getItem(legacyKey);
      if (legacy && legacy.trim().length > 0) {
        sessionStorage.removeItem(legacyKey);
        map[chatId] = { text: legacy, updatedAt: Date.now() };
        writeStoredMap(storage, map);
        return legacy;
      }
      if (legacy !== null) {
        sessionStorage.removeItem(legacyKey);
      }
    } catch {
      // ignore sessionStorage errors
    }
  }
  return "";
}

export function writeChatDraft(
  chatId: string,
  text: string,
  storage: KeyValueStorageLike | null = getDefaultLocalStorage(),
  now = Date.now(),
): void {
  if (!chatId) return;
  const map = readStoredMap(storage);
  if (!text.trim()) {
    if (chatId in map) {
      delete map[chatId];
      writeStoredMap(storage, map);
    }
    return;
  }
  map[chatId] = { text, updatedAt: now };
  writeStoredMap(storage, map);
}

export function removeChatDraft(
  chatId: string,
  storage: KeyValueStorageLike | null = getDefaultLocalStorage(),
  sessionStorage: KeyValueStorageLike | null = getDefaultSessionStorage(),
): void {
  if (!chatId) return;
  const map = readStoredMap(storage);
  if (chatId in map) {
    delete map[chatId];
    writeStoredMap(storage, map);
  }
  if (sessionStorage) {
    try {
      sessionStorage.removeItem(`${LEGACY_CHAT_DRAFT_SESSION_PREFIX}${chatId}`);
    } catch {
      // ignore
    }
  }
}

export function clearAllChatDrafts(
  storage: KeyValueStorageLike | null = getDefaultLocalStorage(),
  sessionStorage: KeyValueStorageLike | null = getDefaultSessionStorage(),
): void {
  if (storage) {
    try {
      storage.removeItem(CHAT_DRAFTS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  if (sessionStorage && typeof window !== "undefined" && sessionStorage === window.sessionStorage) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (k && k.startsWith(LEGACY_CHAT_DRAFT_SESSION_PREFIX)) {
          toRemove.push(k);
        }
      }
      for (const k of toRemove) {
        window.sessionStorage.removeItem(k);
      }
    } catch {
      // ignore
    }
  }
}

let listenersBound = false;

export function resetChatDraftsState(): void {
  const drafts = useState<Record<string, string>>("dn-chat-drafts", () => ({}));
  drafts.value = {};
}

export function useChatDrafts() {
  const drafts = useState<Record<string, string>>("dn-chat-drafts", () => ({}));
  const hydrated = useState<boolean>("dn-chat-drafts-hydrated", () => false);

  const hydrate = () => {
    if (hydrated.value || typeof window === "undefined") return;
    drafts.value = readAllChatDrafts();
    hydrated.value = true;
  };

  const bindListeners = () => {
    if (listenersBound || typeof window === "undefined") return;
    listenersBound = true;
    window.addEventListener("storage", (ev) => {
      if (ev.key === CHAT_DRAFTS_STORAGE_KEY || ev.key === null) {
        drafts.value = readAllChatDrafts();
      }
    });
    subscribeNotificationsBroadcast((data) => {
      const msg = data as { kind?: string } | null;
      if (msg?.kind === "chat-drafts-updated") {
        drafts.value = readAllChatDrafts();
      }
    });
  };

  if (typeof window !== "undefined") {
    if (getCurrentInstance()) {
      onMounted(() => {
        hydrate();
        bindListeners();
      });
    } else {
      hydrate();
      bindListeners();
    }
  }

  function getDraft(chatId: string): string {
    if (!chatId) return "";
    hydrate();
    const cached = drafts.value[chatId];
    if (cached) return cached;
    const migrated = readChatDraft(chatId);
    if (migrated) {
      drafts.value = { ...drafts.value, [chatId]: migrated };
      postNotificationsBroadcast({ kind: "chat-drafts-updated" });
    }
    return migrated;
  }

  function setDraft(chatId: string, text: string): void {
    if (!chatId) return;
    hydrate();
    const trimmed = text.trim();
    const prev = drafts.value[chatId] ?? "";
    if (!trimmed) {
      if (!prev) return;
      const next = { ...drafts.value };
      delete next[chatId];
      drafts.value = next;
      removeChatDraft(chatId);
      postNotificationsBroadcast({ kind: "chat-drafts-updated" });
      return;
    }
    if (prev === text) return;
    drafts.value = { ...drafts.value, [chatId]: text };
    writeChatDraft(chatId, text);
    postNotificationsBroadcast({ kind: "chat-drafts-updated" });
  }

  function clearDraft(chatId: string): void {
    if (!chatId) return;
    hydrate();
    if (chatId in drafts.value) {
      const next = { ...drafts.value };
      delete next[chatId];
      drafts.value = next;
    }
    removeChatDraft(chatId);
    postNotificationsBroadcast({ kind: "chat-drafts-updated" });
  }

  return {
    drafts,
    getDraft,
    setDraft,
    clearDraft,
  };
}
