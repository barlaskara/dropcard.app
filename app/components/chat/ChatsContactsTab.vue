<script setup lang="ts">
import { Users } from "lucide-vue-next";
import ChatListRow from "~/components/chat/ChatListRow.vue";
import ContactRequests from "~/components/matchbox/ContactRequests.vue";
import type { ChatSummaryRow } from "~/composables/useNotifications";
import { chatTitle, decodeDoodleThumb } from "~/features/chats/chatInboxHelpers";

defineProps<{
  contactsCount: number;
  filteredContacts: ChatSummaryRow[];
  hasActiveFilters: boolean;
  unreadCountFor: (chatId: string) => number;
  getDraft: (chatId: string) => string;
}>();

const emit = defineEmits<{
  requestsChanged: [];
  clearFilters: [];
  openMenu: [chat: ChatSummaryRow];
}>();
</script>

<template>
  <div class="space-y-5">
    <ContactRequests @change="emit('requestsChanged')" />

    <div
      v-if="contactsCount === 0"
      class="surface-card space-y-3 p-8 text-center"
    >
      <Users class="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
      <div class="space-y-1">
        <p class="font-display text-base font-bold text-foreground">No kept contacts yet</p>
        <p class="mx-auto max-w-xs text-xs text-muted-foreground">
          Tap <strong>Keep</strong> inside any chat. When both of you agree, it moves here and
          is exempt from auto-archive and auto-delete.
        </p>
      </div>
    </div>

    <div
      v-else-if="contactsCount > 0 && filteredContacts.length === 0 && hasActiveFilters"
      class="surface-card space-y-2.5 p-8 text-center"
    >
      <p class="text-sm font-semibold text-foreground">No matching contacts</p>
      <p class="text-xs text-muted-foreground">Try a different search term or clear filters.</p>
      <button
        type="button"
        class="theme-motion inline-flex min-h-9 items-center justify-center rounded-xl border border-border bg-secondary px-3.5 text-xs font-semibold text-foreground hover:bg-secondary/80"
        @click="emit('clearFilters')"
      >
        Clear filters
      </button>
    </div>

    <ul
      v-else
      class="divide-y divide-border/80 overflow-hidden rounded-2xl border border-border bg-card"
    >
      <ChatListRow
        v-for="c in filteredContacts"
        :key="c.id"
        :chat="c"
        :title="chatTitle(c)"
        :doodle-bitmap="c.doodle_hex ? decodeDoodleThumb(c.doodle_hex) : null"
        variant="contact"
        :unread-count="unreadCountFor(c.id)"
        :draft-text="getDraft(c.id)"
        @open-menu="emit('openMenu', $event)"
      />
    </ul>
  </div>
</template>
