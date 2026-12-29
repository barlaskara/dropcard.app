import { computed, ref, watch } from "vue";
import { toast } from "vue-sonner";
import { validateTextNoLinks, type ChatRetentionConfig } from "@dropnote/contracts";
import { apiClient } from "~/adapters/web/apiClient";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useNotifications, type ChatSummaryRow } from "~/composables/useNotifications";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import { useChatDrafts } from "~/features/chats/chatDrafts";
import {
  chatTitle,
  matchesChatFilters,
  resolveChatRetention,
  type ChatsActiveTab,
} from "~/features/chats/chatInboxHelpers";
import { removeCachedChat, writeCachedChatsSnapshot } from "~/utils/chat-cache";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

export interface ChatInboxSection {
  key: string;
  title: string;
  rows: ChatSummaryRow[];
}

export function useChatsInbox() {
  const runtimeConfig = useRuntimeConfig();
  const retention = computed<ChatRetentionConfig>(() =>
    resolveChatRetention(
      runtimeConfig.public?.chatRetention as Partial<ChatRetentionConfig> | undefined,
    ),
  );

  const isOnline = useOnlineStatus();
  const { ready } = useDeviceIdentity();
  const {
    chatsSnapshot: chats,
    chatsLoaded,
    chatsError: loadError,
    unreadByChat,
    unreadMessagesCount,
    pendingRequestsCount,
    syncChats,
    markAllChatsRead,
  } = useNotifications();
  const { getDraft, clearDraft } = useChatDrafts();

  const loading = computed(() => !chatsLoaded.value && chats.value.length === 0);
  const activeTab = ref<ChatsActiveTab>("chats");
  const showingArchive = ref(false);
  const searchQuery = ref("");
  const unreadOnly = ref(false);
  const selectMode = ref(false);
  const selectedArchiveIds = ref<string[]>([]);
  const batchBusy = ref(false);
  const confirmBatchDeleteOpen = ref(false);

  const menuChat = ref<ChatSummaryRow | null>(null);
  const confirmRemove = ref<ChatSummaryRow | null>(null);
  const viewingSlip = ref<ChatSummaryRow | null>(null);
  const editingNoteChat = ref<ChatSummaryRow | null>(null);
  const editNoteDraft = ref("");
  const savingNote = ref(false);
  const renamingChat = ref<ChatSummaryRow | null>(null);
  const renameDraft = ref("");
  const savingRename = ref(false);
  const removing = ref(false);
  const archivingId = ref<string | null>(null);
  const syncingManual = ref(false);

  function unreadCountFor(chatId: string): number {
    return unreadByChat.value[chatId] ?? 0;
  }

  function openMenu(c: ChatSummaryRow) {
    menuChat.value = c;
  }

  function openRenameChat(c: ChatSummaryRow) {
    menuChat.value = null;
    renamingChat.value = c;
    renameDraft.value = c.custom_title ?? "";
  }

  async function handleSaveRename() {
    const target = renamingChat.value;
    if (!target || savingRename.value) return;
    if (!isOnline.value) {
      toast.error("You are currently offline. Connect to rename this chat.");
      return;
    }
    const trimmed = renameDraft.value.trim();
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
        chatId: target.id,
        title: trimmed || null,
      });
      target.custom_title = res.custom_title;
      writeCachedChatsSnapshot(chats.value);
      renamingChat.value = null;
      toast.success(res.custom_title ? "Title updated" : "Restored default title");
    } catch (err: unknown) {
      toast.error(sanitizeErrorMessage(err, "Failed to update title."));
    } finally {
      savingRename.value = false;
    }
  }

  function openEditNote(c: ChatSummaryRow) {
    menuChat.value = null;
    editingNoteChat.value = c;
    editNoteDraft.value = c.opener || "";
  }

  function openSlip(c: ChatSummaryRow) {
    menuChat.value = null;
    viewingSlip.value = c;
  }

  function openRemoveConfirm(c: ChatSummaryRow) {
    menuChat.value = null;
    confirmRemove.value = c;
  }

  async function handleSaveEditedNote() {
    if (!editingNoteChat.value) return;
    if (!isOnline.value) {
      toast.error("You are currently offline. Connect to update your secret note.");
      return;
    }
    const trimmed = editNoteDraft.value.trim();
    if (!trimmed || savingNote.value) return;
    savingNote.value = true;
    try {
      const res = await apiClient.notes.update({
        chatId: editingNoteChat.value.id,
        message: trimmed,
      });
      if (res.success) {
        editingNoteChat.value.opener = res.message;
        writeCachedChatsSnapshot(chats.value);
        editingNoteChat.value = null;
        toast.success("Secret note updated!");
      }
    } catch (err: unknown) {
      toast.error(sanitizeErrorMessage(err, "Failed to update note."));
    } finally {
      savingNote.value = false;
    }
  }

  async function handleToggleArchive(c: ChatSummaryRow, archive: boolean) {
    menuChat.value = null;
    if (!isOnline.value) {
      toast.error("You are currently offline. Connect to update archive status.");
      return;
    }
    archivingId.value = c.id;
    try {
      const res = await apiClient.chats.archive({
        chatIds: [c.id],
        archived: archive,
      });
      if (res.updatedIds.includes(c.id)) {
        const nowIso = new Date().toISOString();
        c.archived = archive;
        c.auto_archived = false;
        c.archived_at = archive ? nowIso : null;
        if (!archive && c.kind !== "contact" && !c.my_keep) {
          c.auto_delete_at = new Date(Date.now() + 30 * 86_400_000).toISOString();
        }
        writeCachedChatsSnapshot(chats.value);
        toast.success(
          archive
            ? "Chat archived"
            : c.kind === "contact"
              ? "Restored to Contacts"
              : "Restored to Chats",
        );
        void syncChats({ force: true });
      }
    } catch (err: unknown) {
      toast.error(sanitizeErrorMessage(err, "Failed to update archive status."));
    } finally {
      archivingId.value = null;
    }
  }

  function exitArchiveView() {
    showingArchive.value = false;
    selectMode.value = false;
    selectedArchiveIds.value = [];
  }

  function toggleSelectMode() {
    selectMode.value = !selectMode.value;
    selectedArchiveIds.value = [];
  }

  function toggleArchiveSelection(chatId: string) {
    if (selectedArchiveIds.value.includes(chatId)) {
      selectedArchiveIds.value = selectedArchiveIds.value.filter((id) => id !== chatId);
    } else {
      selectedArchiveIds.value = [...selectedArchiveIds.value, chatId];
    }
  }

  const contacts = computed(() =>
    chats.value.filter((c) => c.kind === "contact" && !c.archived),
  );
  const activeNotes = computed(() =>
    chats.value.filter((c) => c.kind === "note" && !c.waiting_for_join && !c.archived),
  );
  const pendingNotes = computed(() =>
    chats.value.filter((c) => c.kind === "note" && c.waiting_for_join && !c.archived),
  );
  const archivedChats = computed(() => chats.value.filter((c) => c.archived));

  const filterRow = (c: ChatSummaryRow) =>
    matchesChatFilters(c, {
      query: searchQuery.value,
      unreadOnly: unreadOnly.value,
      unreadCount: unreadCountFor(c.id),
      draftText: getDraft(c.id),
    });

  const filteredContacts = computed(() => contacts.value.filter(filterRow));
  const filteredActiveNotes = computed(() => activeNotes.value.filter(filterRow));
  const filteredPendingNotes = computed(() => pendingNotes.value.filter(filterRow));
  const filteredArchivedChats = computed(() => archivedChats.value.filter(filterRow));

  watch(archivedChats, (rows) => {
    const validIds = new Set(rows.map((r) => r.id));
    if (selectedArchiveIds.value.some((id) => !validIds.has(id))) {
      selectedArchiveIds.value = selectedArchiveIds.value.filter((id) => validIds.has(id));
    }
  });

  const allArchivedSelected = computed(
    () =>
      filteredArchivedChats.value.length > 0 &&
      filteredArchivedChats.value.every((c) => selectedArchiveIds.value.includes(c.id)),
  );

  function toggleSelectAllArchived() {
    if (allArchivedSelected.value) {
      selectedArchiveIds.value = [];
    } else {
      selectedArchiveIds.value = filteredArchivedChats.value.map((c) => c.id);
    }
  }

  async function handleBatchRestore() {
    const ids = [...selectedArchiveIds.value];
    if (ids.length === 0 || batchBusy.value) return;
    if (!isOnline.value) {
      toast.error("You are currently offline. Connect to restore chats.");
      return;
    }
    batchBusy.value = true;
    try {
      const res = await apiClient.chats.archive({
        chatIds: ids,
        archived: false,
      });
      const updatedSet = new Set(res.updatedIds);
      const freshDeleteIso = new Date(Date.now() + 30 * 86_400_000).toISOString();
      for (const c of chats.value) {
        if (!updatedSet.has(c.id)) continue;
        c.archived = false;
        c.auto_archived = false;
        c.archived_at = null;
        if (c.kind !== "contact" && !c.my_keep) {
          c.auto_delete_at = freshDeleteIso;
        }
      }
      writeCachedChatsSnapshot(chats.value);
      selectedArchiveIds.value = [];
      selectMode.value = false;
      toast.success(
        res.updatedIds.length === 1
          ? "1 chat restored"
          : `${res.updatedIds.length} chats restored`,
      );
      void syncChats({ force: true });
      if (archivedChats.value.length === 0) {
        showingArchive.value = false;
      }
    } catch (err: unknown) {
      toast.error(sanitizeErrorMessage(err, "Couldn't restore selected chats."));
    } finally {
      batchBusy.value = false;
    }
  }

  async function handleConfirmBatchDelete() {
    const ids = [...selectedArchiveIds.value];
    if (ids.length === 0 || batchBusy.value) return;
    if (!isOnline.value) {
      toast.error("You are currently offline. Connect to delete chats.");
      return;
    }
    batchBusy.value = true;
    try {
      const res = await apiClient.chats.batchLeave({
        chatIds: ids,
      });
      const removedSet = new Set(res.removedIds);
      for (const id of removedSet) {
        removeCachedChat(id);
        clearDraft(id);
      }
      chats.value = chats.value.filter((c) => !removedSet.has(c.id));
      writeCachedChatsSnapshot(chats.value);
      selectedArchiveIds.value = [];
      selectMode.value = false;
      confirmBatchDeleteOpen.value = false;
      toast.success(
        res.removedIds.length === 1
          ? "1 chat deleted"
          : `${res.removedIds.length} chats deleted`,
      );
      if (archivedChats.value.length === 0) {
        showingArchive.value = false;
      }
    } catch (err: unknown) {
      toast.error(sanitizeErrorMessage(err, "Couldn't delete selected chats."));
    } finally {
      batchBusy.value = false;
    }
  }

  async function loadChats(manual = false) {
    if (manual) {
      if (syncingManual.value) return;
      syncingManual.value = true;
      try {
        const ok = await checkConnection();
        if (!ok) {
          toast.error("Still offline — check your mobile data or Wi-Fi.");
          return;
        }
        await syncChats({ force: true, bypassFingerprint: true });
        toast.success("Chats synced");
      } finally {
        syncingManual.value = false;
      }
      return;
    }
    await syncChats();
  }

  watch(
    [ready],
    ([isReady]) => {
      if (!isReady) return;
      void loadChats();
    },
    { immediate: true },
  );

  async function doRemove() {
    const target = confirmRemove.value;
    if (!target) return;
    if (!isOnline.value) {
      toast.error("You are currently offline. Connect to delete conversations.");
      return;
    }
    removing.value = true;
    try {
      await apiClient.contacts.remove({
        chatId: target.id,
      });
      removeCachedChat(target.id);
      clearDraft(target.id);
      chats.value = chats.value.filter((c) => c.id !== target.id);
      writeCachedChatsSnapshot(chats.value);
      confirmRemove.value = null;
      toast.success(target.kind === "contact" ? "Contact removed" : "Chat deleted");
      if (showingArchive.value && archivedChats.value.length === 0) {
        showingArchive.value = false;
        selectMode.value = false;
      }
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Couldn't remove that chat."));
    } finally {
      removing.value = false;
    }
  }

  const hasActiveFilters = computed(
    () => searchQuery.value.trim().length > 0 || unreadOnly.value,
  );

  function clearFilters() {
    searchQuery.value = "";
    unreadOnly.value = false;
  }

  const activeChatsTabCount = computed(
    () => activeNotes.value.length + pendingNotes.value.length,
  );

  const contactsUnreadCount = computed(() =>
    contacts.value.reduce((sum, c) => sum + unreadCountFor(c.id), 0),
  );

  const chatsUnreadCount = computed(
    () =>
      activeNotes.value.reduce((sum, c) => sum + unreadCountFor(c.id), 0) +
      pendingNotes.value.reduce((sum, c) => sum + unreadCountFor(c.id), 0),
  );

  const archivedUnreadCount = computed(() =>
    archivedChats.value.reduce((sum, c) => sum + unreadCountFor(c.id), 0),
  );

  const hasUnreadSummary = computed(
    () => unreadMessagesCount.value > 0 || pendingRequestsCount.value > 0,
  );

  const hasAnyContent = computed(() => chats.value.length > 0);

  const activeChatSections = computed<ChatInboxSection[]>(() => [
    {
      key: "active",
      title: `Active Chats (${filteredActiveNotes.value.length})`,
      rows: filteredActiveNotes.value,
    },
    {
      key: "pending",
      title: `Pending Notes (${filteredPendingNotes.value.length})`,
      rows: filteredPendingNotes.value,
    },
  ]);

  return {
    retention,
    isOnline,
    chats,
    loading,
    loadError,
    activeTab,
    showingArchive,
    searchQuery,
    unreadOnly,
    selectMode,
    selectedArchiveIds,
    batchBusy,
    confirmBatchDeleteOpen,
    menuChat,
    confirmRemove,
    viewingSlip,
    editingNoteChat,
    editNoteDraft,
    savingNote,
    renamingChat,
    renameDraft,
    savingRename,
    removing,
    archivingId,
    syncingManual,
    pendingRequestsCount,
    unreadMessagesCount,
    contacts,
    activeNotes,
    pendingNotes,
    archivedChats,
    filteredContacts,
    filteredActiveNotes,
    filteredPendingNotes,
    filteredArchivedChats,
    allArchivedSelected,
    hasActiveFilters,
    activeChatsTabCount,
    contactsUnreadCount,
    chatsUnreadCount,
    archivedUnreadCount,
    hasUnreadSummary,
    hasAnyContent,
    activeChatSections,
    unreadCountFor,
    getDraft,
    chatTitle,
    openMenu,
    openRenameChat,
    handleSaveRename,
    openEditNote,
    openSlip,
    openRemoveConfirm,
    handleSaveEditedNote,
    handleToggleArchive,
    exitArchiveView,
    toggleSelectMode,
    toggleArchiveSelection,
    toggleSelectAllArchived,
    handleBatchRestore,
    handleConfirmBatchDelete,
    loadChats,
    doRemove,
    clearFilters,
    markAllChatsRead,
  };
}
