import { computed, nextTick, ref, watch, type ComputedRef, type Ref } from "vue";
import { toast } from "vue-sonner";
import { validateTextNoLinks, type ChatGetOutput } from "@dropnote/contracts";
import { apiClient } from "~/adapters/web/apiClient";
import { useCopyFeedback } from "~/composables/useCopyFeedback";
import { bindCurrentDeviceToAccount } from "~/composables/useDeviceIdentity";
import { useNotifications } from "~/composables/useNotifications";
import { useChatDrafts } from "~/features/chats/chatDrafts";
import {
  CHAT_UUID_RE,
  extractApiErrorCode,
  isFinePointerDesktop,
  isSyncDismissedForChat,
  markSyncDismissedForChat,
  type OutboxMessage,
} from "~/features/chats/chatRoomHelpers";
import {
  mergeAndCacheMessages,
  removeCachedChat,
  type CachedChatMessage,
} from "~/utils/chat-cache";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

export interface UseChatRoomActionsOptions {
  chatId: ComputedRef<string>;
  state: Ref<ChatGetOutput | null>;
  isOnline: Ref<boolean>;
  mounted: Ref<boolean>;
  draft: Ref<string>;
  outbox: Ref<OutboxMessage[]>;
  stepUpRequired: Ref<boolean>;
  inputRef: Ref<HTMLInputElement | HTMLTextAreaElement | null>;
  secretNoteMessageId: ComputedRef<string | null>;
  isAlive: () => boolean;
  loadChat: () => Promise<string | null>;
  seedCursor: (iso: string) => void;
}

export function useChatRoomActions(options: UseChatRoomActionsOptions) {
  const {
    chatId,
    state,
    isOnline,
    mounted,
    draft,
    outbox,
    stepUpRequired,
    inputRef,
    secretNoteMessageId,
    isAlive,
    loadChat,
    seedCursor,
  } = options;

  const { markChatRead, syncChats } = useNotifications();
  const { setDraft, clearDraft } = useChatDrafts();
  const { copyText } = useCopyFeedback();

  const dismissedSync = ref(false);
  const optionsOpen = ref(false);
  const togglingArchive = ref(false);
  const pendingCardExpanded = ref(false);
  const selectedMessageId = ref<string | null>(null);
  const safetyOpen = ref(false);
  const leaveOpen = ref(false);
  const leavingChat = ref(false);
  const slipModalOpen = ref(false);
  const isEditingNote = ref(false);
  const editNoteDraft = ref("");
  const savingNote = ref(false);
  const isRenamingChat = ref(false);
  const renameChatDraft = ref("");
  const savingRename = ref(false);
  const editingMessage = ref<CachedChatMessage | null>(null);
  const preEditDraft = ref("");
  const savingMessageEdit = ref(false);
  const confirmDeleteMessage = ref<CachedChatMessage | null>(null);
  const deletingMessage = ref(false);

  function isSecretNoteMessage(m: CachedChatMessage): boolean {
    return secretNoteMessageId.value !== null && m.id === secretNoteMessageId.value;
  }

  function resetForChatSwitch(id: string) {
    editingMessage.value = null;
    preEditDraft.value = "";
    confirmDeleteMessage.value = null;
    selectedMessageId.value = null;
    pendingCardExpanded.value = false;
    dismissedSync.value = isSyncDismissedForChat(id);
  }

  watch(
    chatId,
    (id) => {
      resetForChatSwitch(id);
    },
    { immediate: true },
  );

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
    if (!CHAT_UUID_RE.test(chatId.value)) return;
    setDraft(chatId.value, val);
  });

  const draftLinkError = computed<string | null>(() => {
    const trimmed = draft.value.trim();
    if (!trimmed) return null;
    const check = validateTextNoLinks(trimmed);
    return check.ok ? null : check.message;
  });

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
      if (!isAlive() || chatId.value !== targetChatId) return;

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
      if (!isAlive() || chatId.value !== targetChatId) return;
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

  function canMutateMessage(m: CachedChatMessage): boolean {
    if (!state.value) return false;
    if (m.sender_slot !== state.value.role) return false;
    if (m.deleted_at) return false;
    if (m.id.startsWith("opener-")) return false;
    if (state.value.chat.frozen || state.value.chat.peer_left) {
      return false;
    }
    return true;
  }

  function toggleMessageActions(m: CachedChatMessage) {
    if (m.deleted_at) {
      selectedMessageId.value = null;
      return;
    }
    selectedMessageId.value = selectedMessageId.value === m.id ? null : m.id;
  }

  async function handleCopyMessage(m: CachedChatMessage) {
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

  function startEditMessage(m: CachedChatMessage) {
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
      if (!isAlive() || chatId.value !== targetChatId) return;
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
      if (!isAlive() || chatId.value !== targetChatId) return;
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

  return {
    dismissedSync,
    optionsOpen,
    togglingArchive,
    pendingCardExpanded,
    selectedMessageId,
    safetyOpen,
    leaveOpen,
    leavingChat,
    slipModalOpen,
    isEditingNote,
    editNoteDraft,
    savingNote,
    isRenamingChat,
    renameChatDraft,
    savingRename,
    editingMessage,
    savingMessageEdit,
    confirmDeleteMessage,
    deletingMessage,
    draftLinkError,
    isSecretNoteMessage,
    resetForChatSwitch,
    openRenameChatModal,
    handleSaveRenameChat,
    dismissSyncBanner,
    openEditNoteModal,
    handleSaveEditedNote,
    handleComposerKeydown,
    handleComposerSubmit,
    canMutateMessage,
    toggleMessageActions,
    handleCopyMessage,
    handleToggleArchiveChat,
    startEditMessage,
    cancelEditMessage,
    handleConfirmDeleteMessage,
    retryOutboxItem,
    discardOutboxItem,
    handleKeepToggle,
    handleLeaveChat,
    handleBindAnon,
  };
}
