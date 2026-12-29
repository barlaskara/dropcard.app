import { nextTick, onUnmounted, ref, watch, type ComputedRef, type Ref } from "vue";
import { toast } from "vue-sonner";
import type { ChatGetOutput } from "@dropnote/contracts";
import { apiClient } from "~/adapters/web/apiClient";
import { refreshAuthSession } from "~/composables/useAuthed";
import { useNotifications, type ChatSummaryRow } from "~/composables/useNotifications";
import { checkConnection } from "~/composables/useOnlineStatus";
import { useChatDrafts } from "~/features/chats/chatDrafts";
import {
  buildChatStateFromCache,
  CHAT_UUID_RE,
  computeLatestCursorIso,
  type OutboxMessage,
} from "~/features/chats/chatRoomHelpers";
import { useChatRealtime } from "~/features/chats/useChatRealtime";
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

export interface UseChatRoomDataOptions {
  chatId: ComputedRef<string>;
  state: Ref<ChatGetOutput | null>;
  isOnline: Ref<boolean>;
  deviceReady: Ref<boolean>;
  mounted: Ref<boolean>;
  outbox: Ref<OutboxMessage[]>;
  draft: Ref<string>;
  loadingOlder: Ref<boolean>;
  messagesContainerRef: Ref<HTMLDivElement | null>;
  handleMessagesScroll: () => void;
  notifyIncomingWhileScrolledUp: () => void;
  onRemoteMessageDeleted: (messageId: string) => void;
}

export function useChatRoomData(options: UseChatRoomDataOptions) {
  const {
    chatId,
    state,
    isOnline,
    deviceReady,
    mounted,
    outbox,
    draft,
    loadingOlder,
    messagesContainerRef,
    handleMessagesScroll,
    notifyIncomingWhileScrolledUp,
    onRemoteMessageDeleted,
  } = options;

  const { setActiveChat, markChatRead, syncChats } = useNotifications();
  const { getDraft } = useChatDrafts();

  const errorKind = ref<"expired" | "offline" | "error" | null>(
    CHAT_UUID_RE.test(chatId.value) ? null : "expired",
  );
  const error = ref<string | null>(
    CHAT_UUID_RE.test(chatId.value) ? null : "This chat link is no longer valid.",
  );
  const loadingChat = ref(false);
  const hydratingFromIdb = ref(false);
  const serverLoadedForChat = ref(false);
  const hasMoreMessages = ref(false);
  const stepUpRequired = ref(false);

  let queuedRealtimeMsgs: CachedChatMessage[] = [];
  let inFlightLoad: { chatId: string; promise: Promise<string | null> } | null = null;
  let alive = true;

  function applyCachedChatRecord(
    id: string,
    cached: {
      meta: CachedChatMeta | null;
      messages: CachedChatMessage[];
      hasMore: boolean;
    },
  ): boolean {
    const snapshotRow = cached.meta
      ? null
      : (readCachedChatsSnapshot<ChatSummaryRow>().find((c) => c.id === id) ?? null);
    const nextState = buildChatStateFromCache(id, cached, snapshotRow);
    if (!nextState) return false;
    state.value = nextState;
    hasMoreMessages.value = cached.hasMore;
    return true;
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

  async function loadChat(): Promise<string | null> {
    const id = chatId.value;
    if (!CHAT_UUID_RE.test(id)) return null;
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
      if (CHAT_UUID_RE.test(id)) {
        error.value = null;
        errorKind.value = null;
        if (mounted.value) {
          draft.value = getDraft(id);
        }
        setActiveChat(id);
        const hasHotRecord = hydrateCachedChat(id);
        if (!hasHotRecord) {
          void hydrateCachedChatAsync(id);
        }
      } else {
        errorKind.value = "expired";
        error.value = "This chat link is no longer valid.";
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
      if (normalized.deleted_at) {
        onRemoteMessageDeleted(normalized.id);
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
          ...(nextMyKeep
            ? { archived: false, auto_archived: false, archived_at: null, auto_delete_at: null }
            : {}),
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
  });

  return {
    state,
    errorKind,
    error,
    loadingChat,
    hydratingFromIdb,
    serverLoadedForChat,
    hasMoreMessages,
    loadingOlder,
    stepUpRequired,
    realtimeActive,
    seedCursor,
    isAlive: () => alive,
    loadChat,
    loadOlderMessages,
    handleRetryOfflineChat,
  };
}
