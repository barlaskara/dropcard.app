<script setup lang="ts">
import { Ban, Copy, Lock, Pencil, Trash2 } from "lucide-vue-next";
import type { CachedChatMessage } from "~/utils/chat-cache";
import { clockTime } from "~~/shared/matchbox/time";
import { cn } from "~~/shared/utils";

withDefaults(
  defineProps<{
    message: CachedChatMessage;
    isMine: boolean;
    isSecretNote: boolean;
    canEditSecretNote: boolean;
    canMutate: boolean;
    isEditing: boolean;
    actionsVisible: boolean;
    isFirstInGroup?: boolean;
    isLastInGroup?: boolean;
    fullTimestamp?: string;
  }>(),
  {
    isFirstInGroup: true,
    isLastInGroup: true,
    fullTimestamp: "",
  },
);

const emit = defineEmits<{
  toggleActions: [message: CachedChatMessage];
  copy: [message: CachedChatMessage];
  edit: [message: CachedChatMessage];
  delete: [message: CachedChatMessage];
  editSecretNote: [];
}>();
</script>

<template>
  <div
    :class="
      cn(
        'flex flex-col',
        isMine ? 'items-end' : 'items-start',
        isFirstInGroup ? 'mt-3 first:mt-0' : 'mt-1',
      )
    "
  >
    <!-- Floating touch-friendly action bar -->
    <div
      v-if="actionsVisible && !message.deleted_at"
      role="toolbar"
      aria-label="Message actions"
      :class="
        cn(
          'animate-pop mb-1.5 inline-flex items-center gap-1 rounded-xl border border-border bg-popover p-1 shadow-soft print:hidden',
          isMine ? 'self-end' : 'self-start',
        )
      "
      @click.stop
    >
      <button
        type="button"
        class="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
        aria-label="Copy message"
        @click="emit('copy', message)"
      >
        <Copy class="size-3.5 text-muted-foreground" aria-hidden="true" />
        <span>Copy</span>
      </button>
      <button
        v-if="canMutate"
        type="button"
        class="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
        aria-label="Edit message"
        @click="emit('edit', message)"
      >
        <Pencil class="size-3.5 text-primary" aria-hidden="true" />
        <span>Edit</span>
      </button>
      <button
        v-if="canMutate"
        type="button"
        class="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/12"
        aria-label="Delete message"
        @click="emit('delete', message)"
      >
        <Trash2 class="size-3.5" aria-hidden="true" />
        <span>Delete</span>
      </button>
    </div>

    <div
      :class="
        cn(
          'group max-w-[82%] px-3.5 py-2.5 text-sm transition-shadow sm:max-w-[72%]',
          !message.deleted_at && 'cursor-pointer',
          message.deleted_at
            ? cn(
                'rounded-2xl border border-border/70 bg-muted/50 text-muted-foreground',
                isMine ? 'rounded-br-md' : 'rounded-bl-md',
              )
            : isMine
              ? cn(
                  'rounded-l-2xl bg-primary font-medium text-primary-foreground',
                  isFirstInGroup ? 'rounded-tr-2xl' : 'rounded-tr-md',
                  isLastInGroup && !isFirstInGroup ? 'rounded-br-2xl' : 'rounded-br-md',
                )
              : cn(
                  'rounded-r-2xl border border-border bg-card text-card-foreground',
                  isFirstInGroup ? 'rounded-tl-2xl' : 'rounded-tl-md',
                  isLastInGroup && !isFirstInGroup ? 'rounded-bl-2xl' : 'rounded-bl-md',
                ),
          actionsVisible && !message.deleted_at && 'ring-2 ring-ring/40',
          isEditing && 'ring-2 ring-primary/60 ring-offset-2 ring-offset-background',
        )
      "
      @click.stop="emit('toggleActions', message)"
    >
      <template v-if="message.deleted_at">
        <p class="flex items-center gap-1.5 text-xs italic text-muted-foreground">
          <Ban class="size-3.5 shrink-0 opacity-75" aria-hidden="true" />
          <span>This message was deleted</span>
        </p>
        <span
          :title="fullTimestamp || undefined"
          class="mt-1 block text-[10px] tabular-nums text-muted-foreground/80"
        >
          {{ clockTime(new Date(message.created_at).getTime()) }}
        </span>
      </template>
      <template v-else>
        <span
          v-if="isSecretNote"
          :class="
            cn(
              'mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider',
              isMine ? 'text-primary-foreground/80' : 'text-primary',
            )
          "
        >
          <span class="inline-flex items-center gap-1">
            <Lock class="size-2.5" aria-hidden="true" />
            <span>Secret note</span>
          </span>
          <button
            v-if="canEditSecretNote"
            type="button"
            class="ml-2 grid size-7 place-items-center rounded-md opacity-85 transition-opacity hover:opacity-100"
            title="Edit secret note"
            aria-label="Edit secret note"
            @click.stop="emit('editSecretNote')"
          >
            <Pencil class="size-3" aria-hidden="true" />
          </button>
        </span>
        <p class="whitespace-pre-wrap break-words text-pretty leading-relaxed">
          {{ message.body }}
        </p>
        <div class="mt-1 flex items-center justify-end gap-1.5">
          <span
            :title="fullTimestamp || undefined"
            :class="
              cn(
                'text-[10px] tabular-nums',
                isMine ? 'text-primary-foreground/75' : 'text-muted-foreground',
              )
            "
          >
            {{ clockTime(new Date(message.created_at).getTime()) }}
            <span v-if="message.edited_at" class="ml-1 opacity-90">· Edited</span>
          </span>
        </div>
      </template>
    </div>
  </div>
</template>
