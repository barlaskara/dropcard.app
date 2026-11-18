<script setup lang="ts">
import { ExternalLink, X } from "lucide-vue-next";
import BaseModal from "~/components/BaseModal.vue";
import SparkCodeDisplay from "~/components/drawcode/SparkCodeDisplay.vue";

defineProps<{
  open: boolean;
  shortId: string;
  doodleHex?: string | null;
  title?: string | null;
  message?: string | null;
}>();

const emit = defineEmits<{
  close: [];
}>();
</script>

<template>
  <BaseModal
    :open="open"
    :label="doodleHex ? 'Paper DrawCode & QR' : 'Spark QR Code'"
    variant="sheet"
    panel-class="max-h-[90vh] overflow-y-auto p-5 space-y-4"
    @close="emit('close')"
  >
    <div class="flex items-center justify-between gap-3">
      <div>
        <p class="font-display text-base font-bold text-foreground">
          {{ doodleHex ? "Paper DrawCode & QR" : "Spark QR Code" }}
        </p>
        <p class="text-xs text-muted-foreground">
          Show this slip or QR so someone nearby can scan and join.
        </p>
      </div>
      <button
        type="button"
        aria-label="Close slip preview"
        class="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-muted-foreground hover:text-foreground"
        @click="emit('close')"
      >
        <X class="size-4" aria-hidden="true" />
      </button>
    </div>

    <SparkCodeDisplay
      :short-id="shortId"
      :doodle-hex="doodleHex"
      :title="title"
      :message="message"
    />

    <div class="flex items-center justify-between border-t border-border pt-3 text-xs">
      <NuxtLink
        :to="`/n/${shortId}`"
        class="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
        @click="emit('close')"
      >
        <ExternalLink class="size-3.5" aria-hidden="true" />
        <span>Open full slip page</span>
      </NuxtLink>
      <button
        type="button"
        class="font-semibold text-muted-foreground hover:text-foreground"
        @click="emit('close')"
      >
        Done
      </button>
    </div>
  </BaseModal>
</template>
