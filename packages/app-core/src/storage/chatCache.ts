import type {
  AsyncChatCachePort,
  StoredChatRecord,
  SyncStoragePort,
} from "../ports/platform";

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
  peer_deleted?: boolean;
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
const LEGACY_MIGRATION_KEY = "legacy_migration_v1";
const MAX_CHATS = 60;
const MAX_MESSAGES_PER_CHAT = 300;
const MAX_IDB_CHATS = 500;
const MAX_IDB_MESSAGES_PER_CHAT = 500;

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

export function createAsyncChatCacheStore(
  port: AsyncChatCachePort,
  options: {
    legacyStorage?: SyncStoragePort;
    now?: () => number;
  } = {},
) {
  const nowFn = options.now ?? (() => Date.now());
  const legacyStorage = options.legacyStorage;
  const legacyStore = legacyStorage ? createChatCacheStore(legacyStorage, { now: nowFn }) : null;

  const hotChats = new Map<string, StoredChatRecord<CachedChatMeta, CachedChatMessage>>();
  let hotSummaries: Array<{ id: string; expires_at?: string | null; last_at?: string }> | null =
    null;
  let useLegacyFallback = false;
  let initPromise: Promise<void> | null = null;
  let initialized = false;

  function removeLegacyKeys(): void {
    if (!legacyStorage) return;
    try {
      legacyStorage.removeItem(CACHE_KEY);
    } catch {
      // ignore
    }
    try {
      legacyStorage.removeItem(SNAPSHOT_KEY);
    } catch {
      // ignore
    }
  }

  function parseLegacyChats(
    nowMs: number,
  ): Array<StoredChatRecord<CachedChatMeta, CachedChatMessage>> {
    if (!legacyStorage) return [];
    try {
      const raw = legacyStorage.getItem(CACHE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as ChatCacheMap;
      if (!parsed || typeof parsed !== "object") return [];
      const out: Array<StoredChatRecord<CachedChatMeta, CachedChatMessage>> = [];
      for (const [chatId, entry] of Object.entries(parsed)) {
        if (!chatId || !entry || !Array.isArray(entry.messages)) continue;
        if (isExpiredIso(entry.expiresAt, nowMs)) continue;
        out.push({
          chatId,
          expiresAt: entry.expiresAt ?? null,
          updatedAt: typeof entry.updatedAt === "number" ? entry.updatedAt : nowMs,
          meta: entry.meta,
          messages: entry.messages.slice(-MAX_IDB_MESSAGES_PER_CHAT),
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  function parseLegacySummaries(
    nowMs: number,
  ): Array<{ id: string; expires_at?: string | null; last_at?: string }> {
    if (!legacyStorage) return [];
    try {
      const raw = legacyStorage.getItem(SNAPSHOT_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is { id: string; expires_at?: string | null; last_at?: string } =>
          Boolean(item && typeof item === "object" && typeof item.id === "string") &&
          !isExpiredIso(item.expires_at, nowMs),
      );
    } catch {
      return [];
    }
  }

  async function runInit(): Promise<void> {
    if (initialized) return;
    const available = await port.isAvailable().catch(() => false);
    if (!available) {
      useLegacyFallback = true;
      initialized = true;
      return;
    }

    const nowMs = nowFn();
    let hasLegacyRaw = false;
    if (legacyStorage) {
      try {
        hasLegacyRaw =
          legacyStorage.getItem(CACHE_KEY) !== null ||
          legacyStorage.getItem(SNAPSHOT_KEY) !== null;
      } catch {
        hasLegacyRaw = false;
      }
    }

    if (hasLegacyRaw && legacyStorage) {
      try {
        const legacyChats = parseLegacyChats(nowMs);
        const legacySummaries = parseLegacySummaries(nowMs);
        const mergedChats: Array<StoredChatRecord<CachedChatMeta, CachedChatMessage>> = [];

        for (const legacy of legacyChats) {
          const existing = await port
            .getChat<CachedChatMeta, CachedChatMessage>(legacy.chatId)
            .catch(() => null);
          if (existing) {
            mergedChats.push({
              chatId: legacy.chatId,
              expiresAt: existing.expiresAt ?? legacy.expiresAt,
              updatedAt: Math.max(existing.updatedAt ?? 0, legacy.updatedAt ?? 0),
              meta: existing.meta ?? legacy.meta,
              hasMore: existing.hasMore ?? legacy.hasMore,
              messages: mergeMessages(legacy.messages, existing.messages).slice(
                -MAX_IDB_MESSAGES_PER_CHAT,
              ),
            });
          } else {
            mergedChats.push(legacy);
          }
        }

        await port.runAtomicMigration({
          chats: mergedChats,
          summaries: legacySummaries,
          migrationKey: LEGACY_MIGRATION_KEY,
          migratedAt: nowMs,
        });

        for (const c of mergedChats) {
          hotChats.set(c.chatId, c);
        }

        // Only remove legacy localStorage keys AFTER IndexedDB transaction commits cleanly
        removeLegacyKeys();
      } catch {
        // Keep legacy localStorage keys intact and fall back gracefully
        useLegacyFallback = true;
        initialized = true;
        return;
      }
    }

    try {
      const storedSummaries = await port.getAllChatSummaries<{
        id: string;
        expires_at?: string | null;
        last_at?: string;
      }>();
      hotSummaries = storedSummaries.filter((s) => !isExpiredIso(s.expires_at, nowMs));
    } catch {
      // Keep hotSummaries null if read fails transiently
    }

    initialized = true;
  }

  function init(): Promise<void> {
    if (initialized) return Promise.resolve();
    if (!initPromise) {
      initPromise = runInit().finally(() => {
        initPromise = null;
      });
    }
    return initPromise;
  }

  function readCachedChat(chatId: string): {
    meta: CachedChatMeta | null;
    messages: CachedChatMessage[];
    hasMore: boolean;
    expired: boolean;
  } {
    if (useLegacyFallback && legacyStore) {
      const res = legacyStore.readCachedChat(chatId);
      return { ...res, hasMore: false };
    }
    const entry = hotChats.get(chatId);
    if (entry) {
      if (isExpiredIso(entry.expiresAt, nowFn())) {
        hotChats.delete(chatId);
        void port.deleteChat(chatId).catch(() => {});
        return { meta: null, messages: [], hasMore: false, expired: true };
      }
      return {
        meta: entry.meta ?? null,
        messages: Array.isArray(entry.messages) ? entry.messages : [],
        hasMore: Boolean(entry.hasMore),
        expired: false,
      };
    }
    if (legacyStore) {
      const res = legacyStore.readCachedChat(chatId);
      return { ...res, hasMore: false };
    }
    return { meta: null, messages: [], hasMore: false, expired: false };
  }

  async function readCachedChatAsync(chatId: string): Promise<{
    meta: CachedChatMeta | null;
    messages: CachedChatMessage[];
    hasMore: boolean;
    expired: boolean;
  }> {
    await init();
    if (useLegacyFallback && legacyStore) {
      const res = legacyStore.readCachedChat(chatId);
      return { ...res, hasMore: false };
    }
    const hot = hotChats.get(chatId);
    if (hot) {
      if (isExpiredIso(hot.expiresAt, nowFn())) {
        hotChats.delete(chatId);
        void port.deleteChat(chatId).catch(() => {});
        return { meta: null, messages: [], hasMore: false, expired: true };
      }
      return {
        meta: hot.meta ?? null,
        messages: Array.isArray(hot.messages) ? hot.messages : [],
        hasMore: Boolean(hot.hasMore),
        expired: false,
      };
    }

    const stored = await port
      .getChat<CachedChatMeta, CachedChatMessage>(chatId)
      .catch(() => null);
    if (!stored) {
      return { meta: null, messages: [], hasMore: false, expired: false };
    }
    if (isExpiredIso(stored.expiresAt, nowFn())) {
      void port.deleteChat(chatId).catch(() => {});
      return { meta: null, messages: [], hasMore: false, expired: true };
    }
    hotChats.set(chatId, stored);
    return {
      meta: stored.meta ?? null,
      messages: Array.isArray(stored.messages) ? stored.messages : [],
      hasMore: Boolean(stored.hasMore),
      expired: false,
    };
  }

  function readCachedMessages(chatId: string): CachedChatMessage[] {
    return readCachedChat(chatId).messages;
  }

  function mergeAndCacheMessages(
    chatId: string,
    incoming: CachedChatMessage[],
    expiresAt?: string | null,
    meta?: CachedChatMeta,
    mergeOptions?: { hasMore?: boolean },
  ): CachedChatMessage[] {
    if (useLegacyFallback && legacyStore) {
      return legacyStore.mergeAndCacheMessages(chatId, incoming, expiresAt, meta);
    }

    const prev = hotChats.get(chatId);
    const merged = mergeMessages(prev?.messages ?? [], incoming).slice(-MAX_IDB_MESSAGES_PER_CHAT);
    const record: StoredChatRecord<CachedChatMeta, CachedChatMessage> = {
      chatId,
      expiresAt: expiresAt !== undefined ? expiresAt : (prev?.expiresAt ?? null),
      updatedAt: nowFn(),
      meta: meta ?? prev?.meta,
      messages: merged,
      hasMore: mergeOptions?.hasMore !== undefined ? mergeOptions.hasMore : prev?.hasMore,
    };
    hotChats.set(chatId, record);

    if (initialized) {
      void port.putChat(record).catch(() => {});
      return merged;
    }

    void port
      .isAvailable()
      .then((ok) => {
        if (!ok) {
          useLegacyFallback = true;
          legacyStore?.mergeAndCacheMessages(chatId, merged, record.expiresAt, record.meta);
          return;
        }
        return port.putChat(record);
      })
      .catch(() => {});

    return merged;
  }

  function removeCachedChat(chatId: string): void {
    hotChats.delete(chatId);
    if (hotSummaries) {
      hotSummaries = hotSummaries.filter((s) => s.id !== chatId);
    }
    legacyStore?.removeCachedChat(chatId);
    if (!useLegacyFallback) {
      void port.deleteChat(chatId).catch(() => {});
    }
  }

  function readCachedChatsSnapshot<T extends { expires_at?: string | null }>(): T[] {
    if (useLegacyFallback && legacyStore) {
      return legacyStore.readCachedChatsSnapshot<T>();
    }
    if (hotSummaries) {
      const now = nowFn();
      return hotSummaries.filter((s) => !isExpiredIso(s.expires_at, now)) as unknown as T[];
    }
    if (legacyStore) {
      return legacyStore.readCachedChatsSnapshot<T>();
    }
    return [];
  }

  async function readCachedChatsSnapshotAsync<
    T extends { id: string; expires_at?: string | null },
  >(): Promise<T[]> {
    await init();
    if (useLegacyFallback && legacyStore) {
      return legacyStore.readCachedChatsSnapshot<T>();
    }
    if (!hotSummaries) {
      const stored = await port.getAllChatSummaries<T>().catch(() => []);
      hotSummaries = stored as unknown as Array<{
        id: string;
        expires_at?: string | null;
        last_at?: string;
      }>;
    }
    const now = nowFn();
    return hotSummaries.filter((s) => !isExpiredIso(s.expires_at, now)) as unknown as T[];
  }

  function writeCachedChatsSnapshot<T extends { id: string; expires_at?: string | null }>(
    chats: T[],
  ): void {
    const now = nowFn();
    const clean = chats
      .filter((item) => !isExpiredIso(item.expires_at, now))
      .slice(0, MAX_IDB_CHATS);
    hotSummaries = clean as unknown as Array<{
      id: string;
      expires_at?: string | null;
      last_at?: string;
    }>;

    if (useLegacyFallback && legacyStore) {
      legacyStore.writeCachedChatsSnapshot(clean);
      return;
    }

    if (initialized) {
      void port.putAllChatSummaries(clean).catch(() => {});
      return;
    }

    void port
      .isAvailable()
      .then((ok) => {
        if (!ok) {
          useLegacyFallback = true;
          legacyStore?.writeCachedChatsSnapshot(clean);
          return;
        }
        return port.putAllChatSummaries(clean);
      })
      .catch(() => {});
  }

  function pruneRemovedChats(activeIds: Iterable<string>): void {
    const activeSet = new Set(activeIds);
    for (const key of Array.from(hotChats.keys())) {
      if (!activeSet.has(key)) hotChats.delete(key);
    }
    if (hotSummaries) {
      hotSummaries = hotSummaries.filter((s) => activeSet.has(s.id));
    }
    if (!useLegacyFallback) {
      void port.pruneToChatIds(activeSet).catch(() => {});
    }
  }

  function invalidateHotChat(chatId: string): void {
    hotChats.delete(chatId);
  }

  function invalidateHotSummaries(): void {
    hotSummaries = null;
  }

  function clearCachedChatsSnapshot(): void {
    hotSummaries = [];
    legacyStore?.clearCachedChatsSnapshot();
    if (!useLegacyFallback) {
      void port.putAllChatSummaries([]).catch(() => {});
    }
  }

  async function clearAll(): Promise<void> {
    hotChats.clear();
    hotSummaries = [];
    removeLegacyKeys();
    legacyStore?.clearAll();
    if (!useLegacyFallback) {
      await port.clearAll().catch(() => {});
    }
  }

  return {
    init,
    isUsingLegacyFallback: () => useLegacyFallback,
    readCachedMessages,
    readCachedChat,
    readCachedChatAsync,
    mergeAndCacheMessages,
    removeCachedChat,
    readCachedChatsSnapshot,
    readCachedChatsSnapshotAsync,
    writeCachedChatsSnapshot,
    pruneRemovedChats,
    invalidateHotChat,
    invalidateHotSummaries,
    clearCachedChatsSnapshot,
    clearAll,
  };
}
