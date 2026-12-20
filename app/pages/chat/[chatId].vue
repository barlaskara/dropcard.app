<script setup lang="ts">
import { ref, computed, watch, nextTick, onUnmounted } from "vue";
import {
  ArrowUp,
  Check,
  Clock,
  Lock,
  LogOut,
  MapPin,
  MoreVertical,
  Pencil,
  PenTool,
  QrCode,
  WifiOff,
  X,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import {
  DEFAULT_CHAT_RETENTION_CONFIG,
  validateTextNoLinks,
  type ChatGetOutput,
  type ChatRetentionConfig,
} from "@dropnote/contracts";
import AppShell from "~/components/matchbox/AppShell.vue";
import BackButton from "~/components/matchbox/BackButton.vue";
import MatchOfferBanner from "~/components/matchbox/MatchOfferBanner.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import ChatMessageBubble from "~/components/chat/ChatMessageBubble.vue";
import ChatOutboxBubble from "~/components/chat/ChatOutboxBubble.vue";
import ChatRoomModals from "~/components/chat/ChatRoomModals.vue";
import DrawCodeSlipFrame from "~/components/drawcode/DrawCodeSlipFrame.vue";
import { apiClient } from "~/adapters/web/apiClient";
import { useChatRealtime } from "~/features/chats/useChatRealtime";
import { useChatScroll } from "~/features/chats/useChatScroll";
import {
  mergeAndCacheMessages,
  mergeMessages,
  readCachedChat,
  readCachedChatAsync,
  readCachedChatsSnapshot,
  removeCachedChat,
  type CachedChatMessage,
  type CachedChatMeta,
} from "~/utils/chat-cache";
import {
  ApiClientError,
  getErrorStatusCode,
  isExpiredOrMissingError,
  isNetworkOfflineError,
  isSessionExpiredError,
  sanitizeErrorMessage,
} from "~/utils/sanitize-error";
import { useAnonToken } from "~/composables/useAnonToken";
import { refreshAuthSession, useAuthed } from "~/composables/useAuthed";
import { bindCurrentDeviceToAccount, useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useMatchbox } from "~/composables/useMatchbox";
import { useNotifications, type ChatSummaryRow } from "~/composables/useNotifications";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import { hexToBytes } from "@dropnote/vision-core";
import { normalizeNoteLabel } from "@dropnote/contracts";
import { cn } from "~~/shared/utils";

useSeoMeta({
  title: "Chat — DropNote",
  robots: "noindex",
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Msg = CachedChatMessage;
type ChatState = ChatGetOutput;
type OutboxMessage = {
  clientId: string;
  body: string;
  created_at: string;
  status: "sending" | "failed";
  error?: string;
};

const runtimeConfig = useRuntimeConfig();
const retention = computed<ChatRetentionConfig>(() => {
  const cfg = runtimeConfig.public?.chatRetention as Partial<ChatRetentionConfig> | undefined;
  return {
    pendingNoteArchiveDays:
      cfg?.pendingNoteArchiveDays ?? DEFAULT_CHAT_RETENTION_CONFIG.pendingNoteArchiveDays,
    pendingNoteDeleteDays:
      cfg?.pendingNoteDeleteDays ?? DEFAULT_CHAT_RETENTION_CONFIG.pendingNoteDeleteDays,
    anonUserInactivityDeleteDays:
      cfg?.anonUserInactivityDeleteDays ??
      DEFAULT_CHAT_RETENTION_CONFIG.anonUserInactivityDeleteDays,
  };
});

const route = useRoute();
const chatId = computed(() => String(route.params.chatId || ""));

const { state: matchboxState } = useMatchbox();
const anonToken = useAnonToken();
const { authed } = useAuthed();
const isOnline = useOnlineStatus();
const { ready: deviceReady } = useDeviceIdentity();
const { setActiveChat, markChatRead, syncChats } = useNotifications();

const SYNC_DISMISSED_KEY = "matchbox.sync_dismissed_chats.v1";
const CHAT_DRAFT_SESSION_PREFIX = "dn_chat_draft:";

function extractApiErrorCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { data?: Record<string, unknown> };
  const nested = e.data?.data as Record<string, unknown> | undefined;
  if (typeof nested?.code === "string") return nested.code;
  if (typeof e.data?.code === "string") return e.data.code;
  return null;
}

function saveSessionDraft(id: string, text: string): void {
  if (typeof window === "undefined" || !id) return;
  try {
    if (text.trim()) {
      window.sessionStorage.setItem(`${CHAT_DRAFT_SESSION_PREFIX}${id}`, text);
    } else {
      window.sessionStorage.removeItem(`${CHAT_DRAFT_SESSION_PREFIX}${id}`);
    }
  } catch {
    // ignore storage errors
  }
}

function readSessionDraft(id: string): string {
  if (typeof window === "undefined" || !id) return "";
  try {
    return window.sessionStorage.getItem(`${CHAT_DRAFT_SESSION_PREFIX}${id}`) ?? "";
  } catch {
    return "";
  }
}

function clearSessionDraft(id: string): void {
  if (typeof window === "undefined" || !id) return;
  try {
    window.sessionStorage.removeItem(`${CHAT_DRAFT_SESSION_PREFIX}${id}`);
  } catch {
    // ignore storage errors
  }
}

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
const hydratingFromIdb = ref(false);
const serverLoadedForChat = ref(false);
const hasMoreMessages = ref(false);
const loadingOlder = ref(false);
const draft = ref("");
const outbox = ref<OutboxMessage[]>([]);
const dismissedSync = ref(false);
const optionsOpen = ref(false);
const togglingArchive = ref(false);
const selectedMessageId = ref<string | null>(null);
const safetyOpen = ref(false);
const leaveOpen = ref(false);
const leavingChat = ref(false);
const stepUpRequired = ref(false);
const slipModalOpen = ref(false);
const isEditingNote = ref(false);
const editNoteDraft = ref("");
const savingNote = ref(false);
const isRenamingChat = ref(false);
const renameChatDraft = ref("");
const savingRename = ref(false);
const editingMessage = ref<Msg | null>(null);
const preEditDraft = ref("");
const savingMessageEdit = ref(false);
const confirmDeleteMessage = ref<Msg | null>(null);
const deletingMessage = ref(false);

function openRenameChatModal() {
  renameChatDraft.value = state.value?.chat.custom_title ?? "";
  isRenamingChat.value = true;
}

async function handleSaveRenameChat() {
  if (!state.value || savingRename.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to rename this chat.");
    return;
  }
  const trimmed = renameChatDraft.value.trim();
  if (trimmed) {
    const linkCheck = validateTextNoLinks(trimmed);
    if (!linkCheck.ok) {
      toast.error(linkCheck.message);
      return;
    }
  }
  savingRename.value = true;
  try {
    const res = await apiClient.chats.rename({
      chatId: chatId.value,
      title: trimmed || null,
      anonToken: anonToken.value || undefined,
    });
    const nextChat = {
      ...state.value.chat,
      custom_title: res.custom_title,
    };
    state.value = { ...state.value, chat: nextChat };
    mergeAndCacheMessages(chatId.value, state.value.messages, nextChat.expires_at, {
      ...nextChat,
      role: state.value.role,
    });
    isRenamingChat.value = false;
    void syncChats();
    toast.success(res.custom_title ? "Title updated" : "Restored default title");
  } catch (err: unknown) {
    toast.error(sanitizeErrorMessage(err, "Failed to update title."));
  } finally {
    savingRename.value = false;
  }
}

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
  const linkCheck = validateTextNoLinks(trimmed);
  if (!linkCheck.ok) {
    toast.error(linkCheck.message);
    return;
  }
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to update your secret note.");
    return;
  }
  savingNote.value = true;
  try {
    const res = await apiClient.notes.update({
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

const latestMessageKey = computed<string | null>(() => {
  const lastOutbox = outbox.value[outbox.value.length - 1];
  if (lastOutbox) return `outbox:${lastOutbox.clientId}`;
  const msgs = state.value?.messages;
  const lastMsg = msgs?.[msgs.length - 1];
  if (lastMsg) return `msg:${lastMsg.id}`;
  return null;
});

const {
  isKeyboardOpen,
  messagesContainerRef,
  inputRef,
  chatContainerStyle,
  handleMessagesScroll,
  handleInputFocus,
  handleInputBlur,
} = useChatScroll({
  chatId,
  messageCount: computed(() => (state.value?.messages.length ?? 0) + outbox.value.length),
  latestMessageKey,
  isPrepending: loadingOlder,
});

function syncComposerHeight() {
  if (typeof window === "undefined") return;
  const el = inputRef.value;
  if (!el || !(el instanceof HTMLTextAreaElement)) return;
  if (
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("field-sizing", "content")
  ) {
    return;
  }
  el.style.height = "auto";
  const cs = window.getComputedStyle(el);
  const lineHeight = Number.parseFloat(cs.lineHeight) || 22;
  const padY =
    (Number.parseFloat(cs.paddingTop) || 0) + (Number.parseFloat(cs.paddingBottom) || 0);
  const maxHeight = Math.round(lineHeight * 8.5 + padY);
  const nextHeight = Math.min(el.scrollHeight, maxHeight);
  el.style.height = `${nextHeight}px`;
  el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
}

watch(
  [draft, inputRef],
  () => {
    void nextTick(() => syncComposerHeight());
  },
  { immediate: true },
);

let queuedRealtimeMsgs: Msg[] = [];
let inFlightLoad: { chatId: string; promise: Promise<string | null> } | null = null;
let alive = true;

const doodleBitmap = computed(() => {
  const hex = state.value?.chat.doodle_hex;
  if (!hex) return null;
  try {
    return hexToBytes(hex);
  } catch {
    return null;
  }
});

function applyCachedChatRecord(
  id: string,
  cached: {
    meta: CachedChatMeta | null;
    messages: CachedChatMessage[];
    hasMore: boolean;
    expired: boolean;
  },
): boolean {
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
        frozen: cached.meta.frozen ?? false,
        peer_left: cached.meta.peer_left ?? false,
        peer_deleted: cached.meta.peer_deleted ?? false,
        custom_title: cached.meta.custom_title ?? null,
        archived: cached.meta.archived ?? false,
        auto_archived: cached.meta.auto_archived ?? false,
        archived_at: cached.meta.archived_at ?? null,
        auto_delete_at: cached.meta.auto_delete_at ?? null,
        anon_replies_used: 0,
        anon_replies_limit: null,
      },
      role: cached.meta.role,
      messages: cached.messages,
      hasMore: cached.hasMore,
      paywall: false,
    };
    hasMoreMessages.value = cached.hasMore;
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
        frozen: snapshotRow.frozen ?? false,
        peer_left: snapshotRow.peer_left ?? false,
        peer_deleted: snapshotRow.peer_deleted ?? false,
        custom_title: snapshotRow.custom_title ?? null,
        archived: snapshotRow.archived ?? false,
        auto_archived: snapshotRow.auto_archived ?? false,
        archived_at: snapshotRow.archived_at ?? null,
        auto_delete_at: snapshotRow.auto_delete_at ?? null,
        anon_replies_used: 0,
        anon_replies_limit: null,
      },
      role: snapshotRow.role,
      messages: cached.messages,
      hasMore: cached.hasMore,
      paywall: false,
    };
    hasMoreMessages.value = cached.hasMore;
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
        frozen: false,
        peer_left: false,
        custom_title: null,
        archived: false,
        auto_archived: false,
        archived_at: null,
        auto_delete_at: null,
        anon_replies_used: 0,
        anon_replies_limit: null,
      },
      role: "a",
      messages: cached.messages,
      hasMore: cached.hasMore,
      paywall: false,
    };
    hasMoreMessages.value = cached.hasMore;
    return true;
  }

  return false;
}

function hydrateCachedChat(id: string): boolean {
  const cached = readCachedChat(id);
  applyCachedChatRecord(id, cached);
  return Boolean(cached.meta || cached.messages.length > 0);
}

async function hydrateCachedChatAsync(id: string): Promise<void> {
  hydratingFromIdb.value = true;
  try {
    const cached = await readCachedChatAsync(id).catch(() => null);
    if (!alive || !cached || chatId.value !== id || serverLoadedForChat.value) return;
    if (cached.meta || cached.messages.length > 0) {
      const existingMessages = state.value?.messages ?? [];
      const mergedMessages =
        existingMessages.length > 0
          ? mergeMessages(cached.messages, existingMessages)
          : cached.messages;
      applyCachedChatRecord(id, { ...cached, messages: mergedMessages });
    }
  } finally {
    if (chatId.value === id) hydratingFromIdb.value = false;
  }
}

function computeLatestCursorIso(messages: Msg[]): string | null {
  let latest: string | null = null;
  for (const m of messages) {
    if (m.id.startsWith("opener-")) continue;
    const iso = m.updated_at || m.deleted_at || m.edited_at || m.created_at;
    if (iso && (!latest || iso > latest)) {
      latest = iso;
    }
  }
  return latest;
}

async function loadChat(): Promise<string | null> {
  const id = chatId.value;
  if (!UUID_RE.test(id)) return null;
  if (inFlightLoad && inFlightLoad.chatId === id) {
    return inFlightLoad.promise;
  }

  loadingChat.value = true;
  let loadEntry: { chatId: string; promise: Promise<string | null> } | null = null;
  const promise = (async (): Promise<string | null> => {
    try {
      const res = await apiClient.chats.get({
        chatId: id,
        anonToken: anonToken.value || undefined,
        limit: 100,
      });
      if (!alive || chatId.value !== id) return null;
      const buffered = queuedRealtimeMsgs;
      queuedRealtimeMsgs = [];
      const meta: CachedChatMeta = { ...res.chat, role: res.role };
      const mergedMessages = mergeAndCacheMessages(
        id,
        [...res.messages, ...buffered],
        res.chat.expires_at,
        meta,
        { hasMore: res.hasMore },
      );
      state.value = { ...res, messages: mergedMessages };
      serverLoadedForChat.value = true;
      hasMoreMessages.value = res.hasMore;
      if (res.chat.anon_replies_limit !== null) {
        stepUpRequired.value = res.chat.anon_replies_used >= res.chat.anon_replies_limit;
      } else {
        stepUpRequired.value = false;
      }
      error.value = null;
      errorKind.value = null;
      const latest =
        mergedMessages[mergedMessages.length - 1]?.created_at ?? res.chat.last_activity_at;
      markChatRead(id, latest);
      return computeLatestCursorIso(mergedMessages);
    } catch (e) {
      if (!alive || chatId.value !== id) return null;
      const status = getErrorStatusCode(e);
      const isOffline =
        !isOnline.value || isNetworkOfflineError(e) || (e instanceof ApiClientError && e.isOffline);
      const isSessionExpired =
        !isOffline &&
        (status === 401 ||
          isSessionExpiredError(e) ||
          (e instanceof ApiClientError && e.isSessionExpired));
      const isExpired =
        !isOffline &&
        !isSessionExpired &&
        status !== 403 &&
        (isExpiredOrMissingError(e) || (e instanceof ApiClientError && e.isExpired));

      if (isSessionExpired) {
        void refreshAuthSession(false).catch(() => {});
        if (!state.value && !hydrateCachedChat(id)) {
          errorKind.value = "error";
          error.value = sanitizeErrorMessage(e, "Your session has expired. Please sign in again.");
        }
      } else if (status === 403) {
        removeCachedChat(id);
        state.value = null;
        errorKind.value = "error";
        error.value = sanitizeErrorMessage(e, "You don't have access to this conversation.");
      } else if (isExpired) {
        removeCachedChat(id);
        state.value = null;
        errorKind.value = "expired";
        error.value = sanitizeErrorMessage(e, "This conversation has expired or been removed.", {
          expiredMessage: "This conversation has expired or been removed.",
        });
      } else if (isOffline) {
        if (!state.value || state.value.messages.length === 0) {
          await hydrateCachedChatAsync(id);
        }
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
      }
      return null;
    } finally {
      if (inFlightLoad === loadEntry) inFlightLoad = null;
      if (alive) loadingChat.value = false;
    }
  })();

  loadEntry = { chatId: id, promise };
  inFlightLoad = loadEntry;
  return promise;
}

async function loadOlderMessages() {
  if (!state.value || !hasMoreMessages.value || loadingOlder.value || !isOnline.value) return;
  const oldestReal = state.value.messages.find((m) => !m.id.startsWith("opener-"));
  if (!oldestReal) {
    hasMoreMessages.value = false;
    return;
  }

  const targetChatId = chatId.value;
  const container = messagesContainerRef.value;
  const prevScrollHeight = container?.scrollHeight ?? 0;
  const prevScrollTop = container?.scrollTop ?? 0;
  loadingOlder.value = true;
  try {
    const res = await apiClient.chats.get({
      chatId: targetChatId,
      anonToken: anonToken.value || undefined,
      limit: 100,
      before: oldestReal.created_at,
    });
    if (!alive || chatId.value !== targetChatId || !state.value) return;
    const merged = mergeAndCacheMessages(
      targetChatId,
      res.messages,
      state.value.chat.expires_at,
      { ...state.value.chat, role: state.value.role },
      { hasMore: res.hasMore },
    );
    hasMoreMessages.value = res.hasMore;
    state.value = { ...state.value, messages: merged, hasMore: res.hasMore };
    await nextTick();
    if (container) {
      container.scrollTop = container.scrollHeight - prevScrollHeight + prevScrollTop;
      handleMessagesScroll();
    }
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load older messages."));
  } finally {
    if (alive) loadingOlder.value = false;
  }
}

watch(
  chatId,
  (id) => {
    queuedRealtimeMsgs = [];
    outbox.value = [];
    state.value = null;
    hydratingFromIdb.value = false;
    serverLoadedForChat.value = false;
    hasMoreMessages.value = false;
    loadingOlder.value = false;
    stepUpRequired.value = false;
    editingMessage.value = null;
    preEditDraft.value = "";
    confirmDeleteMessage.value = null;
    dismissedSync.value = isSyncDismissedForChat(id);
    if (!draft.value) {
      const savedDraft = readSessionDraft(id);
      if (savedDraft) draft.value = savedDraft;
    }
    if (UUID_RE.test(id)) {
      setActiveChat(id);
      const hasHotRecord = hydrateCachedChat(id);
      if (!hasHotRecord) {
        void hydrateCachedChatAsync(id);
      }
    } else {
      setActiveChat(null);
    }
  },
  { immediate: true },
);

const { realtimeActive, seedCursor } = useChatRealtime({
  chatId,
  deviceReady,
  isOnline,
  onSubscribedLoad: loadChat,
  onIncomingMessage: (normalized) => {
    if (!state.value) {
      queuedRealtimeMsgs.push(normalized);
      return;
    }
    if (normalized.sender_slot === state.value.role) {
      const pendingIdx = outbox.value.findIndex(
        (m) => m.status === "sending" && m.body === normalized.body,
      );
      if (pendingIdx !== -1) {
        outbox.value = outbox.value.filter((_, idx) => idx !== pendingIdx);
      }
    }
    const id = chatId.value;
    const merged = mergeAndCacheMessages(id, [normalized], state.value.chat.expires_at);
    const joinedNow =
      normalized.sender_slot !== state.value.role ? false : state.value.chat.waiting_for_join;
    state.value = {
      ...state.value,
      chat: {
        ...state.value.chat,
        waiting_for_join: joinedNow,
        archived: false,
        auto_archived: false,
        archived_at: null,
      },
      messages: merged,
    };
    if (normalized.deleted_at && editingMessage.value?.id === normalized.id) {
      cancelEditMessage();
    }
    if (
      !normalized.deleted_at &&
      (typeof document === "undefined" || document.visibilityState === "visible")
    ) {
      markChatRead(id, normalized.created_at);
    }
  },
  onNoteClaimed: (data) => {
    if (!state.value) return;
    const nextChat = {
      ...state.value.chat,
      waiting_for_join: Boolean(data.waiting_for_join),
      archived: false,
      auto_archived: false,
      archived_at: null,
      ...(data.expires_at !== undefined ? { expires_at: data.expires_at } : {}),
    };
    state.value = {
      ...state.value,
      chat: nextChat,
    };
    mergeAndCacheMessages(chatId.value, state.value.messages, nextChat.expires_at, {
      ...nextChat,
      role: state.value.role,
    });
    void syncChats();
  },
  onKeepUpdated: (data) => {
    if (!state.value) return;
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
        expires_at: null,
        ...(nextMyKeep ? { archived: false, auto_archived: false, archived_at: null, auto_delete_at: null } : {}),
      },
    };
    if (data.actorSlot !== role) {
      toast.info(
        data.kind === "contact"
          ? "Saved as Contact — exempt from auto-archive & auto-delete!"
          : "They want to keep this chat — tap Keep to agree.",
      );
    }
  },
  onPeerLeft: () => {
    if (!state.value || state.value.chat.peer_left) return;
    const nextChat = { ...state.value.chat, peer_left: true };
    state.value = { ...state.value, chat: nextChat };
    mergeAndCacheMessages(chatId.value, state.value.messages, nextChat.expires_at, {
      ...nextChat,
      role: state.value.role,
    });
    void syncChats();
    toast.info("The other person left this conversation.");
  },
  onTitleUpdated: (title) => {
    if (!state.value) return;
    const nextChat = { ...state.value.chat, custom_title: title };
    state.value = { ...state.value, chat: nextChat };
    mergeAndCacheMessages(chatId.value, state.value.messages, nextChat.expires_at, {
      ...nextChat,
      role: state.value.role,
    });
  },
  onArchiveUpdated: (archiveState) => {
    if (!state.value) return;
    const nextChat = { ...state.value.chat, ...archiveState };
    state.value = { ...state.value, chat: nextChat };
    mergeAndCacheMessages(chatId.value, state.value.messages, nextChat.expires_at, {
      ...nextChat,
      role: state.value.role,
    });
  },
  onChatRemoved: () => {
    if (!alive) return;
    removeCachedChat(chatId.value);
    state.value = null;
    errorKind.value = "expired";
    error.value = "This conversation was closed or deleted.";
  },
  onWindowFocusSync: () => {
    markChatRead(chatId.value);
  },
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

onUnmounted(() => {
  alive = false;
  setActiveChat(null);
});

async function deliverOutboxItem(targetChatId: string, clientId: string) {
  const target = outbox.value.find((m) => m.clientId === clientId);
  if (!target) return;
  outbox.value = outbox.value.map((m) =>
    m.clientId === clientId ? { ...m, status: "sending", error: undefined } : m,
  );

  try {
    const res = await apiClient.chats.send({
      chatId: targetChatId,
      anonToken: anonToken.value || undefined,
      body: target.body,
    });
    if (!alive || chatId.value !== targetChatId) return;

    outbox.value = outbox.value.filter((m) => m.clientId !== clientId);
    clearSessionDraft(targetChatId);
    if (res?.message && state.value) {
      const sentMsg = res.message;
      const merged = mergeAndCacheMessages(
        targetChatId,
        [sentMsg],
        state.value.chat.expires_at,
        { ...state.value.chat, role: state.value.role },
      );
      const nextUsed =
        state.value.role === "b" && state.value.chat.anon_replies_limit !== null
          ? state.value.chat.anon_replies_used + 1
          : state.value.chat.anon_replies_used;
      state.value = {
        ...state.value,
        chat: {
          ...state.value.chat,
          archived: false,
          auto_archived: false,
          archived_at: null,
          anon_replies_used: nextUsed,
        },
        messages: merged,
      };
      if (
        state.value.chat.anon_replies_limit !== null &&
        nextUsed >= state.value.chat.anon_replies_limit
      ) {
        stepUpRequired.value = true;
      }
      markChatRead(targetChatId, sentMsg.created_at);
      seedCursor(sentMsg.updated_at || sentMsg.created_at);
    } else {
      await loadChat();
    }
  } catch (e) {
    if (!alive || chatId.value !== targetChatId) return;
    if (extractApiErrorCode(e) === "STEP_UP_VERIFICATION_REQUIRED") {
      saveSessionDraft(targetChatId, target.body);
      draft.value = target.body;
      outbox.value = outbox.value.filter((m) => m.clientId !== clientId);
      stepUpRequired.value = true;
      toast.info("Verify your email or Passkey to send more replies.");
      return;
    }
    const errMsg = sanitizeErrorMessage(e, "Could not send message right now.", {
      offlineMessage: "Offline — tap retry when reconnected.",
    });
    outbox.value = outbox.value.map((m) =>
      m.clientId === clientId ? { ...m, status: "failed", error: errMsg } : m,
    );
  }
}

function handleSend() {
  if (!state.value || state.value.chat.frozen || state.value.chat.peer_left) return;
  const body = draft.value.trim();
  if (!body) return;
  const linkCheck = validateTextNoLinks(body);
  if (!linkCheck.ok) {
    toast.error(linkCheck.message);
    return;
  }
  if (
    state.value.chat.anon_replies_limit !== null &&
    state.value.chat.anon_replies_used >= state.value.chat.anon_replies_limit
  ) {
    saveSessionDraft(chatId.value, body);
    stepUpRequired.value = true;
    toast.info("You reached 4 free replies — sign in to continue this chat.");
    return;
  }
  if (!isOnline.value) {
    toast.error("You are currently offline. Reconnect to send replies.");
    return;
  }

  const targetChatId = chatId.value;
  const item: OutboxMessage = {
    clientId: `outbox-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    body,
    created_at: new Date().toISOString(),
    status: "sending",
  };
  draft.value = "";
  outbox.value = [...outbox.value, item];
  void deliverOutboxItem(targetChatId, item.clientId);
}

function canMutateMessage(m: Msg): boolean {
  if (!state.value) return false;
  if (m.sender_slot !== state.value.role) return false;
  if (m.deleted_at) return false;
  if (m.id.startsWith("opener-")) return false;
  if (state.value.chat.frozen || state.value.chat.peer_left) {
    return false;
  }
  return true;
}

function toggleMessageActions(m: Msg) {
  if (!canMutateMessage(m)) {
    selectedMessageId.value = null;
    return;
  }
  selectedMessageId.value = selectedMessageId.value === m.id ? null : m.id;
}

async function handleToggleArchiveChat() {
  if (!state.value || togglingArchive.value) return;
  optionsOpen.value = false;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to update archive status.");
    return;
  }
  const nextArchive = !state.value.chat.archived;
  togglingArchive.value = true;
  try {
    const res = await apiClient.chats.archive({
      chatIds: [chatId.value],
      archived: nextArchive,
      anonToken: anonToken.value || undefined,
    });
    if (res.updatedIds.includes(chatId.value)) {
      const nowIso = new Date().toISOString();
      const nextChat = {
        ...state.value.chat,
        archived: nextArchive,
        auto_archived: false,
        archived_at: nextArchive ? nowIso : null,
        ...(!nextArchive && state.value.chat.kind !== "contact" && !state.value.chat.my_keep
          ? { auto_delete_at: new Date(Date.now() + 30 * 86_400_000).toISOString() }
          : {}),
      };
      state.value = { ...state.value, chat: nextChat };
      mergeAndCacheMessages(chatId.value, state.value.messages, nextChat.expires_at, {
        ...nextChat,
        role: state.value.role,
      });
      void syncChats();
      toast.success(nextArchive ? "Chat archived" : "Restored from archive");
    }
  } catch (err) {
    toast.error(sanitizeErrorMessage(err, "Could not update archive status."));
  } finally {
    togglingArchive.value = false;
  }
}

function startEditMessage(m: Msg) {
  if (!canMutateMessage(m)) return;
  if (!editingMessage.value) {
    preEditDraft.value = draft.value;
  }
  editingMessage.value = m;
  draft.value = m.body;
  void nextTick(() => {
    syncComposerHeight();
    inputRef.value?.focus();
  });
}

function cancelEditMessage() {
  editingMessage.value = null;
  draft.value = preEditDraft.value;
  preEditDraft.value = "";
  void nextTick(() => syncComposerHeight());
}

async function handleSaveMessageEdit() {
  const target = editingMessage.value;
  if (!target || !state.value || savingMessageEdit.value) return;
  const body = draft.value.trim();
  if (!body) return;
  if (body === target.body.trim()) {
    cancelEditMessage();
    return;
  }
  const linkCheck = validateTextNoLinks(body);
  if (!linkCheck.ok) {
    toast.error(linkCheck.message);
    return;
  }
  if (!isOnline.value) {
    toast.error("You are currently offline. Reconnect to edit messages.");
    return;
  }

  savingMessageEdit.value = true;
  const targetChatId = chatId.value;
  try {
    const res = await apiClient.chats.editMessage({
      chatId: targetChatId,
      messageId: target.id,
      body,
      anonToken: anonToken.value || undefined,
    });
    if (!alive || chatId.value !== targetChatId) return;
    if (res?.message && state.value) {
      const merged = mergeAndCacheMessages(
        targetChatId,
        [res.message],
        state.value.chat.expires_at,
        { ...state.value.chat, role: state.value.role },
      );
      state.value = { ...state.value, messages: merged };
    }
    cancelEditMessage();
    if (res?.message) {
      seedCursor(res.message.updated_at || res.message.edited_at || res.message.created_at);
    }
    void syncChats({ force: true });
    toast.success("Message updated");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not edit message right now."));
  } finally {
    savingMessageEdit.value = false;
  }
}

function handleComposerSubmit() {
  if (editingMessage.value) {
    void handleSaveMessageEdit();
    return;
  }
  handleSend();
}

async function handleConfirmDeleteMessage() {
  const target = confirmDeleteMessage.value;
  if (!target || !state.value || deletingMessage.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Reconnect to delete messages.");
    return;
  }

  deletingMessage.value = true;
  const targetChatId = chatId.value;
  try {
    const res = await apiClient.chats.deleteMessage({
      chatId: targetChatId,
      messageId: target.id,
      anonToken: anonToken.value || undefined,
    });
    if (!alive || chatId.value !== targetChatId) return;
    if (res?.message && state.value) {
      const merged = mergeAndCacheMessages(
        targetChatId,
        [res.message],
        state.value.chat.expires_at,
        { ...state.value.chat, role: state.value.role },
      );
      state.value = { ...state.value, messages: merged };
    }
    if (editingMessage.value?.id === target.id) {
      cancelEditMessage();
    }
    confirmDeleteMessage.value = null;
    if (res?.message) {
      seedCursor(
        res.message.updated_at ||
          res.message.deleted_at ||
          res.message.edited_at ||
          res.message.created_at,
      );
    }
    void syncChats({ force: true });
    toast.success("Message deleted");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not delete message right now."));
  } finally {
    deletingMessage.value = false;
  }
}

function retryOutboxItem(clientId: string) {
  if (!isOnline.value) {
    toast.error("Still offline — reconnect to retry sending.");
    return;
  }
  void deliverOutboxItem(chatId.value, clientId);
}

function discardOutboxItem(clientId: string) {
  outbox.value = outbox.value.filter((m) => m.clientId !== clientId);
}

async function handleKeepToggle() {
  if (!state.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to keep this conversation.");
    return;
  }
  try {
    const res = await apiClient.contacts.keep({
      chatId: chatId.value,
      keep: !state.value.chat.my_keep,
      anonToken: anonToken.value || undefined,
    });
    const nextChat = {
      ...state.value.chat,
      kind: res.kind,
      my_keep: res.my_keep,
      their_keep: res.their_keep,
      expires_at: null,
      ...(res.my_keep
        ? { archived: false, auto_archived: false, archived_at: null, auto_delete_at: null }
        : {}),
    };
    state.value = { ...state.value, chat: nextChat };
    mergeAndCacheMessages(chatId.value, state.value.messages, nextChat.expires_at, {
      ...nextChat,
      role: state.value.role,
    });
    void syncChats();
    if (res.kind === "contact") {
      toast.success("Saved to Contacts — exempt from auto-archive & auto-delete.");
    } else if (res.my_keep) {
      toast.success("Marked Keep — waiting for them to agree.");
    }
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not update Keep status right now."));
  }
}

async function handleLeaveChat() {
  if (leavingChat.value) return;
  leavingChat.value = true;
  try {
    await apiClient.chats.leave({
      chatId: chatId.value,
      anonToken: anonToken.value || undefined,
    });
    removeCachedChat(chatId.value);
    clearSessionDraft(chatId.value);
    leaveOpen.value = false;
    toast.success("Left chat");
    await navigateTo("/chats");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not leave chat right now."));
  } finally {
    leavingChat.value = false;
  }
}

const anonRepliesLimit = computed(() => state.value?.chat.anon_replies_limit ?? null);
const anonRepliesRemaining = computed(() => {
  const lim = anonRepliesLimit.value;
  if (lim === null) return null;
  const used = state.value?.chat.anon_replies_used ?? 0;
  return Math.max(0, lim - used);
});
const authNextPath = computed(() => `/chat/${chatId.value}`);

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

const defaultPeerLabel = computed(() => {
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

const peerLabel = computed(() => {
  const custom = state.value?.chat.custom_title?.trim();
  return custom || defaultPeerLabel.value;
});

const headerSubtitle = computed(() => {
  const c = state.value?.chat;
  if (!c) return "";
  if (c.kind === "contact") {
    if (c.peer_deleted) return "User deleted · read-only";
    if (c.peer_left) return "Peer left · read-only";
    if (c.archived) return "Kept contact · Archived";
    return realtimeActive.value ? "Kept contact · Live" : "Kept contact";
  }
  if (c.peer_deleted) return "User deleted · read-only";
  if (c.peer_left) return "Peer left · read-only";
  if (c.archived) {
    return c.auto_archived ? "Archived · inactive" : "Archived";
  }
  if (waitingForJoin.value) return "Pending · waiting to join";
  if (c.my_keep) return realtimeActive.value ? "Keep requested · Live" : "Keep requested";
  if (c.their_keep) return "They want to Keep";
  return realtimeActive.value ? "Live" : "Active chat";
});

const activePool = computed(() =>
  matchboxState.value.pools.find(
    (p) => p.id === matchboxState.value.presence.pool && p.offer?.active,
  ),
);

function isSecretNoteMessage(m: Msg, idx: number) {
  if (idx !== 0 || m.sender_slot !== "a" || m.deleted_at) return false;
  const opener = state.value?.chat.opener_message?.trim();
  if (opener) return m.body.trim() === opener;
  return state.value?.chat.kind === "note";
}
</script>

<template>
  <AppShell v-if="error" title="Chat" :back="{ to: '/chats', label: 'Chats' }" :hide-default-right="true">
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

  <AppShell v-else-if="!state" title="Chat" :back="{ to: '/chats', label: 'Chats' }" :hide-default-right="true">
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
      <div class="mx-auto flex w-full max-w-4xl items-center gap-3 px-4 pt-3.5 pb-3">
        <BackButton to="/chats" label="Chats" />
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
            v-if="state.chat.kind === 'note' && !waitingForJoin && !state.chat.peer_left"
            type="button"
            :title="
              state.chat.my_keep
                ? 'Waiting for them — tap to undo'
                : state.chat.their_keep
                  ? 'They want to keep this chat — tap to agree'
                  : 'Keep this chat as a Contact if both agree'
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
            type="button"
            class="grid size-9 place-items-center rounded-xl border border-border bg-secondary text-muted-foreground hover:text-foreground"
            title="Chat options"
            aria-label="Chat options"
            @click="optionsOpen = true"
          >
            <MoreVertical class="size-4" aria-hidden="true" />
          </button>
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
                ? `Hand out your physical DropCode or show it below. Your chat opens as soon as someone scans it (valid for ${retention.pendingNoteDeleteDays} days).`
                : `Show the QR code or share the link. Your chat opens as soon as someone scans it (valid for ${retention.pendingNoteDeleteDays} days).`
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
          <div v-if="hasMoreMessages && isOnline" class="flex justify-center pb-1">
            <button
              type="button"
              :disabled="loadingOlder"
              class="theme-motion inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border bg-secondary px-3.5 text-[11px] font-semibold text-foreground hover:bg-secondary/80 disabled:opacity-50"
              @click="loadOlderMessages"
            >
              {{ loadingOlder ? "Loading older…" : "Load older messages" }}
            </button>
          </div>
          <p
            v-if="
              state.messages.length === 0 &&
              outbox.length === 0 &&
              (hydratingFromIdb || (loadingChat && !serverLoadedForChat))
            "
            class="py-10 text-center text-xs text-muted-foreground"
          >
            Loading messages…
          </p>
          <p
            v-else-if="
              state.messages.length === 0 &&
              outbox.length === 0 &&
              !hydratingFromIdb &&
              (!loadingChat || serverLoadedForChat)
            "
            class="py-10 text-center text-xs text-muted-foreground"
          >
            {{
              waitingForJoin
                ? "Leave a message now or wait until they scan and join."
                : "No messages yet. Say hello."
            }}
          </p>
          <ChatMessageBubble
            v-for="(m, idx) in state.messages"
            :key="m.id"
            :message="m"
            :is-mine="m.sender_slot === state.role"
            :is-secret-note="isSecretNoteMessage(m, idx)"
            :can-edit-secret-note="state.role === 'a' && Boolean(state.chat.short_id)"
            :can-mutate="canMutateMessage(m)"
            :is-editing="editingMessage?.id === m.id"
            :actions-visible="selectedMessageId === m.id"
            @toggle-actions="toggleMessageActions"
            @edit="startEditMessage"
            @delete="(msg) => (confirmDeleteMessage = msg)"
            @edit-secret-note="openEditNoteModal"
          />
          <ChatOutboxBubble
            v-for="m in outbox"
            :key="m.clientId"
            :item="m"
            @retry="retryOutboxItem"
            @discard="discardOutboxItem"
          />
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
      @submit.prevent="handleComposerSubmit"
    >
      <div
        v-if="state.chat.frozen"
        class="surface-card mx-auto flex max-w-md items-center justify-center gap-2 border-border bg-card/95 px-4 py-3 text-xs font-medium text-muted-foreground shadow-soft"
      >
        <Lock class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span>This conversation is no longer active.</span>
      </div>
      <div
        v-else-if="state.chat.peer_left"
        class="surface-card mx-auto flex max-w-md flex-col items-center gap-2.5 border-amber-500/35 bg-card/95 p-3.5 text-center shadow-soft"
      >
        <p class="text-xs leading-relaxed text-muted-foreground">
          {{
            state.chat.peer_deleted
              ? "This user and their messages were deleted. You can delete this chat whenever you want."
              : "The other person left this conversation. You can still read past messages or delete this chat."
          }}
        </p>
        <button
          type="button"
          :disabled="leavingChat"
          class="theme-motion flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/12 px-4 text-xs font-semibold text-destructive hover:bg-destructive/20 disabled:opacity-50"
          @click="handleLeaveChat"
        >
          <LogOut class="size-3.5" aria-hidden="true" />
          <span>{{ leavingChat ? "Deleting…" : "Delete chat" }}</span>
        </button>
      </div>
      <div
        v-else-if="
          stepUpRequired &&
          anonRepliesLimit !== null &&
          anonRepliesRemaining === 0 &&
          !editingMessage
        "
        class="surface-card mx-auto flex max-w-md flex-col items-center gap-2.5 border-primary/35 bg-card/95 p-3.5 text-center shadow-soft"
      >
        <p class="text-xs leading-relaxed text-muted-foreground">
          You&apos;ve sent all <strong class="text-foreground">{{ anonRepliesLimit }} free replies</strong>.
          Verify once with Email or Passkey to keep chatting — your draft stays saved.
        </p>
        <NuxtLink
          :to="{ path: '/auth', query: { next: authNextPath } }"
          class="theme-motion flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-soft"
          @click="saveSessionDraft(chatId, draft)"
        >
          <Lock class="size-3.5" aria-hidden="true" />
          <span>Sign in to continue</span>
        </NuxtLink>
      </div>
      <div v-else class="mx-auto max-w-md space-y-1.5">
        <div
          v-if="anonRepliesLimit !== null"
          class="flex items-center justify-between px-1 text-[11px] text-muted-foreground"
        >
          <span>{{ anonRepliesRemaining }} of {{ anonRepliesLimit }} free replies remaining</span>
          <NuxtLink
            :to="{ path: '/auth', query: { next: authNextPath } }"
            class="font-semibold text-primary hover:underline"
            @click="saveSessionDraft(chatId, draft)"
          >
            Verify for unlimited
          </NuxtLink>
        </div>
        <div
          v-if="editingMessage"
          class="flex items-center justify-between gap-2 rounded-xl border border-primary/30 border-l-2 border-l-primary bg-secondary/80 px-3 py-2 text-xs"
        >
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
              <Pencil class="size-3 shrink-0" aria-hidden="true" />
              <span>Editing message</span>
            </div>
            <p class="truncate text-[11px] text-muted-foreground">
              {{ editingMessage.body }}
            </p>
          </div>
          <button
            type="button"
            class="grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-background/70 hover:text-foreground"
            title="Cancel editing"
            aria-label="Cancel editing"
            @click="cancelEditMessage"
          >
            <X class="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <div class="surface-card flex items-end gap-2 bg-card/95 p-1.5 shadow-soft">
          <textarea
            ref="inputRef"
            v-model="draft"
            rows="1"
            maxlength="500"
            enterkeyhint="enter"
            :disabled="!isOnline || savingMessageEdit"
            :placeholder="
              editingMessage
                ? 'Edit your message…'
                : isOnline
                  ? 'Write a message…'
                  : 'Offline — reconnect to reply'
            "
            class="chat-composer-input min-w-0 flex-1 border-0 bg-transparent px-3 py-2 text-base leading-snug text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-60 sm:text-sm"
            @focus="handleInputFocus"
            @blur="handleInputBlur"
          />
          <button
            type="submit"
            :disabled="
              !isOnline ||
              savingMessageEdit ||
              !draft.trim() ||
              Boolean(editingMessage && draft.trim() === editingMessage.body.trim())
            "
            class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-opacity disabled:opacity-40"
            :aria-label="editingMessage ? 'Save edited message' : 'Send'"
            @mousedown.prevent
          >
            <Check v-if="editingMessage" class="size-4" :stroke-width="3" />
            <ArrowUp v-else class="size-4" :stroke-width="3" />
          </button>
        </div>
      </div>
    </form>

    <ChatRoomModals
      v-model:options-open="optionsOpen"
      v-model:safety-open="safetyOpen"
      v-model:slip-modal-open="slipModalOpen"
      v-model:is-editing-note="isEditingNote"
      v-model:edit-note-draft="editNoteDraft"
      v-model:leave-open="leaveOpen"
      v-model:is-renaming-chat="isRenamingChat"
      v-model:rename-chat-draft="renameChatDraft"
      :chat-id="chatId"
      :chat-state="state"
      :peer-label="peerLabel"
      :default-peer-label="defaultPeerLabel"
      :waiting-for-join="waitingForJoin"
      :toggling-archive="togglingArchive"
      :saving-note="savingNote"
      :leaving-chat="leavingChat"
      :saving-rename="savingRename"
      :confirm-delete-open="Boolean(confirmDeleteMessage)"
      :deleting-message="deletingMessage"
      @open-rename="
        optionsOpen = false;
        openRenameChatModal();
      "
      @open-slip="
        optionsOpen = false;
        slipModalOpen = true;
      "
      @open-edit-note="
        optionsOpen = false;
        openEditNoteModal();
      "
      @toggle-archive="handleToggleArchiveChat"
      @open-safety="
        optionsOpen = false;
        safetyOpen = true;
      "
      @open-leave="
        optionsOpen = false;
        leaveOpen = true;
      "
      @blocked="
        removeCachedChat(chatId);
        navigateTo('/chats');
      "
      @save-note="handleSaveEditedNote"
      @leave="handleLeaveChat"
      @save-rename="handleSaveRenameChat"
      @close-confirm-delete="confirmDeleteMessage = null"
      @confirm-delete="handleConfirmDeleteMessage"
    />
  </div>
</template>

<style scoped>
.chat-composer-input {
  field-sizing: content;
  height: auto;
  width: 100%;
  min-block-size: 2.5rem;
  max-block-size: calc(8.5lh + 1rem);
  overflow-y: auto;
  resize: none;
}
</style>
