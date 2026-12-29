<script setup lang="ts">
import { CheckCheck, ChevronRight, Loader2, Users, WifiOff } from "lucide-vue-next";
import AppShell from "~/components/matchbox/AppShell.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import PushNotificationsCard from "~/components/matchbox/PushNotificationsCard.vue";
import ChatsActiveTab from "~/components/chat/ChatsActiveTab.vue";
import ChatsArchiveView from "~/components/chat/ChatsArchiveView.vue";
import ChatsContactsTab from "~/components/chat/ChatsContactsTab.vue";
import ChatsInboxModals from "~/components/chat/ChatsInboxModals.vue";
import ChatsStickyHeader from "~/components/chat/ChatsStickyHeader.vue";
import { useChatsInbox } from "~/features/chats/useChatsInbox";

useSeoMeta({
  title: "Chats — DropNote",
  robots: "noindex",
});

const {
  retention,
  isOnline,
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
} = useChatsInbox();
</script>

<template>
  <AppShell title="Chats" subtitle="Conversations, pending notes & kept contacts">
    <template v-if="hasUnreadSummary" #right>
      <button
        type="button"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-2.5 text-xs font-semibold text-foreground hover:bg-secondary/80"
        title="Mark all chats as read"
        @click="markAllChatsRead()"
      >
        <CheckCheck class="size-3.5 text-primary" aria-hidden="true" />
        <span class="hidden sm:inline">Mark read</span>
      </button>
    </template>

    <template #tabs>
      <ChatsStickyHeader
        :showing-archive="showingArchive"
        :active-tab="activeTab"
        :has-any-chats="hasAnyContent"
        :search-query="searchQuery"
        :unread-only="unreadOnly"
        :chats-unread-count="chatsUnreadCount"
        :active-chats-tab-count="activeChatsTabCount"
        :contacts-unread-count="contactsUnreadCount"
        :pending-requests-count="pendingRequestsCount"
        :contacts-count="contacts.length"
        :unread-messages-count="unreadMessagesCount"
        :archived-unread-count="archivedUnreadCount"
        :archived-count="archivedChats.length"
        :filtered-archived-count="filteredArchivedChats.length"
        :has-active-filters="hasActiveFilters"
        :select-mode="selectMode"
        :all-archived-selected="allArchivedSelected"
        :selected-archive-count="selectedArchiveIds.length"
        :batch-busy="batchBusy"
        @update:active-tab="activeTab = $event"
        @update:search-query="searchQuery = $event"
        @update:unread-only="unreadOnly = $event"
        @exit-archive="exitArchiveView"
        @toggle-select-mode="toggleSelectMode"
        @toggle-select-all="toggleSelectAllArchived"
        @batch-restore="handleBatchRestore"
        @open-batch-delete="confirmBatchDeleteOpen = true"
      />
    </template>

    <div class="space-y-4">
      <PushNotificationsCard v-if="!showingArchive" variant="banner" />

      <!-- Pending contact requests alert shortcut when viewing Chats tab -->
      <button
        v-if="!showingArchive && activeTab === 'chats' && pendingRequestsCount > 0"
        type="button"
        class="surface-card flex w-full items-center justify-between gap-3 border-primary/35 bg-primary/5 px-3.5 py-2.5 text-left hover:bg-primary/10"
        @click="activeTab = 'contacts'"
      >
        <div class="flex items-center gap-2.5">
          <span class="grid size-8 place-items-center rounded-xl bg-primary/15 text-primary">
            <Users class="size-4" aria-hidden="true" />
          </span>
          <div class="text-xs">
            <p class="font-semibold text-foreground">
              {{ pendingRequestsCount }} pending contact
              {{ pendingRequestsCount === 1 ? "request" : "requests" }}
            </p>
            <p class="text-[11px] text-muted-foreground">Tap to review in Contacts</p>
          </div>
        </div>
        <ChevronRight class="size-4 text-muted-foreground" aria-hidden="true" />
      </button>

      <!-- Offline banner -->
      <div
        v-if="!isOnline && hasAnyContent"
        class="surface-card flex items-center justify-between gap-3 border-amber-500/35 bg-amber-500/10 p-3 text-xs text-foreground"
      >
        <div class="flex items-start gap-2.5">
          <WifiOff class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
          <p class="leading-relaxed">
            Offline — showing chats saved on this device. Reconnect to sync new replies.
          </p>
        </div>
        <button
          type="button"
          :disabled="syncingManual"
          class="theme-motion inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground disabled:opacity-60"
          @click="loadChats(true)"
        >
          <Loader2 v-if="syncingManual" class="size-3.5 animate-spin" aria-hidden="true" />
          <span>{{ syncingManual ? "Checking…" : "Sync" }}</span>
        </button>
      </div>

      <!-- Loading / Offline / Error states -->
      <div
        v-if="loading && !hasAnyContent"
        class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
      >
        <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
        <span>Loading chats…</span>
      </div>

      <OfflineFallbackCard
        v-else-if="!isOnline && !hasAnyContent"
        title="You are currently offline"
        description="Saved chats and Notes on this device appear here when cached. Connect to the internet to load or sync new messages."
        :retrying="syncingManual"
        @retry="loadChats(true)"
      />

      <div
        v-else-if="loadError && !hasAnyContent"
        class="surface-card space-y-3 p-6 text-center"
      >
        <p class="text-sm font-medium text-foreground">Connection interrupted</p>
        <p class="text-xs text-muted-foreground">{{ loadError }}</p>
        <button
          type="button"
          class="theme-motion inline-flex min-h-10 items-center justify-center rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          @click="loadChats()"
        >
          Retry
        </button>
      </div>

      <!-- In-place Archived Chats View -->
      <ChatsArchiveView
        v-else-if="showingArchive"
        :archived-count="archivedChats.length"
        :filtered-archived-chats="filteredArchivedChats"
        :has-active-filters="hasActiveFilters"
        :pending-note-archive-days="retention.pendingNoteArchiveDays"
        :pending-note-delete-days="retention.pendingNoteDeleteDays"
        :select-mode="selectMode"
        :selected-archive-ids="selectedArchiveIds"
        :archiving-id="archivingId"
        :get-draft="getDraft"
        @clear-filters="clearFilters"
        @toggle-select="toggleArchiveSelection"
        @restore="(chat) => handleToggleArchive(chat, false)"
        @open-menu="openMenu"
      />

      <!-- Contacts Tab -->
      <ChatsContactsTab
        v-else-if="activeTab === 'contacts'"
        :contacts-count="contacts.length"
        :filtered-contacts="filteredContacts"
        :has-active-filters="hasActiveFilters"
        :unread-count-for="unreadCountFor"
        :get-draft="getDraft"
        @requests-changed="loadChats()"
        @clear-filters="clearFilters"
        @open-menu="openMenu"
      />

      <!-- Chats Tab (Default) -->
      <ChatsActiveTab
        v-else
        :archived-count="archivedChats.length"
        :archived-unread-count="archivedUnreadCount"
        :pending-note-delete-days="retention.pendingNoteDeleteDays"
        :active-notes-count="activeNotes.length"
        :pending-notes-count="pendingNotes.length"
        :filtered-active-notes-count="filteredActiveNotes.length"
        :filtered-pending-notes-count="filteredPendingNotes.length"
        :has-active-filters="hasActiveFilters"
        :sections="activeChatSections"
        :unread-count-for="unreadCountFor"
        :get-draft="getDraft"
        @open-archive="showingArchive = true"
        @clear-filters="clearFilters"
        @open-menu="openMenu"
      />
    </div>

    <ChatsInboxModals
      :menu-chat="menuChat"
      :confirm-remove="confirmRemove"
      :confirm-batch-delete-open="confirmBatchDeleteOpen"
      :selected-archive-count="selectedArchiveIds.length"
      :viewing-slip="viewingSlip"
      :editing-note-chat="editingNoteChat"
      :edit-note-draft="editNoteDraft"
      :saving-note="savingNote"
      :renaming-chat="renamingChat"
      :rename-draft="renameDraft"
      :saving-rename="savingRename"
      :removing="removing"
      :batch-busy="batchBusy"
      @close-menu="menuChat = null"
      @toggle-archive="handleToggleArchive"
      @open-slip="openSlip"
      @open-edit-note="openEditNote"
      @open-rename="openRenameChat"
      @open-remove-confirm="openRemoveConfirm"
      @close-remove-confirm="confirmRemove = null"
      @confirm-remove="doRemove"
      @close-batch-delete="confirmBatchDeleteOpen = false"
      @confirm-batch-delete="handleConfirmBatchDelete"
      @close-slip="viewingSlip = null"
      @close-edit-note="editingNoteChat = null"
      @update:edit-note-draft="editNoteDraft = $event"
      @save-edit-note="handleSaveEditedNote"
      @close-rename="renamingChat = null"
      @update:rename-draft="renameDraft = $event"
      @save-rename="handleSaveRename"
    />
  </AppShell>
</template>
