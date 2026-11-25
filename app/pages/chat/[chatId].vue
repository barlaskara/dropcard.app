<script setup lang="ts">
import { ref, computed, watch, onUnmounted, nextTick } from "vue";
import { ArrowLeft, ArrowUp, Clock, Lock, MapPin, Pencil, PenTool, QrCode, WifiOff } from "lucide-vue-next";
import { toast } from "vue-sonner";
import BaseModal from "~/components/BaseModal.vue";
import AppShell from "~/components/matchbox/AppShell.vue";
import MatchOfferBanner from "~/components/matchbox/MatchOfferBanner.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import SafetyButton from "~/components/matchbox/SafetyButton.vue";
import SafetySheet from "~/components/matchbox/SafetySheet.vue";
import DrawCodeSlipFrame from "~/components/drawcode/DrawCodeSlipFrame.vue";
import SparkCodeModal from "~/components/drawcode/SparkCodeModal.vue";
import { apiPost } from "~/utils/api";
import {
  mergeAndCacheMessages,
  readCachedChat,
  readCachedChatsSnapshot,
  removeCachedChat,
  type CachedChatMessage,
  type CachedChatMeta,
} from "~/utils/chat-cache";
import {
  ApiClientError,
  isExpiredOrMissingError,
  isNetworkOfflineError,
  sanitizeErrorMessage,
} from "~/utils/sanitize-error";
import { getSupabaseClient } from "~/utils/supabase";
import { useAnonToken } from "~/composables/useAnonToken";
import { useAuthed } from "~/composables/useAuthed";
import { bindCurrentDeviceToAccount, useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useMatchbox } from "~/composables/useMatchbox";
import { useMobileKeyboard } from "~/composables/useMobileKeyboard";
import { useNotifications, type ChatSummaryRow } from "~/composables/useNotifications";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import {
  chatLiveChannelName,
  type ChatKeepEventPayload,
  type NoteClaimedEventPayload,
} from "~~/shared/matchbox/notifications";
import { hexToBytes } from "~~/shared/drawcode";
import { normalizeNoteLabel } from "~~/shared/matchbox/noteLabel";
import { clockTime } from "~~/shared/matchbox/time";
import { cn } from "~~/shared/utils";

useSeoMeta({
  title: "Chat — DropNote",
  robots: "noindex",
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Msg = CachedChatMessage;

type ChatState = {
  chat: {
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
  };
  role: "a" | "b";
  messages: Msg[];
  paywall: boolean;
  suggestSync?: boolean;
};

function formatCountdown(expiresAt: string, nowMs: number): string {
  const diff = Math.max(0, new Date(expiresAt).getTime() - nowMs);
  if (diff <= 0) return "Expired";
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const route = useRoute();
const chatId = computed(() => String(route.params.chatId || ""));

const { state: matchboxState } = useMatchbox();
const anonToken = useAnonToken();
const { authed, ready: authReady } = useAuthed();
const isOnline = useOnlineStatus();
const { isKeyboardOpen, viewportHeight, viewportOffsetTop, syncViewport } = useMobileKeyboard();
const { ready: deviceReady, anonSupported } = useDeviceIdentity();
const { setActiveChat, markChatRead, syncChats } = useNotifications();
const blockedByEmailGate = computed(
  () => authReady.value && deviceReady.value && !anonSupported.value && !authed.value,
);

const SYNC_DISMISSED_KEY = "matchbox.sync_dismissed_chats.v1";

function readDismissedSyncChats(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SYNC_DISMISSED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function isSyncDismissedForChat(id: string): boolean {
  if (!id) return false;
  return readDismissedSyncChats().includes(id);
}

function markSyncDismissedForChat(id: string): void {
  if (typeof window === "undefined" || !id) return;
  try {
    const existing = readDismissedSyncChats();
    if (existing.includes(id)) return;
    const next = [...existing.slice(-99), id];
    window.localStorage.setItem(SYNC_DISMISSED_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

const state = ref<ChatState | null>(null);
const errorKind = ref<"expired" | "offline" | "error" | null>(
  UUID_RE.test(chatId.value) ? null : "expired",
);
const error = ref<string | null>(
  UUID_RE.test(chatId.value) ? null : "This chat link is no longer valid.",
);
const loadingChat = ref(false);
const draft = ref("");
const sending = ref(false);
const dismissedSync = ref(false);
const realtimeActive = ref(false);
const safetyOpen = ref(false);
const slipModalOpen = ref(false);
const nowMs = ref(0);
const isEditingNote = ref(false);
const editNoteDraft = ref("");
const savingNote = ref(false);

function dismissSyncBanner() {
  dismissedSync.value = true;
  markSyncDismissedForChat(chatId.value);
}

function openEditNoteModal() {
  editNoteDraft.value = state.value?.chat.opener_message || "";
  isEditingNote.value = true;
}

async function handleSaveEditedNote() {
  const trimmed = editNoteDraft.value.trim();
  if (!trimmed || savingNote.value || !state.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to update your secret note.");
    return;
  }
  savingNote.value = true;
  try {
    const res = await apiPost<{ success: boolean; message: string }>("/api/sparks/update", {
      chatId: chatId.value,
      message: trimmed,
      anonToken: anonToken.value || undefined,
    });
    if (res.success) {
      state.value.chat.opener_message = res.message;
      if (state.value.messages.length > 0 && isSecretNoteMessage(state.value.messages[0]!, 0)) {
        state.value.messages[0]!.body = res.message;
      }
      mergeAndCacheMessages(chatId.value, state.value.messages, state.value.chat.expires_at, {
        ...state.value.chat,
        role: state.value.role,
      });
      isEditingNote.value = false;
      toast.success("Secret note updated!");
    }
  } catch (err: unknown) {
    toast.error(sanitizeErrorMessage(err, "Failed to update note."));
  } finally {
    savingNote.value = false;
  }
}

const messagesContainerRef = ref<HTMLDivElement | null>(null);
const inputRef = ref<HTMLInputElement | null>(null);
const isInputFocused = ref(false);
const shouldStickToBottom = ref(true);
let channelRef: ReturnType<ReturnType<typeof getSupabaseClient>["channel"]> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let clockTimer: ReturnType<typeof setInterval> | null = null;
let focusScrollTimer: ReturnType<typeof setTimeout> | null = null;
let resizeObserver: ResizeObserver | null = null;
let queuedRealtimeMsgs: Msg[] = [];
let alive = true;

const chatContainerStyle = computed(() => {
  if (viewportHeight.value !== null && (isKeyboardOpen.value || viewportOffsetTop.value > 0)) {
    return {
      top: `${viewportOffsetTop.value}px`,
      height: `${viewportHeight.value}px`,
    };
  }
  return {
    top: "0px",
    height: "100dvh",
  };
});

function scrollToBottom(behavior: ScrollBehavior = "auto") {
  void nextTick(() => {
    const run = () => {
      const el = messagesContainerRef.value;
      if (!el) return;
      if (behavior === "smooth") {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      } else {
        el.scrollTop = el.scrollHeight;
      }
    };
    if (typeof requestAnimationFrame !== "undefined") {
      requestAnimationFrame(run);
    } else {
      run();
    }
  });
}

function handleMessagesScroll() {
  const el = messagesContainerRef.value;
  if (!el) return;
  const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
  shouldStickToBottom.value = distFromBottom < 80;
}

function handleInputFocus() {
  isInputFocused.value = true;
  shouldStickToBottom.value = true;
  syncViewport();
  if (typeof window !== "undefined" && window.scrollY > 0) {
    window.scrollTo(0, 0);
  }
  scrollToBottom("auto");
  if (focusScrollTimer) clearTimeout(focusScrollTimer);
  focusScrollTimer = setTimeout(() => {
    focusScrollTimer = null;
    if (!alive) return;
    syncViewport();
    if (typeof window !== "undefined" && window.scrollY > 0) {
      window.scrollTo(0, 0);
    }
    if (isInputFocused.value || shouldStickToBottom.value) {
      scrollToBottom("auto");
    }
  }, 220);
}

function handleInputBlur() {
  isInputFocused.value = false;
}

const doodleBitmap = computed(() => {
  const hex = state.value?.chat.doodle_hex;
  if (!hex) return null;
  try {
    return hexToBytes(hex);
  } catch {
    return null;
  }
});

watch(
  () => state.value?.chat.expires_at,
  (exp) => {
    if (!import.meta.client) return;
    if (clockTimer) {
      clearInterval(clockTimer);
      clockTimer = null;
    }
    if (!exp) return;
    nowMs.value = Date.now();
    clockTimer = setInterval(() => {
      nowMs.value = Date.now();
    }, 1000);
  },
  { immediate: true },
);

function hydrateCachedChat(id: string): boolean {
  const cached = readCachedChat(id);
  if (cached.expired) return false;

  if (cached.meta) {
    state.value = {
      chat: {
        id: cached.meta.id,
        expires_at: cached.meta.expires_at,
        bound: cached.meta.bound,
        waiting_for_join: cached.meta.waiting_for_join,
        opener_message: cached.meta.opener_message,
        short_id: cached.meta.short_id,
        label: cached.meta.label,
        doodle_hex: cached.meta.doodle_hex,
        radius_m: cached.meta.radius_m,
        location_label: cached.meta.location_label,
        kind: cached.meta.kind,
        my_keep: cached.meta.my_keep,
        their_keep: cached.meta.their_keep,
        last_activity_at: cached.meta.last_activity_at,
        peer_name: cached.meta.peer_name,
      },
      role: cached.meta.role,
      messages: cached.messages,
      paywall: false,
    };
    return true;
  }

  const snapshotRow = readCachedChatsSnapshot<ChatSummaryRow>().find((c) => c.id === id);
  if (snapshotRow) {
    state.value = {
      chat: {
        id: snapshotRow.id,
        expires_at: snapshotRow.expires_at,
        bound: snapshotRow.bound,
        waiting_for_join: snapshotRow.waiting_for_join,
        opener_message: snapshotRow.opener,
        short_id: snapshotRow.short_id,
        label: snapshotRow.label,
        doodle_hex: snapshotRow.doodle_hex,
        radius_m: snapshotRow.radius_m,
        location_label: snapshotRow.location_label,
        kind: snapshotRow.kind,
        my_keep: snapshotRow.my_keep,
        their_keep: snapshotRow.their_keep,
        last_activity_at: snapshotRow.last_activity_at,
        peer_name: snapshotRow.peer_name,
      },
      role: snapshotRow.role,
      messages: cached.messages,
      paywall: false,
    };
    return true;
  }

  if (cached.messages.length > 0) {
    state.value = {
      chat: {
        id,
        expires_at: null,
        bound: false,
        waiting_for_join: false,
        opener_message: null,
        short_id: null,
        label: null,
        doodle_hex: null,
        radius_m: null,
        location_label: null,
        kind: "note",
        my_keep: false,
        their_keep: false,
        last_activity_at: cached.messages[cached.messages.length - 1]!.created_at,
      },
      role: "a",
      messages: cached.messages,
      paywall: false,
    };
    return true;
  }

  return false;
}

async function loadChat() {
  const id = chatId.value;
  if (!UUID_RE.test(id) || blockedByEmailGate.value) return;
  loadingChat.value = true;
  try {
    const res = await apiPost<ChatState>("/api/chats/get", {
      chatId: id,
      anonToken: anonToken.value || undefined,
    });
    if (!alive) return;
    const buffered = queuedRealtimeMsgs;
    queuedRealtimeMsgs = [];
    const meta: CachedChatMeta = { ...res.chat, role: res.role };
    const mergedMessages = mergeAndCacheMessages(
      id,
      [...res.messages, ...buffered],
      res.chat.expires_at,
      meta,
    );
    state.value = { ...res, messages: mergedMessages };
    error.value = null;
    errorKind.value = null;
    const latest = mergedMessages[mergedMessages.length - 1]?.created_at ?? res.chat.last_activity_at;
    markChatRead(id, latest);
  } catch (e) {
    if (!alive) return;
    const isOffline =
      !isOnline.value || isNetworkOfflineError(e) || (e instanceof ApiClientError && e.isOffline);
    const isExpired =
      !isOffline &&
      (isExpiredOrMissingError(e) || (e instanceof ApiClientError && e.isExpired));

    if (isExpired) {
      removeCachedChat(id);
      state.value = null;
      errorKind.value = "expired";
      error.value = sanitizeErrorMessage(e, "This conversation has expired or been removed.", {
        expiredMessage: "This conversation has expired or been removed.",
      });
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    } else if (isOffline) {
      if (state.value || hydrateCachedChat(id)) {
        error.value = null;
        errorKind.value = null;
      } else {
        errorKind.value = "offline";
        error.value = "You are currently offline.";
      }
    } else if (!state.value && !hydrateCachedChat(id)) {
      errorKind.value = "error";
      error.value = sanitizeErrorMessage(e, "Could not load chat right now.");
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }
  } finally {
    if (alive) loadingChat.value = false;
  }
}

watch(
  chatId,
  (id) => {
    queuedRealtimeMsgs = [];
    dismissedSync.value = isSyncDismissedForChat(id);
    if (UUID_RE.test(id)) {
      setActiveChat(id);
    } else {
      setActiveChat(null);
    }
  },
  { immediate: true },
);

watch(
  [chatId, deviceReady, anonToken, realtimeActive, blockedByEmailGate],
  ([id, ready, _tok, _rt, gated]) => {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (!UUID_RE.test(id) || !ready || gated) return;
    void loadChat();
    // Only poll when Supabase Realtime is not actively subscribed and device is online
    if (!realtimeActive.value) {
      pollTimer = setInterval(() => {
        if (isOnline.value) void loadChat();
      }, 4_000);
    }
  },
  { immediate: true },
);

watch(isOnline, (online, prev) => {
  if (
    online &&
    prev === false &&
    UUID_RE.test(chatId.value) &&
    deviceReady.value &&
    !blockedByEmailGate.value
  ) {
    void loadChat();
  }
});

async function handleRetryOfflineChat() {
  loadingChat.value = true;
  try {
    const ok = await checkConnection();
    if (ok) {
      await loadChat();
    } else {
      toast.error("Still offline — check your mobile data or Wi-Fi.");
    }
  } finally {
    loadingChat.value = false;
  }
}

watch(
  [chatId, deviceReady, authed, blockedByEmailGate],
  ([id, ready, isAuthed, gated], _prev, onCleanup) => {
    if (!UUID_RE.test(id) || !ready || gated) return;
    const supabase = getSupabaseClient();

    const appendIncoming = (row: Msg | undefined) => {
      if (!row?.id || !row.body) return;
      const normalized: Msg = {
        id: row.id,
        sender_slot: row.sender_slot,
        body: row.body,
        created_at: row.created_at || new Date().toISOString(),
      };
      if (!state.value) {
        queuedRealtimeMsgs.push(normalized);
        return;
      }
      const merged = mergeAndCacheMessages(id, [normalized], state.value.chat.expires_at);
      const joinedNow =
        normalized.sender_slot !== state.value.role ? false : state.value.chat.waiting_for_join;
      state.value = {
        ...state.value,
        chat: { ...state.value.chat, waiting_for_join: joinedNow },
        messages: merged,
      };
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        markChatRead(id, normalized.created_at);
      }
    };

    let channel = supabase
      .channel(chatLiveChannelName(id), { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "message" }, ({ payload }) => {
        appendIncoming(payload as Msg | undefined);
      })
      .on("broadcast", { event: "note_claimed" }, ({ payload }) => {
        const data = payload as NoteClaimedEventPayload | undefined;
        if (!data || data.chatId !== id || !state.value) return;
        state.value = {
          ...state.value,
          chat: { ...state.value.chat, waiting_for_join: Boolean(data.waiting_for_join) },
        };
        void syncChats();
      })
      .on("broadcast", { event: "keep_updated" }, ({ payload }) => {
        const data = payload as ChatKeepEventPayload | undefined;
        if (!data || data.chatId !== id || !state.value) return;
        const role = state.value.role;
        const nextMyKeep = role === "a" ? data.keep_a : data.keep_b;
        const nextTheirKeep = role === "a" ? data.keep_b : data.keep_a;
        state.value = {
          ...state.value,
          chat: {
            ...state.value.chat,
            kind: data.kind,
            my_keep: nextMyKeep,
            their_keep: nextTheirKeep,
            expires_at: data.kind === "contact" ? null : state.value.chat.expires_at,
          },
        };
        if (data.actorSlot !== role) {
          toast.info(
            data.kind === "contact"
              ? "Chat saved permanently as Contact!"
              : "They want to keep this chat — tap Keep to agree.",
          );
        }
      })
      .on("broadcast", { event: "chat_removed" }, () => {
        if (!alive) return;
        removeCachedChat(id);
        state.value = null;
        errorKind.value = "expired";
        error.value = "This conversation was closed or deleted.";
      });

    if (isAuthed) {
      channel = channel.on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `chat_id=eq.${id}`,
        },
        (payload) => {
          appendIncoming(payload.new as Msg | undefined);
        },
      );
    }

    channel.subscribe((status) => {
      const connected = status === "SUBSCRIBED";
      realtimeActive.value = connected;
      if (connected) {
        void loadChat();
      }
    });

    channelRef = channel;

    const handleVisibilitySync = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        markChatRead(id);
        if (isOnline.value) void loadChat();
      }
    };
    window.addEventListener("focus", handleVisibilitySync);
    document.addEventListener("visibilitychange", handleVisibilitySync);

    onCleanup(() => {
      realtimeActive.value = false;
      channelRef = null;
      window.removeEventListener("focus", handleVisibilitySync);
      document.removeEventListener("visibilitychange", handleVisibilitySync);
      void supabase.removeChannel(channel);
    });
  },
  { immediate: true },
);

watch(messagesContainerRef, (el, _prev, onCleanup) => {
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  if (!el || typeof ResizeObserver === "undefined") return;
  resizeObserver = new ResizeObserver(() => {
    if (isInputFocused.value || isKeyboardOpen.value || shouldStickToBottom.value) {
      scrollToBottom("auto");
    }
  });
  resizeObserver.observe(el);
  onCleanup(() => {
    resizeObserver?.disconnect();
    resizeObserver = null;
  });
});

watch(isKeyboardOpen, (open) => {
  if (open && (isInputFocused.value || shouldStickToBottom.value)) {
    if (typeof window !== "undefined" && window.scrollY > 0) {
      window.scrollTo(0, 0);
    }
    scrollToBottom("auto");
  }
});

watch(
  () => state.value?.messages.length,
  (len, prev) => {
    if (!len) return;
    if (!prev) {
      shouldStickToBottom.value = true;
      scrollToBottom("auto");
    } else if (shouldStickToBottom.value || isInputFocused.value) {
      scrollToBottom("smooth");
    }
  },
);

onUnmounted(() => {
  alive = false;
  setActiveChat(null);
  if (pollTimer) clearInterval(pollTimer);
  if (clockTimer) clearInterval(clockTimer);
  if (focusScrollTimer) clearTimeout(focusScrollTimer);
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
});

async function handleSend() {
  if (sending.value || !state.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Reconnect to send replies.");
    return;
  }
  const body = draft.value.trim();
  if (!body) return;
  sending.value = true;
  try {
    const res = await apiPost<{ message?: Msg }>("/api/chats/send", {
      chatId: chatId.value,
      anonToken: anonToken.value || undefined,
      body,
    });
    draft.value = "";

    if (res?.message && state.value) {
      const sentMsg = res.message;
      const merged = mergeAndCacheMessages(
        chatId.value,
        [sentMsg],
        state.value.chat.expires_at,
        { ...state.value.chat, role: state.value.role },
      );
      state.value = { ...state.value, messages: merged };
      markChatRead(chatId.value, sentMsg.created_at);

      if (channelRef) {
        void channelRef.send({
          type: "broadcast",
          event: "message",
          payload: sentMsg,
        });
      }
    } else {
      await loadChat();
    }
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not send message right now."));
  } finally {
    sending.value = false;
  }
}

async function handleKeepToggle() {
  if (!state.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to keep this conversation.");
    return;
  }
  try {
    const res = await apiPost<{
      kind: "note" | "contact";
      my_keep: boolean;
      their_keep: boolean;
    }>("/api/contacts/keep", {
      chatId: chatId.value,
      keep: !state.value.chat.my_keep,
      anonToken: anonToken.value || undefined,
    });
    const nextChat = {
      ...state.value.chat,
      kind: res.kind,
      my_keep: res.my_keep,
      their_keep: res.their_keep,
      expires_at: res.kind === "contact" ? null : state.value.chat.expires_at,
    };
    state.value = { ...state.value, chat: nextChat };
    mergeAndCacheMessages(chatId.value, state.value.messages, nextChat.expires_at, {
      ...nextChat,
      role: state.value.role,
    });
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not update Keep status right now."));
  }
}

async function handleBindAnon() {
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to link this chat.");
    return;
  }
  try {
    await bindCurrentDeviceToAccount();
    await loadChat();
    toast.success("Chat linked to your account");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not link chat right now."));
  }
}

const waitingForJoin = computed(() => state.value?.chat.waiting_for_join ?? false);

const peerLabel = computed(() => {
  const c = state.value?.chat;
  if (!c) return "Chat";
  if (c.peer_name) return c.peer_name;
  if (c.kind === "contact") return `Contact · ${chatId.value.slice(0, 4)}`;
  const cleanLabel = normalizeNoteLabel(c.label);
  if (c.waiting_for_join) {
    return cleanLabel || (c.short_id ? `Note · ${c.short_id.toUpperCase()}` : "Pending Note");
  }
  return c.bound ? cleanLabel || "Matched Note" : `Anonymous #${chatId.value.slice(0, 4)}`;
});

const timerLabel = computed(() =>
  state.value?.chat.kind === "note" && state.value.chat.expires_at
    ? formatCountdown(state.value.chat.expires_at, nowMs.value)
    : null,
);

const headerSubtitle = computed(() => {
  const c = state.value?.chat;
  if (!c) return "";
  if (c.kind === "contact") return realtimeActive.value ? "Kept contact · Live" : "Kept contact";
  if (timerLabel.value) {
    if (waitingForJoin.value) return `Pending · expires in ${timerLabel.value}`;
    return realtimeActive.value
      ? `Expires in ${timerLabel.value} · Live`
      : `Expires in ${timerLabel.value}`;
  }
  return waitingForJoin.value ? "Pending · waiting for scan" : "Active chat";
});

const activePool = computed(() =>
  matchboxState.value.pools.find(
    (p) => p.id === matchboxState.value.presence.pool && p.offer?.active,
  ),
);

function isSecretNoteMessage(m: Msg, idx: number) {
  return (
    idx === 0 &&
    Boolean(state.value?.chat.opener_message) &&
    m.sender_slot === "a" &&
    m.body.trim() === state.value?.chat.opener_message?.trim()
  );
}
</script>

<template>
  <AppShell v-if="error" title="Chat" :back="{ to: '/chats' }" :hide-default-right="true">
    <OfflineFallbackCard
      v-if="errorKind === 'offline'"
      title="You are currently offline"
      description="This conversation hasn't been saved to your device yet. Connect to load messages or browse saved chats below."
      :retrying="loadingChat"
      @retry="handleRetryOfflineChat"
    />

    <div v-else class="surface-card space-y-3 p-8 text-center">
      <p class="text-xs font-semibold uppercase tracking-widest text-primary">
        {{ errorKind === "expired" ? "Note expired" : "Couldn't load chat" }}
      </p>
      <h2 class="font-display text-xl font-bold">{{ error }}</h2>
      <div class="flex flex-wrap justify-center gap-3 pt-1">
        <button
          v-if="errorKind === 'error'"
          type="button"
          class="theme-motion inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
          @click="loadChat"
        >
          Try again
        </button>
        <NuxtLink
          to="/chats"
          class="inline-flex min-h-10 items-center text-sm font-semibold text-primary hover:underline"
        >
          Back to chats →
        </NuxtLink>
      </div>
    </div>
  </AppShell>

  <AppShell v-else-if="!state" title="Chat" :back="{ to: '/chats' }" :hide-default-right="true">
    <div class="flex min-h-[50vh] items-center justify-center text-sm text-muted-foreground">
      Loading chat…
    </div>
  </AppShell>

  <div
    v-else
    class="fixed inset-x-0 flex flex-col overflow-hidden bg-background text-foreground print:static print:h-auto print:overflow-visible"
    :style="chatContainerStyle"
  >
    <!-- 1. Pinned Chat Header -->
    <header class="z-20 shrink-0 border-b border-border bg-background/90 backdrop-blur-md print:hidden">
      <div class="mx-auto flex w-full max-w-4xl items-center gap-3 px-4 pt-3.5 pb-3 pr-16">
        <NuxtLink
          to="/chats"
          class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <ArrowLeft class="size-4" aria-hidden="true" />
          <span class="sr-only sm:not-sr-only">Back</span>
        </NuxtLink>
        <div class="min-w-0 flex-1">
          <h1 class="truncate font-display text-lg font-bold leading-tight text-foreground">
            {{ peerLabel }}
          </h1>
          <p v-if="headerSubtitle" class="truncate text-xs text-muted-foreground">
            {{ headerSubtitle }}
          </p>
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          <button
            v-if="state.chat.kind === 'note' && !waitingForJoin"
            type="button"
            :title="
              state.chat.my_keep
                ? 'Waiting for them — tap to undo'
                : state.chat.their_keep
                  ? 'They want to keep this chat — tap to agree'
                  : 'Keep this chat permanently if both agree'
            "
            :class="
              cn(
                'theme-motion min-h-9 rounded-xl px-2.5 py-1.5 text-xs font-semibold',
                state.chat.my_keep
                  ? 'border border-border bg-secondary text-muted-foreground'
                  : state.chat.their_keep
                    ? 'animate-pulse bg-primary text-primary-foreground'
                    : 'border border-border bg-secondary text-foreground hover:bg-secondary/80',
              )
            "
            @click="handleKeepToggle"
          >
            {{ state.chat.my_keep ? "Keep ✓" : state.chat.their_keep ? "Accept Keep" : "Keep" }}
          </button>

          <button
            v-if="state.chat.kind === 'note' && state.role === 'a' && state.chat.short_id"
            type="button"
            class="grid size-9 place-items-center rounded-xl border border-border bg-secondary text-muted-foreground hover:text-foreground"
            :title="state.chat.doodle_hex ? 'Show DropCode & QR' : 'Show Note QR'"
            :aria-label="state.chat.doodle_hex ? 'Show DropCode & QR' : 'Show Note QR'"
            @click="slipModalOpen = true"
          >
            <PenTool v-if="state.chat.doodle_hex" class="size-4" aria-hidden="true" />
            <QrCode v-else class="size-4" aria-hidden="true" />
          </button>

          <SafetyButton compact @click="safetyOpen = true" />
        </div>
      </div>
    </header>

    <!-- 2. Dynamic Scrollable Message Container -->
    <div
      ref="messagesContainerRef"
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain print:overflow-visible"
      @scroll.passive="handleMessagesScroll"
    >
      <div class="mx-auto w-full max-w-4xl space-y-4 px-4 py-4">
        <div
          v-if="!isOnline"
          class="surface-card flex items-center justify-between gap-3 border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-foreground"
        >
          <div class="flex items-center gap-2">
            <WifiOff class="size-3.5 shrink-0 text-amber-500" aria-hidden="true" />
            <span>Offline — viewing saved messages. Reconnect to send replies.</span>
          </div>
          <button
            type="button"
            class="theme-motion min-h-9 shrink-0 rounded-lg border border-border bg-background px-3 text-[11px] font-semibold text-foreground"
            @click="handleRetryOfflineChat"
          >
            Retry
          </button>
        </div>

        <div v-if="state.chat.radius_m" class="flex flex-wrap items-center gap-2">
          <span class="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
            <MapPin class="size-3 text-primary" aria-hidden="true" />
            <span>
              {{ state.chat.location_label ? `${state.chat.location_label} · ` : "" }}
              {{
                state.chat.radius_m >= 1000
                  ? `${state.chat.radius_m / 1000} km`
                  : `${state.chat.radius_m} m`
              }}
            </span>
          </span>
        </div>

        <div
          v-if="waitingForJoin"
          class="surface-card space-y-3 border-amber-500/30 bg-amber-500/5 p-4 text-xs"
        >
          <div class="flex items-center gap-2 font-semibold text-amber-500 dark:text-amber-400">
            <Clock class="size-4 shrink-0" aria-hidden="true" />
            <span>Pending Note · Waiting for the other party to join</span>
          </div>
          <p class="leading-relaxed text-muted-foreground">
            {{
              doodleBitmap
                ? "Hand out your physical DropCode or show it below. As soon as someone scans it, they join this chat automatically."
                : "Show the QR code or share the link. As soon as someone scans it, they join this chat automatically."
            }}
          </p>
          <div v-if="doodleBitmap" class="py-1">
            <DrawCodeSlipFrame :bitmap="doodleBitmap" class="max-w-[180px]" />
          </div>
          <div v-if="state.chat.short_id" class="flex flex-wrap items-center gap-3">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
              @click="slipModalOpen = true"
            >
              <PenTool v-if="doodleBitmap" class="size-3.5" aria-hidden="true" />
              <QrCode v-else class="size-3.5" aria-hidden="true" />
              <span>
                {{ doodleBitmap ? "Expand DropCode / QR" : "Show shareable QR & link" }}
              </span>
            </button>
            <button
              v-if="state.role === 'a'"
              type="button"
              class="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
              @click="openEditNoteModal"
            >
              <Pencil class="size-3.5" aria-hidden="true" />
              <span>Edit Secret Note</span>
            </button>
          </div>
        </div>

        <MatchOfferBanner
          v-if="activePool && !waitingForJoin"
          :pool="activePool"
          :context-id="chatId"
        />

        <div class="space-y-2.5">
          <p
            v-if="state.messages.length === 0"
            class="py-10 text-center text-xs text-muted-foreground"
          >
            {{
              waitingForJoin
                ? "Leave a message now or wait until they scan and join."
                : "No messages yet. Say hello."
            }}
          </p>
          <div
            v-for="(m, idx) in state.messages"
            :key="m.id"
            :class="
              cn(
                'max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm',
                m.sender_slot === state.role
                  ? 'ml-auto rounded-br-md bg-primary font-medium text-primary-foreground'
                  : 'rounded-bl-md border border-border bg-card text-card-foreground',
              )
            "
          >
            <span
              v-if="isSecretNoteMessage(m, idx)"
              :class="
                cn(
                  'mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider',
                  m.sender_slot === state.role ? 'text-primary-foreground/80' : 'text-primary',
                )
              "
            >
              <span class="inline-flex items-center gap-1">
                <Lock class="size-2.5" aria-hidden="true" />
                <span>Secret note</span>
              </span>
              <button
                v-if="state.role === 'a'"
                type="button"
                class="ml-2 opacity-80 hover:opacity-100"
                title="Edit secret note"
                @click="openEditNoteModal"
              >
                <Pencil class="size-3" aria-hidden="true" />
              </button>
            </span>
            <p class="text-pretty leading-relaxed">{{ m.body }}</p>
            <span
              :class="
                cn(
                  'mt-1 block text-[10px] tabular-nums',
                  m.sender_slot === state.role ? 'text-primary-foreground/70' : 'text-muted-foreground',
                )
              "
            >
              {{ clockTime(new Date(m.created_at).getTime()) }}
            </span>
          </div>
        </div>

        <div
          v-if="state.suggestSync && !dismissedSync"
          class="surface-card flex items-center justify-between gap-3 px-4 py-3"
        >
          <span class="text-xs text-muted-foreground">
            {{ authed ? "Link this chat to your email account?" : "Access this chat on other devices?" }}
          </span>
          <div class="flex shrink-0 items-center gap-2">
            <button
              v-if="authed"
              type="button"
              class="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
              @click="handleBindAnon"
            >
              Link
            </button>
            <button
              v-else
              type="button"
              class="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
              @click="navigateTo({ path: '/auth', query: { next: `/chat/${chatId}` } })"
            >
              Sign in
            </button>
            <button
              type="button"
              class="text-xs text-muted-foreground hover:text-foreground"
              @click="dismissSyncBanner"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 3. Docked Message Composer -->
    <form
      :class="
        cn(
          'z-20 shrink-0 border-t border-border/60 bg-background/95 px-4 pt-2 backdrop-blur-xl print:hidden',
          isKeyboardOpen
            ? 'pb-[max(0.5rem,env(safe-area-inset-bottom))]'
            : 'pb-[calc(max(0.65rem,env(safe-area-inset-bottom))+4.5rem)] md:pb-24',
        )
      "
      @submit.prevent="handleSend"
    >
      <div class="surface-card mx-auto flex max-w-md items-center gap-2 bg-card/95 p-1.5 shadow-soft">
        <input
          ref="inputRef"
          v-model="draft"
          type="text"
          maxlength="500"
          enterkeyhint="send"
          :disabled="!isOnline"
          :placeholder="isOnline ? 'Write a message…' : 'Offline — reconnect to reply'"
          class="min-w-0 flex-1 border-0 bg-transparent px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-60 sm:text-sm"
          @focus="handleInputFocus"
          @blur="handleInputBlur"
        />
        <button
          type="submit"
          :disabled="!isOnline || sending || !draft.trim()"
          class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-opacity disabled:opacity-40"
          aria-label="Send"
          @mousedown.prevent
        >
          <ArrowUp class="size-4" :stroke-width="3" />
        </button>
      </div>
    </form>

    <SafetySheet
      :open="safetyOpen"
      :target-id="chatId"
      target-kind="thread"
      :target-label="peerLabel"
      @close="safetyOpen = false"
      @blocked="
        removeCachedChat(chatId);
        navigateTo('/chats');
      "
    />

    <SparkCodeModal
      v-if="state.chat.short_id"
      :open="slipModalOpen"
      :short-id="state.chat.short_id"
      :doodle-hex="state.chat.doodle_hex"
      :title="normalizeNoteLabel(state.chat.label)"
      :message="state.chat.opener_message"
      @close="slipModalOpen = false"
    />

    <BaseModal
      :open="isEditingNote"
      label="Edit Secret Note"
      variant="dialog"
      panel-class="max-w-md p-5 space-y-4"
      @close="isEditingNote = false"
    >
      <div class="space-y-1">
        <h3 class="font-display text-base font-bold text-foreground">Edit Secret Note</h3>
        <p class="text-xs text-muted-foreground">
          Update the secret note revealed when someone unlocks this Note.
        </p>
      </div>
      <div class="space-y-1.5">
        <textarea
          v-model="editNoteDraft"
          rows="4"
          maxlength="280"
          placeholder="Write your secret note…"
          class="w-full resize-none rounded-xl border border-border bg-background p-3 text-base text-foreground outline-none focus:border-primary placeholder:text-muted-foreground/60 sm:text-sm"
        />
        <div class="flex justify-between text-[11px] text-muted-foreground tabular-nums">
          <span>Max 280 characters</span>
          <span>{{ editNoteDraft.length }}/280</span>
        </div>
      </div>
      <div class="flex justify-end gap-2 pt-2 border-t border-border">
        <button
          type="button"
          class="rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          @click="isEditingNote = false"
        >
          Cancel
        </button>
        <button
          type="button"
          :disabled="!editNoteDraft.trim() || savingNote"
          class="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
          @click="handleSaveEditedNote"
        >
          {{ savingNote ? "Saving…" : "Save Note" }}
        </button>
      </div>
    </BaseModal>
  </div>
</template>
