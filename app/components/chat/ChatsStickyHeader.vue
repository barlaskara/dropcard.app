<script setup lang="ts">
import {
  ArchiveRestore,
  ArrowLeft,
  Check,
  MessagesSquare,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-vue-next";
import type { ChatsActiveTab } from "~/features/chats/chatInboxHelpers";

defineProps<{
  showingArchive: boolean;
  activeTab: ChatsActiveTab;
  hasAnyChats: boolean;
  searchQuery: string;
  unreadOnly: boolean;
  chatsUnreadCount: number;
  activeChatsTabCount: number;
  contactsUnreadCount: number;
  pendingRequestsCount: number;
  contactsCount: number;
  unreadMessagesCount: number;
  archivedUnreadCount: number;
  archivedCount: number;
  filteredArchivedCount: number;
  hasActiveFilters: boolean;
  selectMode: boolean;
  allArchivedSelected: boolean;
  selectedArchiveCount: number;
  batchBusy: boolean;
}>();

const emit = defineEmits<{
  "update:activeTab": [value: ChatsActiveTab];
  "update:searchQuery": [value: string];
  "update:unreadOnly": [value: boolean];
  exitArchive: [];
  toggleSelectMode: [];
  toggleSelectAll: [];
  batchRestore: [];
  openBatchDelete: [];
}>();
</script>

<template>
  <div class="space-y-2.5">
    <!-- In-place Archived navigation header -->
    <div v-if="showingArchive" class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <button
          type="button"
          class="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80"
          @click="emit('exitArchive')"
        >
          <ArrowLeft class="size-3.5" aria-hidden="true" />
          <span>Chats</span>
        </button>
        <h2 class="truncate font-display text-base font-bold text-foreground">
          Archived ({{
            hasActiveFilters
              ? `${filteredArchivedCount} / ${archivedCount}`
              : archivedCount
          }})
        </h2>
      </div>
      <button
        v-if="archivedCount > 0"
        type="button"
        class="min-h-9 shrink-0 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80"
        @click="emit('toggleSelectMode')"
      >
        {{ selectMode ? "Done" : "Select" }}
      </button>
    </div>

    <!-- Top-level segmented tabs: Chats | Contacts -->
    <div
      v-else
      role="tablist"
      aria-label="Chat categories"
      class="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-secondary/40 p-1"
    >
      <button
        type="button"
        role="tab"
        :aria-selected="activeTab === 'chats'"
        :class="[
          'theme-motion flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold',
          activeTab === 'chats'
            ? 'bg-background text-foreground shadow-soft'
            : 'text-muted-foreground hover:text-foreground',
        ]"
        @click="emit('update:activeTab', 'chats')"
      >
        <MessagesSquare class="size-3.5" aria-hidden="true" />
        <span>Chats</span>
        <span
          v-if="chatsUnreadCount > 0"
          class="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white tabular-nums"
        >
          {{ chatsUnreadCount > 99 ? "99+" : chatsUnreadCount }}
        </span>
        <span
          v-else-if="activeChatsTabCount > 0"
          class="text-[11px] font-medium text-muted-foreground tabular-nums"
        >
          {{ activeChatsTabCount }}
        </span>
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="activeTab === 'contacts'"
        :class="[
          'theme-motion flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold',
          activeTab === 'contacts'
            ? 'bg-background text-foreground shadow-soft'
            : 'text-muted-foreground hover:text-foreground',
        ]"
        @click="emit('update:activeTab', 'contacts')"
      >
        <Users class="size-3.5" aria-hidden="true" />
        <span>Contacts</span>
        <span
          v-if="pendingRequestsCount + contactsUnreadCount > 0"
          class="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white tabular-nums"
        >
          {{
            pendingRequestsCount + contactsUnreadCount > 99
              ? "99+"
              : pendingRequestsCount + contactsUnreadCount
          }}
        </span>
        <span
          v-else-if="contactsCount > 0"
          class="text-[11px] font-medium text-muted-foreground tabular-nums"
        >
          {{ contactsCount }}
        </span>
      </button>
    </div>

    <!-- Local search & unread filter bar -->
    <div
      v-if="hasAnyChats"
      class="flex items-center gap-2"
    >
      <div class="relative flex-1">
        <Search
          class="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          :value="searchQuery"
          type="search"
          placeholder="Search chats, notes, drafts…"
          aria-label="Search conversations"
          class="min-h-9 w-full rounded-xl border border-border bg-card pr-8 pl-9 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          @input="emit('update:searchQuery', ($event.target as HTMLInputElement).value)"
        />
        <button
          v-if="searchQuery"
          type="button"
          class="absolute top-1/2 right-2 grid size-5 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
          aria-label="Clear search"
          @click="emit('update:searchQuery', '')"
        >
          <X class="size-3" aria-hidden="true" />
        </button>
      </div>
      <button
        v-if="unreadMessagesCount > 0 || archivedUnreadCount > 0 || unreadOnly"
        type="button"
        :aria-pressed="unreadOnly ? 'true' : 'false'"
        :class="[
          'theme-motion inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold',
          unreadOnly
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border bg-card text-foreground hover:bg-secondary',
        ]"
        @click="emit('update:unreadOnly', !unreadOnly)"
      >
        <span>Unread</span>
      </button>
    </div>

    <!-- Sticky Archive batch selection toolbar -->
    <div
      v-if="showingArchive && selectMode && archivedCount > 0"
      class="surface-card flex flex-wrap items-center justify-between gap-2 p-2.5"
    >
      <button
        type="button"
        class="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-foreground hover:bg-secondary"
        @click="emit('toggleSelectAll')"
      >
        <span
          :class="[
            'grid size-4 place-items-center rounded border',
            allArchivedSelected
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-background',
          ]"
        >
          <Check v-if="allArchivedSelected" class="size-3" :stroke-width="3" />
        </span>
        <span>{{ allArchivedSelected ? "Deselect all" : "Select all" }}</span>
      </button>
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="selectedArchiveCount === 0 || batchBusy"
          class="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80 disabled:opacity-40"
          @click="emit('batchRestore')"
        >
          <ArchiveRestore class="size-3.5 text-primary" aria-hidden="true" />
          <span>Restore ({{ selectedArchiveCount }})</span>
        </button>
        <button
          type="button"
          :disabled="selectedArchiveCount === 0 || batchBusy"
          class="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-destructive/35 bg-destructive/12 px-3 text-xs font-semibold text-destructive hover:bg-destructive/20 disabled:opacity-40"
          @click="emit('openBatchDelete')"
        >
          <Trash2 class="size-3.5" aria-hidden="true" />
          <span>Delete ({{ selectedArchiveCount }})</span>
        </button>
      </div>
    </div>
  </div>
</template>
