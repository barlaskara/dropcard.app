import { computed, watch } from "vue";
import { toast } from "vue-sonner";
import type { ChatSummaryDto } from "@dropnote/contracts";
import { apiClient } from "~/adapters/web/apiClient";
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
import { syncPushSubscriptionIfActive } from "~/composables/usePushNotifications";
import {
  deviceInboxChannelName,
  userInboxChannelName,
  type AppNotificationItem,
  type InboxRealtimeEvent,
} from "@dropnote/contracts";

export type ChatSummaryRow = ChatSummaryDto;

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
let activeTeardown: (() => void) | null = null;
let sharedNotificationBc: BroadcastChannel | null = null;

function getNotificationBroadcastChannel(): BroadcastChannel | null {
  if (sharedNotificationBc) return sharedNotificationBc;
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    sharedNotificationBc = new BroadcastChannel("dropnote-notifications");
  } catch {
    sharedNotificationBc = null;
  }
  return sharedNotificationBc;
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
  const pendingRequestsCount = usePendingRequestCount();
  const activeChatId = useState<string | null>("dn-active-chat-id", () => null);
  const realtimeConnected = useState<boolean>("dn-realtime-connected", () => false);
  const requestsRevision = useState<number>("dn-requests-revision", () => 0);

  const persist = () => {
    writePersistedState(store.value);
    try {
      getNotificationBroadcastChannel()?.postMessage({ kind: "state-updated" });
    } catch {
      // ignore BroadcastChannel errors
    }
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

  const totalAppBadgeCount = computed(
    () => chatNavBadgeCount.value + unreadSpaceEventsCount.value,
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
            badge: "/notification-badge-96.png",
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
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    syncRequestsPromise = (async () => {
      try {
        const res = await apiClient.contacts.listRequests({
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
    source: "device" | "user" = "device",
  ) {
    if (!evt?.id || !evt?.type) return;
    if (evt.type === "account_deleted" && source !== "user") return;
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
    activeTeardown?.();
    processedEventIds.clear();
    store.value = emptyPersistedState();
    chatsSnapshot.value = [];
    chatsLoaded.value = false;
    chatsError.value = null;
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
    const supabase = getSupabaseClient();

    let deviceChannel: ReturnType<typeof supabase.channel> | null = null;
    let userChannel: ReturnType<typeof supabase.channel> | null = null;
    let deviceConnected = false;
    let userConnected = false;
    let deviceReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let userReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let deviceReconnectAttempt = 0;
    let userReconnectAttempt = 0;
    let subscriptionGen = 0;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;
    let lastResumeAt = 0;

    let currentReady = false;
    let currentDeviceId: string | null = null;
    let currentAuthed = false;
    let currentUserId: string | null = null;

    const updateRealtimeConnected = () => {
      const expectsDevice = Boolean(currentReady && currentDeviceId);
      const expectsUser = Boolean(currentReady && currentAuthed && currentUserId);
      if (!expectsDevice && !expectsUser) {
        realtimeConnected.value = false;
        return;
      }
      realtimeConnected.value =
        (!expectsDevice || deviceConnected) && (!expectsUser || userConnected);
    };

    const clearDeviceReconnectTimer = () => {
      if (deviceReconnectTimer) {
        clearTimeout(deviceReconnectTimer);
        deviceReconnectTimer = null;
      }
    };

    const clearUserReconnectTimer = () => {
      if (userReconnectTimer) {
        clearTimeout(userReconnectTimer);
        userReconnectTimer = null;
      }
    };

    const cleanupChannels = () => {
      subscriptionGen += 1;
      clearDeviceReconnectTimer();
      clearUserReconnectTimer();
      if (deviceChannel) {
        void supabase.removeChannel(deviceChannel);
        deviceChannel = null;
      }
      if (userChannel) {
        void supabase.removeChannel(userChannel);
        userChannel = null;
      }
      deviceConnected = false;
      userConnected = false;
      updateRealtimeConnected();
    };

    const subscribeDeviceChannel = async (dId: string, gen: number) => {
      if (gen !== subscriptionGen || !currentReady || currentDeviceId !== dId) return;
      clearDeviceReconnectTimer();
      const prevChannel = deviceChannel;
      deviceChannel = null;
      deviceConnected = false;
      updateRealtimeConnected();

      if (prevChannel) {
        await supabase.removeChannel(prevChannel).catch(() => {});
      }
      if (gen !== subscriptionGen || !currentReady || currentDeviceId !== dId) return;

      const ch = supabase
        .channel(deviceInboxChannelName(dId), { config: { private: false } })
        .on("broadcast", { event: "notification" }, ({ payload }) => {
          handleIncomingRealtimeEvent(
            payload as InboxRealtimeEvent,
            deviceId.value,
            session.value?.user?.id ?? null,
            "device",
          );
        });
      deviceChannel = ch;

      ch.subscribe((status) => {
        if (gen !== subscriptionGen || deviceChannel !== ch) return;
        if (status === "SUBSCRIBED") {
          deviceConnected = true;
          deviceReconnectAttempt = 0;
          clearDeviceReconnectTimer();
          updateRealtimeConnected();
          void syncAll();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          deviceConnected = false;
          updateRealtimeConnected();
          if (
            typeof navigator !== "undefined" &&
            navigator.onLine !== false &&
            !deviceReconnectTimer &&
            currentReady &&
            currentDeviceId === dId
          ) {
            const delayMs = Math.min(30_000, 2_000 * 2 ** deviceReconnectAttempt);
            deviceReconnectAttempt = Math.min(deviceReconnectAttempt + 1, 5);
            deviceReconnectTimer = setTimeout(() => {
              deviceReconnectTimer = null;
              void subscribeDeviceChannel(dId, gen);
            }, delayMs);
          }
        }
      });
    };

    const subscribeUserChannel = async (uId: string, token: string | null, gen: number) => {
      if (gen !== subscriptionGen || !currentReady || !currentAuthed || currentUserId !== uId) {
        return;
      }
      clearUserReconnectTimer();
      const prevChannel = userChannel;
      userChannel = null;
      userConnected = false;
      updateRealtimeConnected();

      if (prevChannel) {
        await supabase.removeChannel(prevChannel).catch(() => {});
      }
      if (gen !== subscriptionGen || !currentReady || !currentAuthed || currentUserId !== uId) {
        return;
      }

      if (token) {
        await supabase.realtime.setAuth(token).catch(() => {});
      }
      if (gen !== subscriptionGen || !currentReady || !currentAuthed || currentUserId !== uId) {
        return;
      }

      const ch = supabase
        .channel(userInboxChannelName(uId), { config: { private: true } })
        .on("broadcast", { event: "notification" }, ({ payload }) => {
          handleIncomingRealtimeEvent(
            payload as InboxRealtimeEvent,
            deviceId.value,
            session.value?.user?.id ?? null,
            "user",
          );
        });
      userChannel = ch;

      ch.subscribe((status) => {
        if (gen !== subscriptionGen || userChannel !== ch) return;
        if (status === "SUBSCRIBED") {
          userConnected = true;
          userReconnectAttempt = 0;
          clearUserReconnectTimer();
          updateRealtimeConnected();
          void syncAll();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          userConnected = false;
          updateRealtimeConnected();
          if (
            typeof navigator !== "undefined" &&
            navigator.onLine !== false &&
            !userReconnectTimer &&
            currentReady &&
            currentAuthed &&
            currentUserId === uId
          ) {
            const delayMs = Math.min(30_000, 2_000 * 2 ** userReconnectAttempt);
            userReconnectAttempt = Math.min(userReconnectAttempt + 1, 5);
            userReconnectTimer = setTimeout(() => {
              userReconnectTimer = null;
              void subscribeUserChannel(uId, session.value?.access_token ?? null, gen);
            }, delayMs);
          }
        }
      });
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
      ([isReady, dId, isAuthed, uId]) => {
        cleanupChannels();
        currentReady = isReady;
        currentDeviceId = dId ?? null;
        currentAuthed = isAuthed;
        currentUserId = uId ?? null;
        deviceReconnectAttempt = 0;
        userReconnectAttempt = 0;

        if (!isReady) return;

        const gen = subscriptionGen;
        if (dId) {
          void subscribeDeviceChannel(dId, gen);
        }
        if (isAuthed && uId) {
          void subscribeUserChannel(uId, session.value?.access_token ?? null, gen);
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
        const gen = subscriptionGen;
        if (currentDeviceId && (!deviceConnected || deviceChannel?.state !== "joined")) {
          deviceReconnectAttempt = 0;
          void subscribeDeviceChannel(currentDeviceId, gen);
        }
        if (
          currentAuthed &&
          currentUserId &&
          (!userConnected || userChannel?.state !== "joined")
        ) {
          userReconnectAttempt = 0;
          void subscribeUserChannel(currentUserId, session.value?.access_token ?? null, gen);
        }
      }
      void syncAll();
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

    const bc = getNotificationBroadcastChannel();
    if (bc) {
      bc.onmessage = (ev) => {
        const msg = ev.data as { kind?: string; url?: string } | null;
        if (msg?.kind === "push-received") {
          void syncAll();
        } else if (msg?.kind === "push-subscription-changed") {
          void syncPushSubscriptionIfActive();
        } else if (msg?.kind === "state-updated") {
          store.value = readPersistedState();
        } else if (msg?.kind === "navigate" && msg.url) {
          void safeNavigateTo(msg.url, undefined, nuxtApp);
        }
      };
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
    totalAppBadgeCount,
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
