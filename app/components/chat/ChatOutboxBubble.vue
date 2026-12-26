<script setup lang="ts">
import { RotateCw, X } from "lucide-vue-next";
import { cn } from "~~/shared/utils";

defineProps<{
  item: {
    clientId: string;
    body: string;
    created_at: string;
    status: "sending" | "failed";
    error?: string;
  };
}>();

const emit = defineEmits<{
  retry: [clientId: string];
  discard: [clientId: string];
}>();
</script>

<template>
  <div
    :class="
      cn(
        'ml-auto max-w-[82%] rounded-2xl rounded-br-md px-3.5 py-2.5 text-sm sm:max-w-[72%]',
        item.status === 'failed'
          ? 'border border-destructive/40 bg-destructive/12 text-foreground'
          : 'bg-primary/75 font-medium text-primary-foreground',
      )
    "
  >
    <p class="whitespace-pre-wrap break-words text-pretty leading-relaxed">{{ item.body }}</p>
    <div class="mt-1 flex items-center justify-end gap-2 text-[10px]">
      <span
        :class="item.status === 'failed' ? 'text-destructive' : 'text-primary-foreground/80'"
      >
        {{ item.status === "failed" ? item.error || "Failed to send" : "Sending…" }}
      </span>
      <template v-if="item.status === 'failed'">
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-md bg-background/80 px-2 py-0.5 font-semibold text-foreground hover:bg-background"
          @click="emit('retry', item.clientId)"
        >
          <RotateCw class="size-2.5" aria-hidden="true" />
          <span>Retry</span>
        </button>
        <button
          type="button"
          class="inline-flex items-center rounded-md p-0.5 text-muted-foreground hover:text-foreground"
          aria-label="Discard failed message"
          @click="emit('discard', item.clientId)"
        >
          <X class="size-3" aria-hidden="true" />
        </button>
      </template>
    </div>
  </div>
</template>
