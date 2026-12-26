<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from "vue";
import {
  Archive,
  ArchiveRestore,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Lock,
  LogOut,
  MapPin,
  MessagesSquare,
  MoreVertical,
  Pencil,
  PenTool,
  QrCode,
  Users,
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
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import BitmapCanvas from "~/components/drawcode/BitmapCanvas.vue";
import DrawCodeSlipFrame from "~/components/drawcode/DrawCodeSlipFrame.vue";
import { apiClient } from "~/adapters/web/apiClient";
import { useChatDrafts } from "~/features/chats/chatDrafts";
import { useChatRealtime } from "~/features/chats/useChatRealtime";
import { useChatScroll } from "~/features/chats/useChatScroll";
import { buildMessageTimeline } from "~/features/chats/chatTimeline";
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
import { refreshAuthSession, useAuthed } from "~/composables/useAuthed";
import { useCopyFeedback } from "~/composables/useCopyFeedback";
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
const { authed } = useAuthed();
const isOnline = useOnlineStatus();
const { ready: deviceReady } = useDeviceIdentity();
const { setActiveChat, markChatRead, syncChats } = useNotifications();
const { getDraft, setDraft, clearDraft } = useChatDrafts();
const { copyText } = useCopyFeedback();

const SYNC_DISMISSED_KEY = "matchbox.sync_dismissed_chats.v1";

function extractApiErrorCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { data?: Record<string, unknown> };
  const nested = e.data?.data as Record<string, unknown> | undefined;
  if (typeof nested?.code === "string") return nested.code;
  if (typeof e.data?.code === "string") return e.data.code;
  return null;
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
const mounted = ref(false);
const outbox = ref<OutboxMessage[]>([]);
const dismissedSync = ref(false);
const optionsOpen = ref(false);
const togglingArchive = ref(false);
const pendingCardExpanded = ref(false);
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
    });
    const nextChat = {
      ...state.value.chat,
      custom_title: res.custom_title,
    };
    state.value = { ...state.value, chat: nextChat };
    mergeAndCacheMessages(chatId.value, state.value.messages, {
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
    });
    if (res.success) {
      state.value.chat.opener_message = res.message;
      if (state.value.messages.length > 0 && isSecretNoteMessage(state.value.messages[0]!)) {
        state.value.messages[0]!.body = res.message;
      }
      mergeAndCacheMessages(chatId.value, state.value.messages, {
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
  showJumpToBottom,
  unseenBelowCount,
  activeFloatingDayLabel,
  floatingDayVisible,
  chatContainerStyle,
  jumpToBottom,
  notifyIncomingWhileScrolledUp,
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

watch(draft, (val) => {
  if (!mounted.value || editingMessage.value) return;
  if (!UUID_RE.test(chatId.value)) return;
  setDraft(chatId.value, val);
});

const draftLinkError = computed<string | null>(() => {
  const trimmed = draft.value.trim();
  if (!trimmed) return null;
  const check = validateTextNoLinks(trimmed);
  return check.ok ? null : check.message;
});

function isFinePointerDesktop(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return (
    window.matchMedia("(pointer: fine)").matches &&
    !window.matchMedia("(pointer: coarse)").matches
  );
}

function handleComposerKeydown(e: KeyboardEvent) {
  if (e.key === "Escape") {
    if (editingMessage.value) {
      e.preventDefault();
      cancelEditMessage();
    } else if (selectedMessageId.value) {
      e.preventDefault();
      selectedMessageId.value = null;
    }
    return;
  }
  if (
    e.key === "Enter" &&
    !e.shiftKey &&
    !e.altKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.isComposing &&
    isFinePointerDesktop()
  ) {
    e.preventDefault();
    handleComposerSubmit();
  }
}

function onGlobalKeydown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  if (optionsOpen.value || safetyOpen.value || leaveOpen.value || slipModalOpen.value) return;
  if (isEditingNote.value || isRenamingChat.value || confirmDeleteMessage.value) return;
  if (selectedMessageId.value) {
    selectedMessageId.value = null;
  }
}

onMounted(() => {
  mounted.value = true;
  if (!draft.value && !editingMessage.value && UUID_RE.test(chatId.value)) {
    const saved = getDraft(chatId.value);
    if (saved) draft.value = saved;
  }
  window.addEventListener("keydown", onGlobalKeydown);
});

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
  },
): boolean {
  if (cached.meta) {
    state.value = {
      chat: {
        id: cached.meta.id,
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
        peer_avatar: cached.meta.peer_avatar ?? null,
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
        peer_avatar: snapshotRow.peer_avatar ?? null,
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
        limit: 100,
      });
      if (!alive || chatId.value !== id) return null;
      const buffered = queuedRealtimeMsgs;
      queuedRealtimeMsgs = [];
      const meta: CachedChatMeta = { ...res.chat, role: res.role };
      const mergedMessages = mergeAndCacheMessages(
        id,
        [...res.messages, ...buffered],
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
      limit: 100,
      before: oldestReal.created_at,
    });
    if (!alive || chatId.value !== targetChatId || !state.value) return;
    const merged = mergeAndCacheMessages(
      targetChatId,
      res.messages,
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
    selectedMessageId.value = null;
    pendingCardExpanded.value = false;
    dismissedSync.value = isSyncDismissedForChat(id);
    if (UUID_RE.test(id)) {
      if (mounted.value) {
        draft.value = getDraft(id);
      }
      setActiveChat(id);
      const hasHotRecord = hydrateCachedChat(id);
      if (!hasHotRecord) {
        void hydrateCachedChatAsync(id);
      }
    } else {
      draft.value = "";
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
    const prevIds = new Set(state.value.messages.map((m) => m.id));
    const isNewPeerMessage =
      normalized.sender_slot !== state.value.role &&
      !normalized.deleted_at &&
      !prevIds.has(normalized.id);
    if (isNewPeerMessage) {
      notifyIncomingWhileScrolledUp();
    }
    const id = chatId.value;
    const merged = mergeAndCacheMessages(id, [normalized]);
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
    };
    state.value = {
      ...state.value,
      chat: nextChat,
    };
    mergeAndCacheMessages(chatId.value, state.value.messages, {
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
    mergeAndCacheMessages(chatId.value, state.value.messages, {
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
    mergeAndCacheMessages(chatId.value, state.value.messages, {
      ...nextChat,
      role: state.value.role,
    });
  },
  onArchiveUpdated: (archiveState) => {
    if (!state.value) return;
    const nextChat = { ...state.value.chat, ...archiveState };
    state.value = { ...state.value, chat: nextChat };
    mergeAndCacheMessages(chatId.value, state.value.messages, {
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
  if (typeof window !== "undefined") {
    window.removeEventListener("keydown", onGlobalKeydown);
  }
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
      body: target.body,
    });
    if (!alive || chatId.value !== targetChatId) return;

    outbox.value = outbox.value.filter((m) => m.clientId !== clientId);
    clearDraft(targetChatId);
    if (res?.message && state.value) {
      const sentMsg = res.message;
      const merged = mergeAndCacheMessages(
        targetChatId,
        [sentMsg],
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
      setDraft(targetChatId, target.body);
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
    setDraft(chatId.value, body);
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
  clearDraft(targetChatId);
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
  if (m.deleted_at) {
    selectedMessageId.value = null;
    return;
  }
  selectedMessageId.value = selectedMessageId.value === m.id ? null : m.id;
}

async function handleCopyMessage(m: Msg) {
  await copyText(m.body, "Message copied");
  selectedMessageId.value = null;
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
      mergeAndCacheMessages(chatId.value, state.value.messages, {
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
  selectedMessageId.value = null;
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
    });
    if (!alive || chatId.value !== targetChatId) return;
    if (res?.message && state.value) {
      const merged = mergeAndCacheMessages(
        targetChatId,
        [res.message],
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
    });
    if (!alive || chatId.value !== targetChatId) return;
    if (res?.message && state.value) {
      const merged = mergeAndCacheMessages(
        targetChatId,
        [res.message],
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
    });
    const nextChat = {
      ...state.value.chat,
      kind: res.kind,
      my_keep: res.my_keep,
      their_keep: res.their_keep,
      ...(res.my_keep
        ? { archived: false, auto_archived: false, archived_at: null, auto_delete_at: null }
        : {}),
    };
    state.value = { ...state.value, chat: nextChat };
    mergeAndCacheMessages(chatId.value, state.value.messages, {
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
    });
    removeCachedChat(chatId.value);
    clearDraft(chatId.value);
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

const statusDotClass = computed(() => {
  const c = state.value?.chat;
  if (!c) return "bg-muted-foreground/50";
  if (!isOnline.value || c.frozen || c.peer_left || c.peer_deleted || c.archived || waitingForJoin.value) {
    return "bg-amber-500";
  }
  return realtimeActive.value ? "bg-emerald-500" : "bg-muted-foreground/60";
});

const showExpandedPendingCard = computed(
  () => waitingForJoin.value && (state.value?.messages.length === 0 || pendingCardExpanded.value),
);

const showHeaderPeerAvatar = computed(() =>
  Boolean(
    state.value &&
      !waitingForJoin.value &&
      !state.value.chat.peer_deleted &&
      (state.value.chat.kind === "contact" || !doodleBitmap.value),
  ),
);

const headerPeerAvatarSeed = computed(
  () => state.value?.chat.peer_avatar?.seed || chatId.value,
);
const headerPeerAvatarPhotoUrl = computed(() =>
  state.value?.chat.peer_avatar?.mode === "photo" && state.value.chat.peer_avatar.photo_url
    ? state.value.chat.peer_avatar.photo_url
    : undefined,
);
const headerPeerAvatarFuzz = computed(() => state.value?.chat.peer_avatar?.anonymity ?? 0);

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

const secretNoteMessageId = computed<string | null>(() => {
  if (hasMoreMessages.value) return null;
  const first = state.value?.messages[0];
  if (!first || first.sender_slot !== "a" || first.deleted_at) return null;
  const opener = state.value?.chat.opener_message?.trim();
  if (opener) return first.body.trim() === opener ? first.id : null;
  return state.value?.chat.kind === "note" ? first.id : null;
});

function isSecretNoteMessage(m: Msg) {
  return secretNoteMessageId.value !== null && m.id === secretNoteMessageId.value;
}

const messageTimeline = computed(() =>
  buildMessageTimeline(state.value?.messages ?? [], {
    secretNoteId: secretNoteMessageId.value,
  }),
);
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

  <div
    v-else-if="!state"
    class="fixed inset-x-0 flex flex-col overflow-hidden bg-background text-foreground"
    :style="chatContainerStyle"
    aria-busy="true"
    aria-label="Loading chat"
  >
    <header class="shrink-0 border-b border-border bg-background/90">
      <div class="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 pt-3.5 pb-3">
        <BackButton to="/chats" label="Chats" />
        <div class="size-9 shrink-0 animate-pulse rounded-xl bg-secondary" />
        <div class="min-w-0 flex-1 space-y-1.5">
          <div class="h-4 w-32 animate-pulse rounded-md bg-secondary" />
          <div class="h-3 w-20 animate-pulse rounded-md bg-secondary/70" />
        </div>
        <div class="size-9 shrink-0 animate-pulse rounded-xl bg-secondary" />
      </div>
    </header>
    <div class="min-h-0 flex-1 overflow-hidden">
      <div class="mx-auto w-full max-w-2xl space-y-3 px-4 py-6">
        <div class="mx-auto h-6 w-20 animate-pulse rounded-full bg-secondary/80" />
        <div class="h-12 w-3/5 animate-pulse rounded-2xl rounded-bl-md bg-card border border-border/60" />
        <div class="ml-auto h-10 w-1/2 animate-pulse rounded-2xl rounded-br-md bg-primary/20" />
        <div class="h-16 w-2/3 animate-pulse rounded-2xl rounded-bl-md bg-card border border-border/60" />
        <div class="ml-auto h-11 w-2/5 animate-pulse rounded-2xl rounded-br-md bg-primary/20" />
        <div class="h-10 w-1/2 animate-pulse rounded-2xl rounded-bl-md bg-card border border-border/60" />
      </div>
    </div>
    <div class="shrink-0 border-t border-border/60 bg-background/95 px-4 pt-2 pb-[calc(max(1.25rem,env(safe-area-inset-bottom))+1.25rem)] md:pb-6">
      <div class="mx-auto h-14 max-w-2xl animate-pulse rounded-2xl border border-border bg-card/80" />
    </div>
  </div>

  <div
    v-else
    class="fixed inset-x-0 flex flex-col overflow-hidden bg-background text-foreground print:static print:h-auto print:overflow-visible"
    :style="chatContainerStyle"
  >
    <!-- 1. Pinned Chat Header -->
    <header class="z-20 shrink-0 border-b border-border bg-background/90 backdrop-blur-md print:hidden">
      <div class="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 pt-3.5 pb-3">
        <BackButton to="/chats" label="Chats" />
        <button
          v-if="
            doodleBitmap &&
            (waitingForJoin || state.chat.kind === 'note') &&
            state.role === 'a' &&
            state.chat.short_id
          "
          type="button"
          class="size-9 shrink-0 overflow-hidden rounded-xl border border-border bg-zinc-900 p-0.5 transition-transform active:scale-95"
          title="Show DropCode & QR"
          aria-label="Show DropCode and QR"
          @click="slipModalOpen = true"
        >
          <BitmapCanvas
            :bitmap="doodleBitmap"
            :grid-size="64"
            pixel-color="#e5e0d5"
            bg-color="#171615"
            :show-border="false"
            fluid
            class="h-full w-full"
          />
        </button>
        <div
          v-else-if="doodleBitmap && (waitingForJoin || state.chat.kind === 'note')"
          class="size-9 shrink-0 overflow-hidden rounded-xl border border-border bg-zinc-900 p-0.5"
        >
          <BitmapCanvas
            :bitmap="doodleBitmap"
            :grid-size="64"
            pixel-color="#e5e0d5"
            bg-color="#171615"
            :show-border="false"
            fluid
            class="h-full w-full"
          />
        </div>
        <div
          v-else-if="showHeaderPeerAvatar"
          class="size-9 shrink-0 overflow-hidden rounded-full ring-1 ring-border"
        >
          <CartoonAvatar
            :seed="headerPeerAvatarSeed"
            :size="36"
            :fuzz="headerPeerAvatarFuzz"
            :config="state.chat.peer_avatar?.config ?? undefined"
            :image-url="headerPeerAvatarPhotoUrl"
            :title="peerLabel"
          />
        </div>
        <span
          v-else
          class="grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-secondary text-primary"
          aria-hidden="true"
        >
          <Users v-if="state.chat.kind === 'contact'" class="size-4" />
          <Clock v-else-if="waitingForJoin" class="size-4" />
          <MessagesSquare v-else class="size-4" />
        </span>
        <div class="min-w-0 flex-1">
          <h1 class="truncate font-display text-lg font-bold leading-tight text-foreground">
            {{ peerLabel }}
          </h1>
          <p v-if="headerSubtitle" class="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
            <span
              :class="cn('size-1.5 shrink-0 rounded-full', statusDotClass)"
              aria-hidden="true"
            />
            <span class="truncate">{{ headerSubtitle }}</span>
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
    <div class="relative min-h-0 flex-1 overflow-hidden">
      <!-- Floating WhatsApp-style chronological day pill while scrolling -->
      <Transition
        enter-active-class="transition duration-150 ease-out"
        enter-from-class="-translate-y-1 opacity-0"
        enter-to-class="translate-y-0 opacity-100"
        leave-active-class="transition duration-200 ease-in"
        leave-from-class="translate-y-0 opacity-100"
        leave-to-class="-translate-y-1 opacity-0"
      >
        <div
          v-if="floatingDayVisible && activeFloatingDayLabel"
          class="pointer-events-none absolute inset-x-0 top-2.5 z-10 flex justify-center px-4 print:hidden"
          aria-hidden="true"
        >
          <span class="rounded-full border border-border/80 bg-background/95 px-3 py-1 text-[11px] font-semibold text-muted-foreground shadow-soft backdrop-blur-md">
            {{ activeFloatingDayLabel }}
          </span>
        </div>
      </Transition>

      <div
        ref="messagesContainerRef"
        class="h-full overflow-y-auto overscroll-contain print:overflow-visible"
        @scroll.passive="handleMessagesScroll"
        @click="selectedMessageId = null"
      >
        <div class="mx-auto w-full max-w-2xl space-y-4 px-4 py-4">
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

        <div
          v-if="state.chat.archived"
          class="surface-card flex items-center justify-between gap-3 border-border bg-secondary/50 px-3.5 py-2.5 text-xs text-foreground"
        >
          <div class="flex min-w-0 items-center gap-2">
            <Archive class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span class="truncate">
              {{
                state.chat.auto_archived
                  ? "This chat was auto-archived due to inactivity."
                  : "This chat is archived."
              }}
            </span>
          </div>
          <button
            type="button"
            :disabled="togglingArchive"
            class="theme-motion inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
            @click="handleToggleArchiveChat"
          >
            <ArchiveRestore class="size-3 text-primary" aria-hidden="true" />
            <span>Restore</span>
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
          class="surface-card border-amber-500/30 bg-amber-500/5 text-xs"
        >
          <button
            v-if="state.messages.length > 0"
            type="button"
            class="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
            :aria-expanded="showExpandedPendingCard ? 'true' : 'false'"
            @click="pendingCardExpanded = !pendingCardExpanded"
          >
            <span class="flex min-w-0 items-center gap-2 font-semibold text-amber-600 dark:text-amber-400">
              <Clock class="size-3.5 shrink-0" aria-hidden="true" />
              <span class="truncate">Pending Note · Waiting to join</span>
            </span>
            <span class="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-primary">
              <span>{{ showExpandedPendingCard ? "Hide" : "Details" }}</span>
              <ChevronUp v-if="showExpandedPendingCard" class="size-3.5" aria-hidden="true" />
              <ChevronDown v-else class="size-3.5" aria-hidden="true" />
            </span>
          </button>

          <div
            v-if="showExpandedPendingCard"
            :class="cn('space-y-3 p-4', state.messages.length > 0 && 'border-t border-amber-500/20 pt-3')"
          >
            <div
              v-if="state.messages.length === 0"
              class="flex items-center gap-2 font-semibold text-amber-600 dark:text-amber-400"
            >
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
        </div>

        <MatchOfferBanner
          v-if="activePool && !waitingForJoin"
          :pool="activePool"
          :context-id="chatId"
        />

        <div role="log" aria-live="polite" aria-label="Conversation messages">
          <div v-if="hasMoreMessages && isOnline" class="flex justify-center pb-3">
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
          <template v-for="item in messageTimeline" :key="item.message.id">
            <div
              v-if="item.showDayDivider"
              :data-day-label="item.dayLabel"
              class="my-3 flex justify-center first:mt-0"
            >
              <span class="rounded-full border border-border/80 bg-secondary/85 px-3 py-1 text-[11px] font-semibold text-muted-foreground">
                {{ item.dayLabel }}
              </span>
            </div>
            <ChatMessageBubble
              :message="item.message"
              :is-mine="item.message.sender_slot === state.role"
              :is-secret-note="isSecretNoteMessage(item.message)"
              :can-edit-secret-note="
                state.role === 'a' && waitingForJoin && Boolean(state.chat.short_id)
              "
              :can-mutate="canMutateMessage(item.message)"
              :is-editing="editingMessage?.id === item.message.id"
              :actions-visible="selectedMessageId === item.message.id"
              :is-first-in-group="item.isFirstInGroup"
              :is-last-in-group="item.isLastInGroup"
              :full-timestamp="item.fullTimestamp"
              @toggle-actions="toggleMessageActions"
              @copy="handleCopyMessage"
              @edit="startEditMessage"
              @delete="(msg) => { selectedMessageId = null; confirmDeleteMessage = msg; }"
              @edit-secret-note="openEditNoteModal"
            />
          </template>
          <div v-if="outbox.length > 0" class="mt-2 space-y-1.5">
            <ChatOutboxBubble
              v-for="m in outbox"
              :key="m.clientId"
              :item="m"
              @retry="retryOutboxItem"
              @discard="discardOutboxItem"
            />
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

      <!-- Floating Jump to Latest button -->
      <Transition
        enter-active-class="transition duration-150 ease-out"
        enter-from-class="translate-y-2 opacity-0"
        enter-to-class="translate-y-0 opacity-100"
        leave-active-class="transition duration-150 ease-in"
        leave-from-class="translate-y-0 opacity-100"
        leave-to-class="translate-y-2 opacity-0"
      >
        <div
          v-if="showJumpToBottom"
          class="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-end px-4 print:hidden"
        >
          <div class="mx-auto flex w-full max-w-2xl justify-end">
            <button
              type="button"
              class="theme-motion pointer-events-auto inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-card/95 px-3 text-xs font-semibold text-foreground shadow-lift backdrop-blur-md hover:bg-secondary"
              aria-label="Jump to latest message"
              @click="jumpToBottom"
            >
              <span
                v-if="unseenBelowCount > 0"
                class="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none text-primary-foreground tabular-nums"
              >
                {{ unseenBelowCount > 99 ? "99+" : unseenBelowCount }}
              </span>
              <span v-if="unseenBelowCount > 0">new</span>
              <ChevronDown class="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </Transition>
    </div>

    <!-- 3. Docked Message Composer (BottomNav hidden on /chat/*; extra bottom cushion for iOS Safari URL bar) -->
    <form
      :class="
        cn(
          'z-20 shrink-0 border-t border-border/60 bg-background/95 px-4 pt-2 backdrop-blur-xl print:hidden',
          isKeyboardOpen
            ? 'pb-[max(0.625rem,env(safe-area-inset-bottom))]'
            : 'pb-[calc(max(1.25rem,env(safe-area-inset-bottom))+1.25rem)] md:pb-6',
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
          @click="setDraft(chatId, draft)"
        >
          <Lock class="size-3.5" aria-hidden="true" />
          <span>Sign in to continue</span>
        </NuxtLink>
      </div>
      <div v-else class="mx-auto max-w-2xl space-y-1.5">
        <div
          v-if="anonRepliesLimit !== null"
          class="flex items-center justify-between px-1 text-[11px] text-muted-foreground"
        >
          <span>{{ anonRepliesRemaining }} of {{ anonRepliesLimit }} free replies remaining</span>
          <NuxtLink
            :to="{ path: '/auth', query: { next: authNextPath } }"
            class="font-semibold text-primary hover:underline"
            @click="setDraft(chatId, draft)"
          >
            Verify for unlimited
          </NuxtLink>
        </div>
        <div
          v-if="draftLinkError || draft.length >= 400"
          class="flex items-center justify-between gap-2 px-1 text-[11px]"
        >
          <span v-if="draftLinkError" class="font-medium text-destructive">
            {{ draftLinkError }}
          </span>
          <span v-else />
          <span
            v-if="draft.length >= 400"
            :class="
              cn(
                'shrink-0 tabular-nums',
                draft.length >= 480 ? 'font-semibold text-destructive' : 'text-muted-foreground',
              )
            "
          >
            {{ draft.length }}/500
          </span>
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
            @keydown="handleComposerKeydown"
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
        clearDraft(chatId);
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
