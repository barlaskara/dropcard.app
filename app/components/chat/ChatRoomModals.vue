<script setup lang="ts">
import {
  Archive,
  ArchiveRestore,
  LogOut,
  Pencil,
  PenTool,
  QrCode,
  ShieldAlert,
} from "lucide-vue-next";
import { normalizeNoteLabel, type ChatGetOutput } from "@dropnote/contracts";
import BaseModal from "~/components/BaseModal.vue";
import SafetySheet from "~/components/matchbox/SafetySheet.vue";
import SparkCodeModal from "~/components/drawcode/SparkCodeModal.vue";

defineProps<{
  chatId: string;
  chatState: ChatGetOutput;
  peerLabel: string;
  defaultPeerLabel: string;
  waitingForJoin: boolean;
  optionsOpen: boolean;
  togglingArchive: boolean;
  safetyOpen: boolean;
  slipModalOpen: boolean;
  isEditingNote: boolean;
  editNoteDraft: string;
  savingNote: boolean;
  leaveOpen: boolean;
  leavingChat: boolean;
  isRenamingChat: boolean;
  renameChatDraft: string;
  savingRename: boolean;
  confirmDeleteOpen: boolean;
  deletingMessage: boolean;
}>();

const emit = defineEmits<{
  "update:optionsOpen": [value: boolean];
  "update:safetyOpen": [value: boolean];
  "update:slipModalOpen": [value: boolean];
  "update:isEditingNote": [value: boolean];
  "update:editNoteDraft": [value: string];
  "update:leaveOpen": [value: boolean];
  "update:isRenamingChat": [value: boolean];
  "update:renameChatDraft": [value: string];
  openRename: [];
  openSlip: [];
  openEditNote: [];
  toggleArchive: [];
  openSafety: [];
  openLeave: [];
  blocked: [];
  saveNote: [];
  leave: [];
  saveRename: [];
  closeConfirmDelete: [];
  confirmDelete: [];
}>();
</script>

<template>
  <BaseModal
    :open="optionsOpen"
    label="Chat options"
    variant="sheet"
    backdrop-class="bg-black/60 backdrop-blur-sm"
    panel-class="space-y-1 p-4"
    @close="emit('update:optionsOpen', false)"
  >
    <p class="truncate px-2 pb-2 font-display text-sm font-bold text-foreground">
      {{ peerLabel }}
    </p>
    <button
      type="button"
      class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground hover:bg-secondary"
      @click="emit('openRename')"
    >
      <Pencil class="size-4 text-primary" aria-hidden="true" />
      <span>Rename privately</span>
    </button>
    <button
      v-if="chatState.chat.kind === 'note' && chatState.role === 'a' && chatState.chat.short_id"
      type="button"
      class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground hover:bg-secondary"
      @click="emit('openSlip')"
    >
      <PenTool v-if="chatState.chat.doodle_hex" class="size-4 text-primary" aria-hidden="true" />
      <QrCode v-else class="size-4 text-primary" aria-hidden="true" />
      <span>{{ chatState.chat.doodle_hex ? "Show DropCode & QR" : "Show Note QR" }}</span>
    </button>
    <button
      v-if="chatState.chat.kind === 'note' && chatState.role === 'a' && waitingForJoin"
      type="button"
      class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground hover:bg-secondary"
      @click="emit('openEditNote')"
    >
      <Pencil class="size-4 text-primary" aria-hidden="true" />
      <span>Edit Secret Note</span>
    </button>
    <button
      type="button"
      :disabled="togglingArchive"
      class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground hover:bg-secondary disabled:opacity-50"
      @click="emit('toggleArchive')"
    >
      <ArchiveRestore v-if="chatState.chat.archived" class="size-4 text-primary" aria-hidden="true" />
      <Archive v-else class="size-4 text-primary" aria-hidden="true" />
      <span>{{ chatState.chat.archived ? "Restore from archive" : "Archive chat" }}</span>
    </button>
    <button
      type="button"
      class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground hover:bg-secondary"
      @click="emit('openSafety')"
    >
      <ShieldAlert class="size-4 text-amber-500" aria-hidden="true" />
      <span>Safety · Report or Block</span>
    </button>
    <button
      type="button"
      class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-destructive hover:bg-destructive/10"
      @click="emit('openLeave')"
    >
      <LogOut class="size-4" aria-hidden="true" />
      <span>
        {{
          chatState.chat.kind === "contact"
            ? "Remove contact"
            : waitingForJoin
              ? "Cancel note"
              : "Leave / Delete chat"
        }}
      </span>
    </button>
  </BaseModal>

  <SafetySheet
    :open="safetyOpen"
    :target-id="chatId"
    target-kind="thread"
    :target-label="peerLabel"
    @close="emit('update:safetyOpen', false)"
    @blocked="emit('blocked')"
  />

  <SparkCodeModal
    v-if="chatState.chat.short_id"
    :open="slipModalOpen"
    :short-id="chatState.chat.short_id"
    :doodle-hex="chatState.chat.doodle_hex"
    :title="normalizeNoteLabel(chatState.chat.label)"
    :message="chatState.chat.opener_message"
    @close="emit('update:slipModalOpen', false)"
  />

  <BaseModal
    :open="isEditingNote"
    label="Edit Secret Note"
    variant="dialog"
    panel-class="max-w-md p-5 space-y-4"
    @close="emit('update:isEditingNote', false)"
  >
    <div class="space-y-1">
      <h3 class="font-display text-base font-bold text-foreground">Edit Secret Note</h3>
      <p class="text-xs text-muted-foreground">
        Update the secret note revealed when someone unlocks this Note.
      </p>
    </div>
    <div class="space-y-1.5">
      <textarea
        :value="editNoteDraft"
        rows="4"
        maxlength="280"
        placeholder="Write your secret note…"
        class="w-full resize-none rounded-xl border border-border bg-background p-3 text-base text-foreground outline-none focus:border-primary placeholder:text-muted-foreground/60 sm:text-sm"
        @input="emit('update:editNoteDraft', ($event.target as HTMLTextAreaElement).value)"
      />
      <div class="flex justify-between text-[11px] text-muted-foreground tabular-nums">
        <span>Max 280 characters</span>
        <span>{{ editNoteDraft.length }}/280</span>
      </div>
    </div>
    <div class="flex justify-end gap-2 pt-2 border-t border-border">
      <button
        type="button"
        class="rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="emit('update:isEditingNote', false)"
      >
        Cancel
      </button>
      <button
        type="button"
        :disabled="!editNoteDraft.trim() || savingNote"
        class="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
        @click="emit('saveNote')"
      >
        {{ savingNote ? "Saving…" : "Save Note" }}
      </button>
    </div>
  </BaseModal>

  <BaseModal
    :open="leaveOpen"
    label="Leave conversation"
    variant="dialog"
    panel-class="max-w-sm p-5 space-y-4"
    @close="emit('update:leaveOpen', false)"
  >
    <div class="space-y-1.5">
      <h3 class="font-display text-base font-bold text-foreground">
        {{ chatState.chat.kind === "contact" ? "Remove contact?" : "Leave this chat?" }}
      </h3>
      <p class="text-xs leading-relaxed text-muted-foreground">
        {{
          waitingForJoin
            ? "This cancels the pending note and removes it permanently."
            : chatState.chat.peer_left
              ? "Since the other person already left, this deletes the conversation permanently."
              : "This deletes only your copy of the conversation. The other person will see that you left until they delete theirs or inactivity expires."
        }}
      </p>
    </div>
    <div class="flex justify-end gap-2 border-t border-border pt-3">
      <button
        type="button"
        class="rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="emit('update:leaveOpen', false)"
      >
        Cancel
      </button>
      <button
        type="button"
        :disabled="leavingChat"
        class="rounded-xl bg-destructive px-4 py-2 text-xs font-bold text-destructive-foreground hover:opacity-90 disabled:opacity-50"
        @click="emit('leave')"
      >
        {{ leavingChat ? "Leaving…" : "Yes, leave" }}
      </button>
    </div>
  </BaseModal>

  <BaseModal
    :open="isRenamingChat"
    label="Rename conversation"
    variant="dialog"
    panel-class="max-w-md p-5 space-y-4"
    @close="emit('update:isRenamingChat', false)"
  >
    <div class="space-y-1">
      <h3 class="font-display text-base font-bold text-foreground">Rename privately</h3>
      <p class="text-xs text-muted-foreground">
        Only visible to you. Leave blank to restore the default title.
      </p>
    </div>
    <div class="space-y-1.5">
      <input
        :value="renameChatDraft"
        type="text"
        maxlength="60"
        :placeholder="defaultPeerLabel"
        class="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-base text-foreground outline-none focus:border-primary placeholder:text-muted-foreground/60 sm:text-sm"
        @input="emit('update:renameChatDraft', ($event.target as HTMLInputElement).value)"
        @keydown.enter.prevent="emit('saveRename')"
      />
      <div class="flex justify-between text-[11px] text-muted-foreground tabular-nums">
        <span>Synced across your devices</span>
        <span>{{ renameChatDraft.length }}/60</span>
      </div>
    </div>
    <div class="flex justify-end gap-2 border-t border-border pt-2">
      <button
        type="button"
        class="rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="emit('update:isRenamingChat', false)"
      >
        Cancel
      </button>
      <button
        type="button"
        :disabled="savingRename"
        class="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
        @click="emit('saveRename')"
      >
        {{ savingRename ? "Saving…" : renameChatDraft.trim() ? "Save title" : "Reset title" }}
      </button>
    </div>
  </BaseModal>

  <BaseModal
    :open="confirmDeleteOpen"
    label="Delete message"
    variant="dialog"
    panel-class="max-w-sm p-5 space-y-4"
    @close="emit('closeConfirmDelete')"
  >
    <div class="space-y-1.5">
      <h3 class="font-display text-base font-bold text-foreground">Delete this message?</h3>
      <p class="text-xs leading-relaxed text-muted-foreground">
        The message text will be permanently erased for both people and replaced with a deleted notice.
      </p>
    </div>
    <div class="flex justify-end gap-2 border-t border-border pt-3">
      <button
        type="button"
        class="rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="emit('closeConfirmDelete')"
      >
        Cancel
      </button>
      <button
        type="button"
        :disabled="deletingMessage"
        class="rounded-xl bg-destructive px-4 py-2 text-xs font-bold text-destructive-foreground hover:opacity-90 disabled:opacity-50"
        @click="emit('confirmDelete')"
      >
        {{ deletingMessage ? "Deleting…" : "Delete" }}
      </button>
    </div>
  </BaseModal>
</template>
