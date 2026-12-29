<script setup lang="ts">
import {
  Archive,
  ArchiveRestore,
  Loader2,
  Pencil,
  PenTool,
  QrCode,
  Trash2,
} from "lucide-vue-next";
import { normalizeNoteLabel } from "@dropnote/contracts";
import BaseModal from "~/components/BaseModal.vue";
import SparkCodeModal from "~/components/drawcode/SparkCodeModal.vue";
import type { ChatSummaryRow } from "~/composables/useNotifications";
import { chatTitle, defaultChatTitle } from "~/features/chats/chatInboxHelpers";

defineProps<{
  menuChat: ChatSummaryRow | null;
  confirmRemove: ChatSummaryRow | null;
  confirmBatchDeleteOpen: boolean;
  selectedArchiveCount: number;
  viewingSlip: ChatSummaryRow | null;
  editingNoteChat: ChatSummaryRow | null;
  editNoteDraft: string;
  savingNote: boolean;
  renamingChat: ChatSummaryRow | null;
  renameDraft: string;
  savingRename: boolean;
  removing: boolean;
  batchBusy: boolean;
}>();

const emit = defineEmits<{
  closeMenu: [];
  toggleArchive: [chat: ChatSummaryRow, archive: boolean];
  openSlip: [chat: ChatSummaryRow];
  openEditNote: [chat: ChatSummaryRow];
  openRename: [chat: ChatSummaryRow];
  openRemoveConfirm: [chat: ChatSummaryRow];
  closeRemoveConfirm: [];
  confirmRemove: [];
  closeBatchDelete: [];
  confirmBatchDelete: [];
  closeSlip: [];
  closeEditNote: [];
  "update:editNoteDraft": [value: string];
  saveEditNote: [];
  closeRename: [];
  "update:renameDraft": [value: string];
  saveRename: [];
}>();
</script>

<template>
  <!-- Row ⋯ Action Sheet -->
  <BaseModal
    :open="Boolean(menuChat)"
    label="Chat actions"
    variant="sheet"
    backdrop-class="bg-black/60 backdrop-blur-sm"
    panel-class="space-y-1 p-4"
    @close="emit('closeMenu')"
  >
    <template v-if="menuChat">
      <p class="truncate px-2 pb-2 font-display text-sm font-bold text-foreground">
        {{ chatTitle(menuChat) }}
      </p>
      <button
        type="button"
        class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground hover:bg-secondary"
        @click="emit('toggleArchive', menuChat, !menuChat.archived)"
      >
        <ArchiveRestore v-if="menuChat.archived" class="size-4 text-primary" aria-hidden="true" />
        <Archive v-else class="size-4 text-primary" aria-hidden="true" />
        <span>
          {{
            menuChat.archived
              ? menuChat.kind === "contact"
                ? "Restore to Contacts"
                : "Restore to Chats"
              : "Archive chat"
          }}
        </span>
      </button>
      <button
        v-if="menuChat.kind === 'note' && menuChat.role === 'a' && !!menuChat.short_id"
        type="button"
        class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground hover:bg-secondary"
        @click="emit('openSlip', menuChat)"
      >
        <PenTool v-if="menuChat.doodle_hex" class="size-4 text-primary" aria-hidden="true" />
        <QrCode v-else class="size-4 text-primary" aria-hidden="true" />
        <span>{{ menuChat.doodle_hex ? "Show DropCode" : "Show QR" }}</span>
      </button>
      <button
        v-if="menuChat.kind === 'note' && menuChat.role === 'a' && menuChat.waiting_for_join"
        type="button"
        class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground hover:bg-secondary"
        @click="emit('openEditNote', menuChat)"
      >
        <Pencil class="size-4 text-primary" aria-hidden="true" />
        <span>Edit Secret Note</span>
      </button>
      <button
        type="button"
        class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground hover:bg-secondary"
        @click="emit('openRename', menuChat)"
      >
        <Pencil class="size-4 text-primary" aria-hidden="true" />
        <span>Rename privately</span>
      </button>
      <button
        type="button"
        class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-destructive hover:bg-destructive/10"
        @click="emit('openRemoveConfirm', menuChat)"
      >
        <Trash2 class="size-4" aria-hidden="true" />
        <span>
          {{
            menuChat.kind === "contact"
              ? "Remove contact"
              : menuChat.waiting_for_join
                ? "Cancel note"
                : "Delete chat"
          }}
        </span>
      </button>
    </template>
  </BaseModal>

  <!-- Single delete confirmation -->
  <BaseModal
    :open="Boolean(confirmRemove)"
    label="Confirm remove conversation"
    variant="sheet"
    backdrop-class="bg-black/70 backdrop-blur-sm"
    panel-class="space-y-4 p-5"
    :close-on-backdrop="!removing"
    @close="!removing && emit('closeRemoveConfirm')"
  >
    <template v-if="confirmRemove">
      <div class="space-y-1">
        <h3 class="font-display text-lg font-bold text-foreground">
          {{
            confirmRemove.kind === "contact"
              ? "Remove this contact?"
              : confirmRemove.waiting_for_join
                ? "Cancel this pending Note?"
                : "Delete this chat?"
          }}
        </h3>
        <p class="text-xs leading-relaxed text-muted-foreground">
          {{
            confirmRemove.waiting_for_join
              ? "This removes the pending chat and its Note permanently."
              : confirmRemove.peer_left
                ? "Since the other person already left, deleting this removes the conversation permanently."
                : "This deletes only your copy of the conversation. The other person will see that you left until they delete theirs or inactivity expires."
          }}
        </p>
      </div>
      <div class="space-y-2">
        <button
          type="button"
          :disabled="removing"
          class="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-destructive/30 bg-destructive/15 px-4 text-sm font-semibold text-destructive disabled:opacity-50"
          @click="emit('confirmRemove')"
        >
          <Loader2 v-if="removing" class="size-4 animate-spin" aria-hidden="true" />
          <Trash2 v-else class="size-4" aria-hidden="true" />
          <span>Yes, remove</span>
        </button>
        <button
          type="button"
          :disabled="removing"
          class="min-h-10 w-full rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground"
          @click="emit('closeRemoveConfirm')"
        >
          Cancel
        </button>
      </div>
    </template>
  </BaseModal>

  <!-- Batch delete confirmation -->
  <BaseModal
    :open="confirmBatchDeleteOpen"
    label="Confirm batch delete"
    variant="sheet"
    backdrop-class="bg-black/70 backdrop-blur-sm"
    panel-class="space-y-4 p-5"
    :close-on-backdrop="!batchBusy"
    @close="!batchBusy && emit('closeBatchDelete')"
  >
    <div class="space-y-1">
      <h3 class="font-display text-lg font-bold text-foreground">
        Delete {{ selectedArchiveCount }} archived
        {{ selectedArchiveCount === 1 ? "chat" : "chats" }}?
      </h3>
      <p class="text-xs leading-relaxed text-muted-foreground">
        This removes your copy of each selected conversation (and cancels any unjoined pending
        notes permanently). Peers still in active threads see that you left.
      </p>
    </div>
    <div class="space-y-2">
      <button
        type="button"
        :disabled="batchBusy"
        class="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-destructive/30 bg-destructive/15 px-4 text-sm font-semibold text-destructive disabled:opacity-50"
        @click="emit('confirmBatchDelete')"
      >
        <Loader2 v-if="batchBusy" class="size-4 animate-spin" aria-hidden="true" />
        <Trash2 v-else class="size-4" aria-hidden="true" />
        <span>Yes, delete selected</span>
      </button>
      <button
        type="button"
        :disabled="batchBusy"
        class="min-h-10 w-full rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground"
        @click="emit('closeBatchDelete')"
      >
        Cancel
      </button>
    </div>
  </BaseModal>

  <SparkCodeModal
    v-if="viewingSlip && viewingSlip.short_id"
    :open="true"
    :short-id="viewingSlip.short_id"
    :doodle-hex="viewingSlip.doodle_hex"
    :title="normalizeNoteLabel(viewingSlip.label)"
    :message="viewingSlip.opener"
    @close="emit('closeSlip')"
  />

  <BaseModal
    :open="editingNoteChat !== null"
    label="Edit Secret Note"
    variant="dialog"
    panel-class="max-w-md p-5 space-y-4"
    @close="emit('closeEditNote')"
  >
    <div class="space-y-1">
      <h3 class="font-display text-base font-bold text-foreground">Edit Secret Note</h3>
      <p class="text-xs text-muted-foreground">
        Update the secret note revealed when someone unlocks your Note.
      </p>
    </div>
    <div class="space-y-1.5">
      <textarea
        :value="editNoteDraft"
        rows="4"
        maxlength="280"
        placeholder="Write your secret note…"
        class="w-full resize-none rounded-xl border border-border bg-background p-3 text-sm text-foreground outline-none focus:border-primary placeholder:text-muted-foreground/60"
        @input="emit('update:editNoteDraft', ($event.target as HTMLTextAreaElement).value)"
      />
      <div class="flex justify-between text-[11px] text-muted-foreground tabular-nums">
        <span>Max 280 characters</span>
        <span>{{ editNoteDraft.length }}/280</span>
      </div>
    </div>
    <div class="flex justify-end gap-2 border-t border-border pt-2">
      <button
        type="button"
        class="rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="emit('closeEditNote')"
      >
        Cancel
      </button>
      <button
        type="button"
        :disabled="!editNoteDraft.trim() || savingNote"
        class="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
        @click="emit('saveEditNote')"
      >
        {{ savingNote ? "Saving…" : "Save Note" }}
      </button>
    </div>
  </BaseModal>

  <BaseModal
    :open="renamingChat !== null"
    label="Rename conversation"
    variant="dialog"
    panel-class="max-w-md p-5 space-y-4"
    @close="emit('closeRename')"
  >
    <div class="space-y-1">
      <h3 class="font-display text-base font-bold text-foreground">Rename privately</h3>
      <p class="text-xs text-muted-foreground">
        Only visible to you. Leave blank to restore the default title.
      </p>
    </div>
    <div class="space-y-1.5">
      <input
        :value="renameDraft"
        type="text"
        maxlength="60"
        :placeholder="renamingChat ? defaultChatTitle(renamingChat) : 'Custom title…'"
        class="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-primary placeholder:text-muted-foreground/60"
        @input="emit('update:renameDraft', ($event.target as HTMLInputElement).value)"
        @keydown.enter.prevent="emit('saveRename')"
      />
      <div class="flex justify-between text-[11px] text-muted-foreground tabular-nums">
        <span>Synced across your devices</span>
        <span>{{ renameDraft.length }}/60</span>
      </div>
    </div>
    <div class="flex justify-end gap-2 border-t border-border pt-2">
      <button
        type="button"
        class="rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="emit('closeRename')"
      >
        Cancel
      </button>
      <button
        type="button"
        :disabled="savingRename"
        class="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
        @click="emit('saveRename')"
      >
        {{ savingRename ? "Saving…" : renameDraft.trim() ? "Save title" : "Reset title" }}
      </button>
    </div>
  </BaseModal>
</template>
