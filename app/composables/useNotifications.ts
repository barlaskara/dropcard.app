import { computed, watch } from "vue";
import type { ChatSummaryDto, ContactRequestItemDto } from "@dropnote/contracts";
import { apiClient } from "~/adapters/web/apiClient";
import {
  TTL_CHAT_LIST_STALE_MS,
  TTL_CONTACT_REQUESTS_STALE_MS,
} from "~/config/cacheTtls";
import { getActiveNuxtApp, runInNuxtContext, safeNavigateTo } from "~/utils/nuxt-context";
import { extractChatIdFromUrl } from "~/features/chats/notificationRouting";
import {
  clearCachedChatsSnapshot,
  closeChatCacheDatabase,
  invalidateHotChat,
  pruneRemovedChats,
  readCachedChatsSnapshot,
  readCachedChatsSnapshotAsync,
  writeCachedChatsSnapshot,
} from "~/utils/chat-cache";
import {
  postNotificationsBroadcast,
  subscribeNotificationsBroadcast,
} from "~/utils/broadcast-channel";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { realtimeClient, type RealtimeSubscription } from "~/adapters/web/realtimeClient";
import { useAuthed } from "~/composables/useAuthed";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { usePendingRequestCount } from "~/composables/usePendingRequestCount";
import { syncPushSubscriptionIfActive } from "~/composables/usePushNotifications";

export type ChatSummaryRow = ChatSummaryDto;

type PersistedNotificationState = {
  seeded: boolean;
  lastReadAtByChat: Record<string, string>;
  unreadByChat: Record<string, number>;
};

const STORAGE_KEY = "dropnote.notifications.v1";

function emptyPersistedState(): PersistedNotificationState {
  return {
    seeded: false,
    lastReadAtByChat: {},
    unreadByChat: {},
  };
}

function readPersistedState(): PersistedNotificationState {
  if (typeof window === "undefined") return emptyPersistedState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyPersistedState();
    const parsed = JSON.parse(raw) as Partial<PersistedNotificationState>;
    if (!parsed || typeof parsed !== "object") return emptyPersistedState();
    return {
      seeded: Boolean(parsed.seeded),
      lastReadAtByChat:
        parsed.lastReadAtByChat && typeof parsed.lastReadAtByChat === "object"
          ? { ...parsed.lastReadAtByChat }
          : {},
      unreadByChat:
        parsed.unreadByChat && typeof parsed.unreadByChat === "object"
          ? { ...parsed.unreadByChat }
          : {},
    };
  } catch {
    return emptyPersistedState();
  }
}

function writePersistedState(state: PersistedNotificationState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

let engineBooted = false;
let syncChatsPromise: Promise<void> | null = null;
let lastChatsSyncedAt = 0;
let lastChatsFingerprint: string | null = null;
let syncRequestsPromise: Promise<void> | null = null;
let lastRequestsSyncedAt = 0;
let lastRequestsFingerprint: string | null = null;
let activeTeardown: (() => void) | null = null;

function clearChatSystemNotifications(chatId: string): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || !chatId) return;
  try {
    void navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!reg || typeof reg.getNotifications !== "function") return;
        return reg.getNotifications({ tag: `chat-${chatId}` }).then((list) => {
          for (const n of list) {
            try {
              n.close();
            } catch {
              // ignore individual notification close errors
            }
          }
        });
      })
      .catch(() => {});
  } catch {
    // ignore ServiceWorker / Notification API errors
  }
}

function getLiveCurrentPath(nuxtApp: ReturnType<typeof getActiveNuxtApp>): string {
  try {
    const fullPath = runInNuxtContext(() => useRouter().currentRoute.value.fullPath, nuxtApp);
    if (typeof fullPath === "string" && fullPath) return fullPath;
  } catch {
    // fall back to window.location below
  }
  if (typeof window !== "undefined") {
    return `${window.location.pathname}${window.location.search}${window.location.hash}`;
  }
  return "";
}

function syncAppBadge(count: number): void {
  if (typeof navigator === "undefined") return;
  try {
    const nav = navigator as Navigator & {
      setAppBadge?: (contents?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (count > 0 && typeof nav.setAppBadge === "function") {
      void nav.setAppBadge(count).catch(() => {});
    } else if (typeof nav.clearAppBadge === "function") {
      void nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // ignore Badging API errors
  }
}

export function useNotifications() {
  const nuxtApp = getActiveNuxtApp();
  const { ready: deviceReady } = useDeviceIdentity();
  const store = useState<PersistedNotificationState>("dn-notifications-store", () =>
    emptyPersistedState(),
  );
  const hydrated = useState<boolean>("dn-notifications-hydrated", () => false);
  const chatsSnapshot = useState<ChatSummaryRow[]>("dn-chats-snapshot", () => []);
  const chatsLoaded = useState<boolean>("dn-chats-loaded", () => false);
  const chatsError = useState<string | null>("dn-chats-error", () => null);
  const pendingRequests = useState<ContactRequestItemDto[]>("dn-pending-requests", () => []);
  const pendingRequestsCount = usePendingRequestCount();
  const activeChatId = useState<string | null>("dn-active-chat-id", () => null);
  const realtimeConnected = useState<boolean>("dn-realtime-connected", () => false);
  const requestsRevision = useState<number>("dn-requests-revision", () => 0);

  const persist = () => {
    writePersistedState(store.value);
    postNotificationsBroadcast({ kind: "state-updated" });
  };

  const hydrate = () => {
    if (hydrated.value || typeof window === "undefined") return;
    store.value = readPersistedState();
    const cachedChats = readCachedChatsSnapshot<ChatSummaryRow>();
    if (cachedChats.length > 0 && chatsSnapshot.value.length === 0) {
      chatsSnapshot.value = cachedChats;
    } else if (chatsSnapshot.value.length === 0) {
      void readCachedChatsSnapshotAsync<ChatSummaryRow>().then((idbChats) => {
        if (idbChats.length > 0 && chatsSnapshot.value.length === 0) {
          chatsSnapshot.value = idbChats;
        }
      });
    }
    hydrated.value = true;
  };

  const unreadByChat = computed(() => store.value.unreadByChat);

  const archivedChatIds = computed(
    () => new Set(chatsSnapshot.value.filter((c) => c.archived).map((c) => c.id)),
  );

  const unreadMessagesCount = computed(() =>
    Object.entries(store.value.unreadByChat).reduce((sum, [id, count]) => {
      if (archivedChatIds.value.has(id)) return sum;
      return sum + (typeof count === "number" && count > 0 ? count : 0);
    }, 0),
  );

  const unreadChatsCount = computed(
    () =>
      Object.entries(store.value.unreadByChat).filter(
        ([id, count]) =>
          !archivedChatIds.value.has(id) && typeof count === "number" && count > 0,
      ).length,
  );

  /**
   * Total badge count displayed on top of the Chats navigation item:
   * unread messages + pending incoming connect/DM requests.
   */
  const chatNavBadgeCount = computed(
    () => unreadMessagesCount.value + pendingRequestsCount.value,
  );

  const totalAppBadgeCount = computed(() => chatNavBadgeCount.value);

  function isViewingChat(chatId?: string | null): boolean {
    if (!chatId || activeChatId.value !== chatId) return false;
    if (typeof document === "undefined") return true;
    return document.visibilityState === "visible";
  }

  function setActiveChat(chatId: string | null) {
    activeChatId.value = chatId;
    if (chatId) {
      markChatRead(chatId);
      clearChatSystemNotifications(chatId);
    }
  }

  function getUnreadCount(chatId: string): number {
    return store.value.unreadByChat[chatId] ?? 0;
  }

  function markChatRead(chatId: string, latestIso?: string) {
    hydrate();
    const s = store.value;
    const prevTs = s.lastReadAtByChat[chatId];
    const targetIso = latestIso || new Date().toISOString();
    const nextIso =
      prevTs && new Date(prevTs).getTime() > new Date(targetIso).getTime() ? prevTs : targetIso;

    const changed = prevTs !== nextIso || (s.unreadByChat[chatId] ?? 0) > 0;
    const nextUnread = { ...s.unreadByChat };
    delete nextUnread[chatId];

    if (changed) {
      store.value = {
        ...s,
        lastReadAtByChat: { ...s.lastReadAtByChat, [chatId]: nextIso },
        unreadByChat: nextUnread,
      };
      persist();
      if (typeof navigator !== "undefined" && navigator.onLine !== false && deviceReady.value) {
        void apiClient.chats
          .markRead({
            chatId,
            readAt: nextIso,
          })
          .catch(() => {});
      }
    }
    if (activeChatId.value === chatId) {
      clearChatSystemNotifications(chatId);
    }
  }

  function markAllChatsRead() {
    hydrate();
    const s = store.value;
    const nowIso = new Date().toISOString();
    const unreadChatIds = new Set(
      Object.entries(s.unreadByChat)
        .filter(([, count]) => typeof count === "number" && count > 0)
        .map(([id]) => id),
    );
    const nextReadMap = { ...s.lastReadAtByChat };
    const serverSyncTargets: Array<{ chatId: string; readAt: string }> = [];
    for (const c of chatsSnapshot.value) {
      const readAt =
        c.last_at && new Date(c.last_at).getTime() > Date.now() ? c.last_at : nowIso;
      nextReadMap[c.id] = readAt;
      if (unreadChatIds.has(c.id)) {
        serverSyncTargets.push({ chatId: c.id, readAt });
        unreadChatIds.delete(c.id);
      }
    }
    for (const remainingId of unreadChatIds) {
      nextReadMap[remainingId] = nowIso;
      serverSyncTargets.push({ chatId: remainingId, readAt: nowIso });
    }
    store.value = {
      ...s,
      lastReadAtByChat: nextReadMap,
      unreadByChat: {},
    };
    persist();
    if (
      serverSyncTargets.length > 0 &&
      typeof navigator !== "undefined" &&
      navigator.onLine !== false &&
      deviceReady.value
    ) {
      for (const target of serverSyncTargets) {
        void apiClient.chats.markRead(target).catch(() => {});
      }
    }
  }

  function reconcileUnreadFromChats(chats: ChatSummaryRow[]) {
    hydrate();
    const s = store.value;
    const isInitialSeed = !s.seeded;
    const nextReadMap = { ...s.lastReadAtByChat };
    const nextUnread = { ...s.unreadByChat };
    const activeIds = new Set(chats.map((c) => c.id));

    // Prune deleted/expired chats from local unread/read maps
    for (const id of Object.keys(nextUnread)) {
      if (!activeIds.has(id)) delete nextUnread[id];
    }
    for (const id of Object.keys(nextReadMap)) {
      if (!activeIds.has(id)) delete nextReadMap[id];
    }

    for (const c of chats) {
      if (isViewingChat(c.id)) {
        nextReadMap[c.id] = c.last_at || new Date().toISOString();
        delete nextUnread[c.id];
        continue;
      }

      const serverReadIso = c.my_last_read_at ?? null;
      if (serverReadIso) {
        const localIso = nextReadMap[c.id];
        if (!localIso || Date.parse(serverReadIso) > Date.parse(localIso)) {
          nextReadMap[c.id] = serverReadIso;
        }
      }

      const lastReadIso = nextReadMap[c.id];
      if (!lastReadIso) {
        if (isInitialSeed) {
          // On initial boot on a clean browser, mark existing idle/own chats read,
          // unless there's an unviewed incoming message from the peer as the latest activity.
          const latestIncoming = c.incoming_ats?.[0];
          if (!c.last_from_me && latestIncoming) {
            nextUnread[c.id] = Math.max(nextUnread[c.id] ?? 0, 1);
          } else {
            nextReadMap[c.id] = c.last_at || new Date().toISOString();
            delete nextUnread[c.id];
          }
        } else {
          // Chat appeared after device was already seeded
          if (!c.last_from_me && c.incoming_ats && c.incoming_ats.length > 0) {
            nextUnread[c.id] = Math.max(nextUnread[c.id] ?? 0, c.incoming_ats.length);
          } else if (c.last_from_me) {
            nextReadMap[c.id] = c.last_at || new Date().toISOString();
            delete nextUnread[c.id];
          }
        }
        continue;
      }

      const lastReadMs = new Date(lastReadIso).getTime();
      if (c.last_from_me && c.last_at && new Date(c.last_at).getTime() > lastReadMs) {
        // User replied from this or another device -> consider earlier peer messages read
        nextReadMap[c.id] = c.last_at;
        delete nextUnread[c.id];
        continue;
      }

      const incomingAts = c.incoming_ats ?? [];
      if (incomingAts.length > 0) {
        const unreadCount = incomingAts.filter((ts) => new Date(ts).getTime() > lastReadMs).length;
        if (unreadCount > 0) {
          nextUnread[c.id] = unreadCount;
        } else {
          delete nextUnread[c.id];
        }
      } else if (!c.last_from_me && c.last_body && new Date(c.last_at).getTime() > lastReadMs) {
        nextUnread[c.id] = Math.max(nextUnread[c.id] ?? 0, 1);
      } else {
        delete nextUnread[c.id];
      }
    }

    store.value = {
      ...s,
      seeded: true,
      lastReadAtByChat: nextReadMap,
      unreadByChat: nextUnread,
    };
    persist();
  }

  async function syncChats(options?: {
    force?: boolean;
    bypassFingerprint?: boolean;
  }): Promise<void> {
    if (syncChatsPromise) return syncChatsPromise;
    hydrate();
    if (!deviceReady.value) return;
    if (
      !options?.force &&
      chatsLoaded.value &&
      lastChatsSyncedAt > 0 &&
      Date.now() - lastChatsSyncedAt < TTL_CHAT_LIST_STALE_MS
    ) {
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      chatsLoaded.value = true;
      if (chatsSnapshot.value.length === 0) {
        chatsError.value = "You are currently offline.";
      }
      return;
    }
    syncChatsPromise = (async () => {
      try {
        const res = await apiClient.chats.list({
          fingerprint:
            !options?.bypassFingerprint && lastChatsFingerprint
              ? lastChatsFingerprint
              : undefined,
        });
        lastChatsSyncedAt = Date.now();
        chatsError.value = null;
        if (res.unchanged) {
          return;
        }
        lastChatsFingerprint = res.fingerprint;
        chatsSnapshot.value = res.chats;
        writeCachedChatsSnapshot(res.chats);
        pruneRemovedChats(res.chats.map((c) => c.id));
        reconcileUnreadFromChats(res.chats);
      } catch (e) {
        if (chatsSnapshot.value.length === 0) {
          chatsError.value = sanitizeErrorMessage(e, "Could not sync chats right now.", {
            offlineMessage: "You are currently offline.",
          });
        }
      } finally {
        chatsLoaded.value = true;
        syncChatsPromise = null;
      }
    })();
    return syncChatsPromise;
  }

  async function syncPendingRequests(options?: { force?: boolean }): Promise<void> {
    if (syncRequestsPromise) return syncRequestsPromise;
    if (!deviceReady.value) return;
    if (
      !options?.force &&
      lastRequestsSyncedAt > 0 &&
      Date.now() - lastRequestsSyncedAt < TTL_CONTACT_REQUESTS_STALE_MS
    ) {
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    syncRequestsPromise = (async () => {
      try {
        const res = await apiClient.contacts.listRequests();
        lastRequestsSyncedAt = Date.now();
        const nextFingerprint = res.requests
          .map((r) => `${r.id}:${r.created_at}`)
          .join("|");
        if (lastRequestsFingerprint !== nextFingerprint) {
          lastRequestsFingerprint = nextFingerprint;
          pendingRequests.value = res.requests;
          pendingRequestsCount.value = res.requests.length;
          requestsRevision.value += 1;
        }
      } catch {
        // ignore offline errors
      } finally {
        syncRequestsPromise = null;
      }
    })();
    return syncRequestsPromise;
  }

  async function syncAll(): Promise<void> {
    await Promise.all([
      syncChats({ force: true }),
      syncPendingRequests({ force: true }),
    ]);
  }

  function resetNotifications() {
    activeTeardown?.();
    store.value = emptyPersistedState();
    chatsSnapshot.value = [];
    chatsLoaded.value = false;
    chatsError.value = null;
    lastChatsSyncedAt = 0;
    lastChatsFingerprint = null;
    pendingRequests.value = [];
    lastRequestsSyncedAt = 0;
    lastRequestsFingerprint = null;
    pendingRequestsCount.value = 0;
    activeChatId.value = null;
    realtimeConnected.value = false;
    requestsRevision.value = 0;
    syncAppBadge(0);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
      clearCachedChatsSnapshot();
    }
  }

  function initNotificationEngine() {
    if (engineBooted || typeof window === "undefined") return;
    engineBooted = true;
    hydrate();

    const { deviceId, ready: deviceReady } = useDeviceIdentity();
    const { authed, session } = useAuthed();
    const isOnline = useOnlineStatus();

    let inboxSub: RealtimeSubscription | null = null;
    let lastResumeAt = 0;

    let currentReady = false;

    const cleanupChannels = () => {
      if (inboxSub) {
        inboxSub.dispose();
        inboxSub = null;
      }
      realtimeConnected.value = false;
    };

    activeTeardown = cleanupChannels;

    watch(
      totalAppBadgeCount,
      (count) => {
        syncAppBadge(count);
      },
      { immediate: true },
    );

    watch(
      [deviceReady, deviceId, authed, () => session.value?.user?.id ?? null],
      ([isReady]) => {
        lastChatsFingerprint = null;
        lastChatsSyncedAt = 0;
        cleanupChannels();
        currentReady = isReady;
        if (!isReady) return;

        inboxSub = realtimeClient.subscribeInbox({
          isOnline,
          onSync: () => syncAll(),
          onConnectedChange: (connected) => {
            realtimeConnected.value = connected;
          },
        });
      },
      { immediate: true },
    );

    const handleResumeSync = (forceReconnect = false) => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        if (activeChatId.value) {
          markChatRead(activeChatId.value);
        }
      }
      const now = Date.now();
      if (!forceReconnect && now - lastResumeAt < 1_500) return;
      lastResumeAt = now;

      if (currentReady && typeof navigator !== "undefined" && navigator.onLine !== false) {
        inboxSub?.nudge();
      }
    };

    const onVisibilityChange = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        handleResumeSync(false);
      }
    };
    const onWindowFocus = () => handleResumeSync(false);
    const onOnline = () => handleResumeSync(true);
    const onPageShow = (ev: PageTransitionEvent) => {
      if (ev.persisted) {
        handleResumeSync(true);
      }
    };

    window.addEventListener("focus", onWindowFocus);
    window.addEventListener("online", onOnline);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("storage", (ev) => {
      if (ev.key === STORAGE_KEY) {
        store.value = readPersistedState();
      }
    });
    document.addEventListener("visibilitychange", onVisibilityChange);

    subscribeNotificationsBroadcast((data) => {
      const msg = data as { kind?: string; url?: string; chatId?: string } | null;
      if (msg?.kind === "push-received") {
        void syncAll();
      } else if (msg?.kind === "push-subscription-changed") {
        void syncPushSubscriptionIfActive();
      } else if (msg?.kind === "state-updated") {
        store.value = readPersistedState();
      } else if (msg?.kind === "chat-cache-updated" && msg.chatId) {
        invalidateHotChat(msg.chatId);
      } else if (msg?.kind === "close-chat-db") {
        void closeChatCacheDatabase();
      } else if (msg?.kind === "navigate" && msg.url) {
        void safeNavigateTo(msg.url, undefined, nuxtApp);
      }
    });

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", (ev) => {
        const msg = ev.data as { kind?: string; url?: string } | null;
        if (msg?.kind === "notification-clicked" && msg.url) {
          try {
            ev.ports?.[0]?.postMessage({ ack: true });
          } catch {
            // ignore ACK errors
          }
          const currentPath = getLiveCurrentPath(nuxtApp);
          if (currentPath !== msg.url) {
            void safeNavigateTo(msg.url, undefined, nuxtApp);
          } else {
            const targetChatId = extractChatIdFromUrl(msg.url);
            if (targetChatId) {
              markChatRead(targetChatId);
              clearChatSystemNotifications(targetChatId);
            }
          }
          void syncChats({ force: true });
        } else if (msg?.kind === "push-received") {
          void syncAll();
        } else if (msg?.kind === "navigate" && msg.url) {
          void safeNavigateTo(msg.url, undefined, nuxtApp);
        }
      });
    }
  }

  return {
    chatsSnapshot,
    chatsLoaded,
    chatsError,
    pendingRequests,
    pendingRequestsCount,
    requestsRevision,
    unreadByChat,
    unreadMessagesCount,
    unreadChatsCount,
    chatNavBadgeCount,
    totalAppBadgeCount,
    realtimeConnected,
    activeChatId,
    hydrate,
    getUnreadCount,
    setActiveChat,
    markChatRead,
    markAllChatsRead,
    syncChats,
    syncPendingRequests,
    syncAll,
    resetNotifications,
    initNotificationEngine,
  };
}
