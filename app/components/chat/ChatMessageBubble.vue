<script setup lang="ts">
import { Ban, Lock, Pencil, Trash2 } from "lucide-vue-next";
import type { CachedChatMessage } from "~/utils/chat-cache";
import { clockTime } from "~~/shared/matchbox/time";
import { cn } from "~~/shared/utils";

defineProps<{
  message: CachedChatMessage;
  isMine: boolean;
  isSecretNote: boolean;
  canEditSecretNote: boolean;
  canMutate: boolean;
  isEditing: boolean;
  actionsVisible: boolean;
}>();

const emit = defineEmits<{
  toggleActions: [message: CachedChatMessage];
  edit: [message: CachedChatMessage];
  delete: [message: CachedChatMessage];
  editSecretNote: [];
}>();
</script>

<template>
  <div
    :class="
      cn(
        'group max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm',
        message.deleted_at
          ? cn(
              'border border-border/70 bg-muted/50 text-muted-foreground',
              isMine ? 'ml-auto rounded-br-md' : 'rounded-bl-md',
            )
          : isMine
            ? 'ml-auto rounded-br-md bg-primary font-medium text-primary-foreground'
            : 'rounded-bl-md border border-border bg-card text-card-foreground',
        isEditing && 'ring-2 ring-primary/50 ring-offset-2 ring-offset-background',
      )
    "
    @click="emit('toggleActions', message)"
  >
    <template v-if="message.deleted_at">
      <p class="flex items-center gap-1.5 text-xs italic text-muted-foreground">
        <Ban class="size-3.5 shrink-0 opacity-75" aria-hidden="true" />
        <span>This message was deleted</span>
      </p>
      <span class="mt-1 block text-[10px] tabular-nums text-muted-foreground/80">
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
          class="ml-2 opacity-80 hover:opacity-100"
          title="Edit secret note"
          aria-label="Edit secret note"
          @click="emit('editSecretNote')"
        >
          <Pencil class="size-3" aria-hidden="true" />
        </button>
      </span>
      <p class="whitespace-pre-wrap break-words text-pretty leading-relaxed">
        {{ message.body }}
      </p>
      <div class="mt-1 flex items-center justify-between gap-2">
        <span
          :class="
            cn(
              'text-[10px] tabular-nums',
              isMine ? 'text-primary-foreground/70' : 'text-muted-foreground',
            )
          "
        >
          {{ clockTime(new Date(message.created_at).getTime()) }}
          <span v-if="message.edited_at" class="ml-1 opacity-90">· Edited</span>
        </span>
        <div
          v-if="canMutate"
          :class="
            cn(
              'flex items-center gap-0.5 transition-opacity print:hidden',
              actionsVisible
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
            )
          "
          @click.stop
        >
          <button
            type="button"
            class="grid size-6 place-items-center rounded-md text-primary-foreground/75 transition-colors hover:bg-primary-foreground/15 hover:text-primary-foreground"
            title="Edit message"
            aria-label="Edit message"
            @click="emit('edit', message)"
          >
            <Pencil class="size-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="grid size-6 place-items-center rounded-md text-primary-foreground/75 transition-colors hover:bg-primary-foreground/15 hover:text-primary-foreground"
            title="Delete message"
            aria-label="Delete message"
            @click="emit('delete', message)"
          >
            <Trash2 class="size-3" aria-hidden="true" />
          </button>
        </div>
      </div>
    </template>
  </div>
</template>
