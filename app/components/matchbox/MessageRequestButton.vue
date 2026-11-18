<script setup lang="ts">
import { ref } from "vue";
import { Mail, X } from "lucide-vue-next";
import { toast } from "vue-sonner";
import { useMatchbox } from "~/composables/useMatchbox";
import type { Peer } from "~~/shared/matchbox/types";

const props = defineProps<{
  peer: Peer;
}>();

const { sendMessageRequest } = useMatchbox();
const note = ref("");
const open = ref(false);

function submit() {
  const { result } = sendMessageRequest(props.peer.id, note.value.trim());
  if (result === "no-balance") {
    toast.error("No Hi left to spend on a request.");
    return;
  }
  open.value = false;
  note.value = "";
  toast.success("Message request sent", {
    description: "They'll see your note and can open a chat directly.",
  });
}
</script>

<template>
  <button
    type="button"
    class="theme-motion inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary/35 bg-primary/10 px-4 text-xs font-semibold text-primary hover:bg-primary/15"
    @click="open = true"
  >
    <Mail class="size-4" aria-hidden="true" />
    <span>Send a direct message note</span>
  </button>

  <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center p-4">
    <div class="absolute inset-0 bg-black/75 backdrop-blur-sm" aria-hidden="true" @click="open = false" />
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Direct note request"
      class="animate-rise relative w-full max-w-md rounded-3xl border border-border bg-card p-6 text-card-foreground shadow-lift space-y-4"
    >
      <div class="flex items-start justify-between gap-3">
        <div>
          <h3 class="font-display text-lg font-bold text-foreground">Direct note request</h3>
          <p class="mt-1 text-xs leading-relaxed text-muted-foreground">
            A direct request skips the mutual step and asks for a conversation. Keep it thoughtful
            — they can decline without any pressure.
          </p>
        </div>
        <button
          type="button"
          aria-label="Close"
          class="rounded-full p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
          @click="open = false"
        >
          <X class="size-4" aria-hidden="true" />
        </button>
      </div>

      <div class="space-y-1.5">
        <label class="text-sm font-medium text-foreground" for="request-note">
          Your opening note
        </label>
        <textarea
          id="request-note"
          v-model="note"
          maxlength="180"
          rows="3"
          placeholder="I noticed your sketch at the cafe — would love to trade drawing tips."
          class="w-full resize-none rounded-xl border border-border bg-background p-3 text-sm text-foreground outline-none focus:border-ring placeholder:text-muted-foreground/60"
        />
        <p class="text-xs text-muted-foreground tabular-nums">{{ note.length }}/180 · costs 1 Hi</p>
      </div>

      <div class="flex justify-end gap-2">
        <button
          type="button"
          class="theme-motion min-h-11 rounded-xl border border-border px-4 text-sm text-muted-foreground hover:text-foreground"
          @click="open = false"
        >
          Cancel
        </button>
        <button
          type="button"
          :disabled="note.trim().length < 4"
          class="theme-motion min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-40"
          @click="submit"
        >
          Send request
        </button>
      </div>
    </div>
  </div>
</template>
