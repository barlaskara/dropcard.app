<script setup lang="ts">
import { ArrowUp, Check, Lock, LogOut, Pencil, X } from "lucide-vue-next";
import type { ChatGetOutput } from "@dropnote/contracts";
import type { CachedChatMessage } from "~/utils/chat-cache";
import { cn } from "~~/shared/utils";

defineProps<{
  chatId: string;
  chatState: ChatGetOutput;
  isOnline: boolean;
  isKeyboardOpen: boolean;
  leavingChat: boolean;
  stepUpRequired: boolean;
  anonRepliesLimit: number | null;
  anonRepliesRemaining: number | null;
  authNextPath: string;
  draft: string;
  draftLinkError: string | null;
  editingMessage: CachedChatMessage | null;
  savingMessageEdit: boolean;
  registerInput: (el: HTMLTextAreaElement | null) => void;
}>();

const emit = defineEmits<{
  "update:draft": [value: string];
  submit: [];
  leaveChat: [];
  persistDraft: [];
  cancelEdit: [];
  focus: [];
  blur: [];
  keydown: [event: KeyboardEvent];
}>();
</script>

<template>
  <form
    :class="
      cn(
        'z-20 shrink-0 border-t border-border/60 bg-background/95 px-4 pt-2 backdrop-blur-xl print:hidden',
        isKeyboardOpen
          ? 'pb-[max(0.625rem,env(safe-area-inset-bottom))]'
          : 'pb-[calc(max(1.25rem,env(safe-area-inset-bottom))+1.25rem)] md:pb-6',
      )
    "
    @submit.prevent="emit('submit')"
  >
    <div
      v-if="chatState.chat.frozen"
      class="surface-card mx-auto flex max-w-md items-center justify-center gap-2 border-border bg-card/95 px-4 py-3 text-xs font-medium text-muted-foreground shadow-soft"
    >
      <Lock class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span>This conversation is no longer active.</span>
    </div>
    <div
      v-else-if="chatState.chat.peer_left"
      class="surface-card mx-auto flex max-w-md flex-col items-center gap-2.5 border-amber-500/35 bg-card/95 p-3.5 text-center shadow-soft"
    >
      <p class="text-xs leading-relaxed text-muted-foreground">
        {{
          chatState.chat.peer_deleted
            ? "This user and their messages were deleted. You can delete this chat whenever you want."
            : "The other person left this conversation. You can still read past messages or delete this chat."
        }}
      </p>
      <button
        type="button"
        :disabled="leavingChat"
        class="theme-motion flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/12 px-4 text-xs font-semibold text-destructive hover:bg-destructive/20 disabled:opacity-50"
        @click="emit('leaveChat')"
      >
        <LogOut class="size-3.5" aria-hidden="true" />
        <span>{{ leavingChat ? "Deleting…" : "Delete chat" }}</span>
      </button>
    </div>
    <div
      v-else-if="
        stepUpRequired &&
        anonRepliesLimit !== null &&
        anonRepliesRemaining === 0 &&
        !editingMessage
      "
      class="surface-card mx-auto flex max-w-md flex-col items-center gap-2.5 border-primary/35 bg-card/95 p-3.5 text-center shadow-soft"
    >
      <p class="text-xs leading-relaxed text-muted-foreground">
        You&apos;ve sent all <strong class="text-foreground">{{ anonRepliesLimit }} free replies</strong>.
        Verify once with Email or Passkey to keep chatting — your draft stays saved.
      </p>
      <NuxtLink
        :to="{ path: '/auth', query: { next: authNextPath } }"
        class="theme-motion flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-soft"
        @click="emit('persistDraft')"
      >
        <Lock class="size-3.5" aria-hidden="true" />
        <span>Sign in to continue</span>
      </NuxtLink>
    </div>
    <div v-else class="mx-auto max-w-2xl space-y-1.5">
      <div
        v-if="anonRepliesLimit !== null"
        class="flex items-center justify-between px-1 text-[11px] text-muted-foreground"
      >
        <span>{{ anonRepliesRemaining }} of {{ anonRepliesLimit }} free replies remaining</span>
        <NuxtLink
          :to="{ path: '/auth', query: { next: authNextPath } }"
          class="font-semibold text-primary hover:underline"
          @click="emit('persistDraft')"
        >
          Verify for unlimited
        </NuxtLink>
      </div>
      <div
        v-if="draftLinkError || draft.length >= 400"
        class="flex items-center justify-between gap-2 px-1 text-[11px]"
      >
        <span v-if="draftLinkError" class="font-medium text-destructive">
          {{ draftLinkError }}
        </span>
        <span v-else />
        <span
          v-if="draft.length >= 400"
          :class="
            cn(
              'shrink-0 tabular-nums',
              draft.length >= 480 ? 'font-semibold text-destructive' : 'text-muted-foreground',
            )
          "
        >
          {{ draft.length }}/500
        </span>
      </div>
      <div
        v-if="editingMessage"
        class="flex items-center justify-between gap-2 rounded-xl border border-primary/30 border-l-2 border-l-primary bg-secondary/80 px-3 py-2 text-xs"
      >
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
            <Pencil class="size-3 shrink-0" aria-hidden="true" />
            <span>Editing message</span>
          </div>
          <p class="truncate text-[11px] text-muted-foreground">
            {{ editingMessage.body }}
          </p>
        </div>
        <button
          type="button"
          class="grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-background/70 hover:text-foreground"
          title="Cancel editing"
          aria-label="Cancel editing"
          @click="emit('cancelEdit')"
        >
          <X class="size-3.5" aria-hidden="true" />
        </button>
      </div>
      <div class="surface-card flex items-end gap-2 bg-card/95 p-1.5 shadow-soft">
        <textarea
          :ref="(el) => registerInput(el as HTMLTextAreaElement | null)"
          :value="draft"
          rows="1"
          maxlength="500"
          enterkeyhint="enter"
          :disabled="!isOnline || savingMessageEdit"
          :placeholder="
            editingMessage
              ? 'Edit your message…'
              : isOnline
                ? 'Write a message…'
                : 'Offline — reconnect to reply'
          "
          class="chat-composer-input min-w-0 flex-1 border-0 bg-transparent px-3 py-2 text-base leading-snug text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-60 sm:text-sm"
          @input="emit('update:draft', ($event.target as HTMLTextAreaElement).value)"
          @focus="emit('focus')"
          @blur="emit('blur')"
          @keydown="emit('keydown', $event)"
        />
        <button
          type="submit"
          :disabled="
            !isOnline ||
            savingMessageEdit ||
            !draft.trim() ||
            Boolean(editingMessage && draft.trim() === editingMessage.body.trim())
          "
          class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-opacity disabled:opacity-40"
          :aria-label="editingMessage ? 'Save edited message' : 'Send'"
          @mousedown.prevent
        >
          <Check v-if="editingMessage" class="size-4" :stroke-width="3" />
          <ArrowUp v-else class="size-4" :stroke-width="3" />
        </button>
      </div>
    </div>
  </form>
</template>

<style scoped>
.chat-composer-input {
  field-sizing: content;
  height: auto;
  width: 100%;
  min-block-size: 2.5rem;
  max-block-size: calc(8.5lh + 1rem);
  overflow-y: auto;
  resize: none;
}
</style>
