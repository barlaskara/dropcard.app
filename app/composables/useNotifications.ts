import { computed, watch } from "vue";
import { toast } from "vue-sonner";
import { apiPost } from "~/utils/api";
import { getAnonToken } from "~/utils/anon";
import { getActiveNuxtApp, runInNuxtContext, safeNavigateTo } from "~/utils/nuxt-context";
import {
  clearCachedChatsSnapshot,
  readCachedChatsSnapshot,
  writeCachedChatsSnapshot,
} from "~/utils/chat-cache";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { getSupabaseClient } from "~/utils/supabase";
import { useAuthed } from "~/composables/useAuthed";
import {
  rotateDeviceIdentity,
  setManualAuthTransition,
  useDeviceIdentity,
} from "~/composables/useDeviceIdentity";
import { useMatchbox } from "~/composables/useMatchbox";
import { usePendingRequestCount } from "~/composables/usePendingRequestCount";
import {
  deviceInboxChannelName,
  userInboxChannelName,
  type AppNotificationItem,
  type InboxRealtimeEvent,
} from "~~/shared/matchbox/notifications";

export type ChatSummaryRow = {
  id: string;
  kind: "note" | "contact";
  waiting_for_join: boolean;
  my_keep: boolean;
  their_keep: boolean;
  last_activity_at: string;
  expires_at: string | null;
  bound: boolean;
  opener: string | null;
  label: string | null;
  doodle_hex: string | null;
  radius_m: number | null;
  location_label: string | null;
  claim_limit: number | null;
  claims_used: number | null;
  peer_name?: string | null;
  short_id: string | null;
  role: "a" | "b";
  message_count: number;
  last_body: string | null;
  last_at: string;
  last_from_me: boolean;
  incoming_ats?: string[];
};

type PersistedNotificationState = {
  seeded: boolean;
  lastReadAtByChat: Record<string, string>;
  unreadByChat: Record<string, number>;
  events: AppNotificationItem[];
};

const STORAGE_KEY = "dropnote.notifications.v1";
const MAX_EVENTS = 40;
const MAX_SEEN_IDS = 250;

function emptyPersistedState(): PersistedNotificationState {
  return {
    seeded: false,
    lastReadAtByChat: {},
    unreadByChat: {},
    events: [],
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
      events: Array.isArray(parsed.events) ? parsed.events.slice(0, MAX_EVENTS) : [],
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

const processedEventIds = new Set<string>();
function markEventProcessed(id: string): boolean {
  if (!id) return false;
  if (processedEventIds.has(id)) return true;
  processedEventIds.add(id);
  if (processedEventIds.size > MAX_SEEN_IDS) {
    const first = processedEventIds.values().next().value;
    if (first) processedEventIds.delete(first);
  }
  return false;
}

let engineBooted = false;
let syncChatsPromise: Promise<void> | null = null;
let syncRequestsPromise: Promise<void> | null = null;

export function useNotifications() {
  const nuxtApp = getActiveNuxtApp();
  const { ready: deviceReady, anonSupported } = useDeviceIdentity();
  const { authed } = useAuthed();
  const store = useState<PersistedNotificationState>("dn-notifications-store", () =>
    emptyPersistedState(),
  );
  const hydrated = useState<boolean>("dn-notifications-hydrated", () => false);
  const chatsSnapshot = useState<ChatSummaryRow[]>("dn-chats-snapshot", () => []);
  const chatsLoaded = useState<boolean>("dn-chats-loaded", () => false);
  const chatsError = useState<string | null>("dn-chats-error", () => null);
  const pendingRequestsCount = usePendingRequestCount();
  const activeChatId = useState<string | null>("dn-active-chat-id", () => null);
  const realtimeConnected = useState<boolean>("dn-realtime-connected", () => false);
  const requestsRevision = useState<number>("dn-requests-revision", () => 0);

  const persist = () => {
    writePersistedState(store.value);
  };

  const hydrate = () => {
    if (hydrated.value || typeof window === "undefined") return;
    store.value = readPersistedState();
    const cachedChats = readCachedChatsSnapshot<ChatSummaryRow>();
    if (cachedChats.length > 0 && chatsSnapshot.value.length === 0) {
      chatsSnapshot.value = cachedChats;
    }
    hydrated.value = true;
  };

  const unreadByChat = computed(() => store.value.unreadByChat);

  const unreadMessagesCount = computed(() =>
    Object.values(store.value.unreadByChat).reduce(
      (sum, count) => sum + (typeof count === "number" && count > 0 ? count : 0),
      0,
    ),
  );

  const unreadChatsCount = computed(
    () =>
      Object.values(store.value.unreadByChat).filter((count) => typeof count === "number" && count > 0)
        .length,
  );

  const unreadEvents = computed(() => store.value.events.filter((e) => !e.read));

  const unreadChatEventsCount = computed(
    () => store.value.events.filter((e) => !e.read && e.type !== "space_removed").length,
  );

  const unreadSpaceEventsCount = computed(
    () => store.value.events.filter((e) => !e.read && e.type === "space_removed").length,
  );

  /**
   * Total badge count displayed on top of the Chats navigation item:
   * unread messages + pending incoming connect/DM requests + unread chat/note/match activity alerts.
   */
  const chatNavBadgeCount = computed(
    () => unreadMessagesCount.value + pendingRequestsCount.value + unreadChatEventsCount.value,
  );

  function isViewingChat(chatId?: string | null): boolean {
    if (!chatId || activeChatId.value !== chatId) return false;
    if (typeof document === "undefined") return true;
    return document.visibilityState === "visible";
  }

  function setActiveChat(chatId: string | null) {
    activeChatId.value = chatId;
    if (chatId) {
      markChatRead(chatId);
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

    let changed = prevTs !== nextIso || (s.unreadByChat[chatId] ?? 0) > 0;
    const nextUnread = { ...s.unreadByChat };
    delete nextUnread[chatId];

    const nextEvents = s.events.map((e) => {
      if (e.chatId === chatId && !e.read) {
        changed = true;
        return { ...e, read: true };
      }
      return e;
    });

    if (changed) {
      store.value = {
        ...s,
        lastReadAtByChat: { ...s.lastReadAtByChat, [chatId]: nextIso },
        unreadByChat: nextUnread,
        events: nextEvents,
      };
      persist();
    }
  }

  function markEventRead(eventId: string) {
    hydrate();
    const s = store.value;
    let changed = false;
    const nextEvents = s.events.map((e) => {
      if (e.id === eventId && !e.read) {
        changed = true;
        return { ...e, read: true };
      }
      return e;
    });
    if (changed) {
      store.value = { ...s, events: nextEvents };
      persist();
    }
  }

  function dismissEvent(eventId: string) {
    hydrate();
    const s = store.value;
    const nextEvents = s.events.filter((e) => e.id !== eventId);
    if (nextEvents.length !== s.events.length) {
      store.value = { ...s, events: nextEvents };
      persist();
    }
  }

  function markAllEventsRead() {
    hydrate();
    const s = store.value;
    const nextEvents = s.events.map((e) => (e.read ? e : { ...e, read: true }));
    store.value = { ...s, events: nextEvents };
    persist();
  }

  function markAllChatsAndEventsRead() {
    hydrate();
    const s = store.value;
    const nowIso = new Date().toISOString();
    const nextReadMap = { ...s.lastReadAtByChat };
    for (const c of chatsSnapshot.value) {
      nextReadMap[c.id] = c.last_at && new Date(c.last_at).getTime() > Date.now() ? c.last_at : nowIso;
    }
    store.value = {
      ...s,
      lastReadAtByChat: nextReadMap,
      unreadByChat: {},
      events: s.events.map((e) => (e.read ? e : { ...e, read: true })),
    };
    persist();
  }

  async function showSystemNotification(title: string, body: string, url: string, tag: string) {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.showNotification(title, {
            body: body.slice(0, 140),
            icon: "/icon-192.png",
            badge: "/icon-192.png",
            tag,
            data: { url },
          });
          return;
        }
      }
      const n = new Notification(title, {
        body: body.slice(0, 140),
        icon: "/icon-192.png",
        tag,
      });
      n.onclick = () => {
        window.focus();
        void safeNavigateTo(url, undefined, nuxtApp);
      };
    } catch {
      // ignore system notification errors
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

  async function syncChats(): Promise<void> {
    if (syncChatsPromise) return syncChatsPromise;
    hydrate();
    if (!deviceReady.value) return;
    if (!anonSupported.value && !authed.value) {
      chatsLoaded.value = true;
      chatsError.value = null;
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
        const res = await apiPost<{ chats: ChatSummaryRow[] }>("/api/chats/list", {
          anonToken: getAnonToken() || undefined,
        });
        chatsSnapshot.value = res.chats;
        writeCachedChatsSnapshot(res.chats);
        chatsError.value = null;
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

  async function syncPendingRequests(): Promise<void> {
    if (syncRequestsPromise) return syncRequestsPromise;
    if (!deviceReady.value) return;
    if (!anonSupported.value && !authed.value) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    syncRequestsPromise = (async () => {
      try {
        const res = await apiPost<{ requests: unknown[] }>("/api/contacts/list-requests", {
          anonToken: getAnonToken() || undefined,
        });
        const nextLen = res.requests.length;
        if (pendingRequestsCount.value !== nextLen) {
          pendingRequestsCount.value = nextLen;
        }
        requestsRevision.value += 1;
      } catch {
        // ignore offline errors
      } finally {
        syncRequestsPromise = null;
      }
    })();
    return syncRequestsPromise;
  }

  async function syncAll(): Promise<void> {
    await Promise.all([syncChats(), syncPendingRequests()]);
  }

  function pushEventToInbox(evt: InboxRealtimeEvent, read = false) {
    hydrate();
    const s = store.value;
    if (s.events.some((e) => e.id === evt.id)) return;
    const item: AppNotificationItem = { ...evt, read };
    store.value = {
      ...s,
      events: [item, ...s.events].slice(0, MAX_EVENTS),
    };
    persist();
  }

  function handleIncomingRealtimeEvent(
    evt: InboxRealtimeEvent,
    currentDeviceId?: string | null,
    currentUserId?: string | null,
  ) {
    if (!evt?.id || !evt?.type) return;
    if (markEventProcessed(evt.id)) return;
    hydrate();

    if (evt.type === "account_deleted") {
      if (!currentUserId || !evt.senderUserId || evt.senderUserId !== currentUserId) return;
      if (currentDeviceId && evt.senderDeviceId && evt.senderDeviceId === currentDeviceId) return;
      if (typeof window !== "undefined") {
        void (async () => {
          setManualAuthTransition(true);
          try {
            const { wipeAllDeviceData } = await import("~/utils/wipe-device");
            await runInNuxtContext(() => wipeAllDeviceData(), nuxtApp);
            toast.info("This DropNote account was permanently deleted.");
            await safeNavigateTo("/", undefined, nuxtApp);
            await runInNuxtContext(() => rotateDeviceIdentity(), nuxtApp).catch(() => {});
          } finally {
            setManualAuthTransition(false);
          }
        })();
      }
      return;
    }

    const isFromSelfDevice =
      Boolean(currentDeviceId && evt.senderDeviceId && evt.senderDeviceId === currentDeviceId) ||
      Boolean(
        currentUserId &&
          evt.senderUserId &&
          evt.senderUserId === currentUserId &&
          evt.type !== "chat_message",
      );

    if (evt.type === "chat_message" && evt.chatId) {
      // Did I send this message (from this or another device)?
      const isMyOwnUserMsg = Boolean(
        currentUserId && evt.senderUserId && evt.senderUserId === currentUserId,
      );
      if (isFromSelfDevice || isMyOwnUserMsg) {
        markChatRead(evt.chatId, evt.createdAt);
        void syncChats();
        return;
      }

      if (isViewingChat(evt.chatId)) {
        markChatRead(evt.chatId, evt.createdAt);
        void syncChats();
        return;
      }

      // Increment unread count immediately so badge reacts in <50ms
      const s = store.value;
      const curCount = s.unreadByChat[evt.chatId] ?? 0;
      store.value = {
        ...s,
        unreadByChat: {
          ...s.unreadByChat,
          [evt.chatId]: curCount + 1,
        },
      };
      persist();
      void syncChats();

      const hidden = typeof document !== "undefined" && document.hidden;
      if (hidden) {
        void showSystemNotification(evt.title, evt.body, evt.url, `chat-${evt.chatId}`);
      } else {
        toast(evt.title, {
          description: evt.body,
          action: {
            label: "Open",
            onClick: () => void safeNavigateTo(evt.url, undefined, nuxtApp),
          },
        });
      }
      return;
    }

    if (evt.type === "contact_request") {
      if (isFromSelfDevice) return;
      pendingRequestsCount.value += 1;
      requestsRevision.value += 1;
      void syncPendingRequests();

      const hidden = typeof document !== "undefined" && document.hidden;
      if (hidden) {
        void showSystemNotification(evt.title, evt.body, evt.url, `req-${evt.requestId || evt.id}`);
      } else {
        toast.info(evt.title, {
          description: evt.body,
          action: {
            label: "View",
            onClick: () => void safeNavigateTo("/chats", undefined, nuxtApp),
          },
        });
      }
      return;
    }

    if (evt.type === "chat_removed" && evt.chatId) {
      const s = store.value;
      const nextUnread = { ...s.unreadByChat };
      delete nextUnread[evt.chatId];
      store.value = {
        ...s,
        unreadByChat: nextUnread,
        events: s.events.filter((e) => e.chatId !== evt.chatId),
      };
      persist();
      chatsSnapshot.value = chatsSnapshot.value.filter((c) => c.id !== evt.chatId);
      writeCachedChatsSnapshot(chatsSnapshot.value);
      void syncChats();
      return;
    }

    if (isFromSelfDevice) return;

    // Actionable event notifications: note_claimed, contact_accepted, mutual_hi, chat_keep, space_removed
    if (evt.type === "space_removed" && evt.spaceId) {
      try {
        runInNuxtContext(() => useMatchbox(), nuxtApp).markSpacesRemoved([evt.spaceId], false);
      } catch {
        // ignore if matchbox store not yet hydrated
      }
    }

    const alreadyViewingTarget = evt.chatId ? isViewingChat(evt.chatId) : false;
    pushEventToInbox(evt, alreadyViewingTarget);

    if (
      evt.type === "note_claimed" ||
      evt.type === "contact_accepted" ||
      evt.type === "mutual_hi" ||
      evt.type === "chat_keep"
    ) {
      void syncAll();
    }

    if (!alreadyViewingTarget) {
      const hidden = typeof document !== "undefined" && document.hidden;
      if (hidden) {
        void showSystemNotification(evt.title, evt.body, evt.url, evt.id);
      } else {
        toast.success(evt.title, {
          description: evt.body,
          action: {
            label: "Open",
            onClick: () => {
              markEventRead(evt.id);
              void safeNavigateTo(evt.url, undefined, nuxtApp);
            },
          },
        });
      }
    }
  }

  function resetNotifications() {
    processedEventIds.clear();
    store.value = emptyPersistedState();
    chatsSnapshot.value = [];
    chatsLoaded.value = false;
    chatsError.value = null;
    pendingRequestsCount.value = 0;
    activeChatId.value = null;
    realtimeConnected.value = false;
    requestsRevision.value = 0;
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
    const supabase = getSupabaseClient();

    let deviceChannel: ReturnType<typeof supabase.channel> | null = null;
    let userChannel: ReturnType<typeof supabase.channel> | null = null;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;

    const cleanupChannels = () => {
      if (deviceChannel) {
        void supabase.removeChannel(deviceChannel);
        deviceChannel = null;
      }
      if (userChannel) {
        void supabase.removeChannel(userChannel);
        userChannel = null;
      }
      realtimeConnected.value = false;
    };

    const subscribeTopic = (topic: string) => {
      const ch = supabase
        .channel(topic)
        .on("broadcast", { event: "notification" }, ({ payload }) => {
          handleIncomingRealtimeEvent(
            payload as InboxRealtimeEvent,
            deviceId.value,
            session.value?.user?.id ?? null,
          );
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            realtimeConnected.value = true;
            void syncAll();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            realtimeConnected.value = false;
          }
        });
      return ch;
    };

    watch(
      [deviceReady, deviceId, authed, () => session.value?.user?.id],
      ([isReady, dId, isAuthed, uId]) => {
        cleanupChannels();
        if (!isReady) return;

        if (dId) {
          deviceChannel = subscribeTopic(deviceInboxChannelName(dId));
        }
        if (isAuthed && uId) {
          userChannel = subscribeTopic(userInboxChannelName(uId));
        }

        void syncAll();

        if (fallbackTimer) {
          clearInterval(fallbackTimer);
        }
        // Only poll frequently if Realtime is not connected and device is online
        fallbackTimer = setInterval(
          () => {
            if (!realtimeConnected.value && navigator.onLine !== false) {
              void syncAll();
            }
          },
          10_000,
        );
      },
      { immediate: true },
    );

    const handleResumeSync = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        if (activeChatId.value) {
          markChatRead(activeChatId.value);
        }
        void syncAll();
      }
    };

    window.addEventListener("focus", handleResumeSync);
    window.addEventListener("online", () => void syncAll());
    document.addEventListener("visibilitychange", handleResumeSync);

    if (typeof BroadcastChannel !== "undefined") {
      try {
        const bc = new BroadcastChannel("dropnote-notifications");
        bc.onmessage = (ev) => {
          const msg = ev.data as { kind?: string; url?: string } | null;
          if (msg?.kind === "push-received") {
            void syncAll();
          } else if (msg?.kind === "navigate" && msg.url) {
            void safeNavigateTo(msg.url, undefined, nuxtApp);
          }
        };
      } catch {
        // ignore BroadcastChannel errors
      }
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", (ev) => {
        const msg = ev.data as { kind?: string; url?: string } | null;
        if (msg?.kind === "push-received") {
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
    pendingRequestsCount,
    requestsRevision,
    unreadByChat,
    unreadMessagesCount,
    unreadChatsCount,
    unreadEvents,
    unreadChatEventsCount,
    unreadSpaceEventsCount,
    chatNavBadgeCount,
    realtimeConnected,
    activeChatId,
    hydrate,
    getUnreadCount,
    setActiveChat,
    markChatRead,
    markEventRead,
    dismissEvent,
    markAllEventsRead,
    markAllChatsAndEventsRead,
    syncChats,
    syncPendingRequests,
    syncAll,
    handleIncomingRealtimeEvent,
    resetNotifications,
    initNotificationEngine,
  };
}
