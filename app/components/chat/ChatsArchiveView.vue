<script setup lang="ts">
import { Archive, Info } from "lucide-vue-next";
import ChatListRow from "~/components/chat/ChatListRow.vue";
import type { ChatSummaryRow } from "~/composables/useNotifications";
import {
  autoDeleteLabel,
  chatTitle,
  decodeDoodleThumb,
} from "~/features/chats/chatInboxHelpers";

defineProps<{
  archivedCount: number;
  filteredArchivedChats: ChatSummaryRow[];
  hasActiveFilters: boolean;
  pendingNoteArchiveDays: number;
  pendingNoteDeleteDays: number;
  selectMode: boolean;
  selectedArchiveIds: string[];
  archivingId: string | null;
  getDraft: (chatId: string) => string;
}>();

const emit = defineEmits<{
  clearFilters: [];
  toggleSelect: [chatId: string];
  restore: [chat: ChatSummaryRow];
  openMenu: [chat: ChatSummaryRow];
}>();
</script>

<template>
  <section class="space-y-4">
    <div class="surface-card flex items-start gap-2.5 border-amber-500/30 bg-amber-500/5 p-3 text-xs text-muted-foreground">
      <Info class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
      <p class="leading-relaxed">
        Pending notes move to Archive after
        <strong class="font-semibold text-foreground">{{ pendingNoteArchiveDays }} days</strong>
        and are deleted after
        <strong class="font-semibold text-foreground">{{ pendingNoteDeleteDays }} days</strong>.
        Your joined chats and contacts stay until you delete them.
      </p>
    </div>

    <div
      v-if="archivedCount === 0"
      class="surface-card space-y-2 p-8 text-center"
    >
      <Archive class="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
      <p class="text-sm font-semibold text-foreground">Archive is empty</p>
      <p class="text-xs text-muted-foreground">
        Pending notes inactive for {{ pendingNoteArchiveDays }} days or chats
        archived by you appear here.
      </p>
    </div>

    <div
      v-else-if="archivedCount > 0 && filteredArchivedChats.length === 0 && hasActiveFilters"
      class="surface-card space-y-2.5 p-8 text-center"
    >
      <p class="text-sm font-semibold text-foreground">No matching archived chats</p>
      <p class="text-xs text-muted-foreground">Try a different search term or clear filters.</p>
      <button
        type="button"
        class="theme-motion inline-flex min-h-9 items-center justify-center rounded-xl border border-border bg-secondary px-3.5 text-xs font-semibold text-foreground hover:bg-secondary/80"
        @click="emit('clearFilters')"
      >
        Clear filters
      </button>
    </div>

    <ul v-else class="divide-y divide-border/80 overflow-hidden rounded-2xl border border-border bg-card">
      <ChatListRow
        v-for="c in filteredArchivedChats"
        :key="c.id"
        :chat="c"
        :title="chatTitle(c)"
        :doodle-bitmap="c.doodle_hex ? decodeDoodleThumb(c.doodle_hex) : null"
        variant="archived"
        :draft-text="getDraft(c.id)"
        :auto-delete-label="autoDeleteLabel(c)"
        :select-mode="selectMode"
        :selected="selectedArchiveIds.includes(c.id)"
        :archiving="archivingId === c.id"
        @toggle-select="emit('toggleSelect', $event)"
        @restore="emit('restore', $event)"
        @open-menu="emit('openMenu', $event)"
      />
    </ul>
  </section>
</template>
