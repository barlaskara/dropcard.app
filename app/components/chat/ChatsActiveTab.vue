<script setup lang="ts">
import {
  Archive,
  ChevronRight,
  Flame,
  MessagesSquare,
  ScanLine,
} from "lucide-vue-next";
import ChatListRow from "~/components/chat/ChatListRow.vue";
import type { ChatSummaryRow } from "~/composables/useNotifications";
import { chatTitle, decodeDoodleThumb } from "~/features/chats/chatInboxHelpers";
import type { ChatInboxSection } from "~/features/chats/useChatsInbox";

defineProps<{
  archivedCount: number;
  archivedUnreadCount: number;
  pendingNoteDeleteDays: number;
  activeNotesCount: number;
  pendingNotesCount: number;
  filteredActiveNotesCount: number;
  filteredPendingNotesCount: number;
  hasActiveFilters: boolean;
  sections: ChatInboxSection[];
  unreadCountFor: (chatId: string) => number;
  getDraft: (chatId: string) => string;
}>();

const emit = defineEmits<{
  openArchive: [];
  clearFilters: [];
  openMenu: [chat: ChatSummaryRow];
}>();
</script>

<template>
  <div class="space-y-5">
    <!-- WhatsApp-style Archived row at top of Chats tab -->
    <button
      v-if="archivedCount > 0"
      type="button"
      class="surface-card theme-motion flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-secondary/40"
      @click="emit('openArchive')"
    >
      <div class="flex min-w-0 items-center gap-3">
        <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-secondary text-muted-foreground">
          <Archive class="size-4" aria-hidden="true" />
        </span>
        <div class="min-w-0">
          <p class="flex items-center gap-2 text-sm font-bold text-foreground">
            <span>Archived</span>
            <span class="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-muted-foreground tabular-nums">
              {{ archivedCount }}
            </span>
          </p>
          <p class="truncate text-[11px] text-muted-foreground">
            Pending notes delete after {{ pendingNoteDeleteDays }} days
          </p>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-1.5">
        <span
          v-if="archivedUnreadCount > 0"
          class="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-secondary px-1 text-[10px] font-bold text-muted-foreground tabular-nums"
        >
          {{ archivedUnreadCount > 99 ? "99+" : archivedUnreadCount }}
        </span>
        <ChevronRight class="size-4 text-muted-foreground" aria-hidden="true" />
      </div>
    </button>

    <div
      v-if="activeNotesCount === 0 && pendingNotesCount === 0"
      class="surface-card space-y-4 p-8 text-center"
    >
      <MessagesSquare class="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
      <div class="space-y-1">
        <p class="font-display text-lg font-bold text-foreground">
          {{ archivedCount > 0 ? "No active chats" : "No chats yet" }}
        </p>
        <p class="mx-auto max-w-xs text-sm text-muted-foreground">
          {{
            archivedCount > 0
              ? "All your conversations are in Archived. Restore one or drop a new Note."
              : "Every Note you drop opens a pending chat here until someone scans it and joins."
          }}
        </p>
      </div>
      <div class="flex flex-wrap justify-center gap-2 pt-1">
        <NuxtLink
          to="/"
          class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
        >
          <Flame class="size-3.5" aria-hidden="true" />
          <span>Drop a Note</span>
        </NuxtLink>
        <NuxtLink
          to="/scan"
          class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          <ScanLine class="size-3.5" aria-hidden="true" />
          <span>Scan a DropCode</span>
        </NuxtLink>
      </div>
    </div>

    <div
      v-if="
        (activeNotesCount > 0 || pendingNotesCount > 0) &&
        filteredActiveNotesCount === 0 &&
        filteredPendingNotesCount === 0 &&
        hasActiveFilters
      "
      class="surface-card space-y-2.5 p-8 text-center"
    >
      <p class="text-sm font-semibold text-foreground">No matching conversations</p>
      <p class="text-xs text-muted-foreground">Try a different search term or clear filters.</p>
      <button
        type="button"
        class="theme-motion inline-flex min-h-9 items-center justify-center rounded-xl border border-border bg-secondary px-3.5 text-xs font-semibold text-foreground hover:bg-secondary/80"
        @click="emit('clearFilters')"
      >
        Clear filters
      </button>
    </div>

    <template v-for="sec in sections" :key="sec.key">
      <section v-if="sec.rows.length > 0" class="space-y-2">
        <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {{ sec.title }}
        </h2>
        <ul class="divide-y divide-border/80 overflow-hidden rounded-2xl border border-border bg-card">
          <ChatListRow
            v-for="c in sec.rows"
            :key="c.id"
            :chat="c"
            :title="chatTitle(c)"
            :doodle-bitmap="c.doodle_hex ? decodeDoodleThumb(c.doodle_hex) : null"
            variant="chat"
            :unread-count="unreadCountFor(c.id)"
            :draft-text="getDraft(c.id)"
            @open-menu="emit('openMenu', $event)"
          />
        </ul>
      </section>
    </template>
  </div>
</template>
