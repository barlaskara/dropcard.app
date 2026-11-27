<script setup lang="ts">
import { Check, Copy, Share2 } from "lucide-vue-next";
import QRCodeView from "~/components/matchbox/QRCodeView.vue";
import { useMyContactCode } from "~/features/contacts/useMyContactCode";

withDefaults(
  defineProps<{
    embedded?: boolean;
  }>(),
  {
    embedded: false,
  },
);

const { shortId, url, failed, failedOffline, isOnline, copied, copyText, share } =
  useMyContactCode();
</script>

<template>
  <div
    :class="
      embedded
        ? 'flex flex-col items-center'
        : 'surface-card rounded-3xl p-6 flex flex-col items-center'
    "
  >
    <template v-if="!embedded">
      <p class="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground mb-1">
        Your code
      </p>
      <h3 class="font-display text-lg font-bold text-foreground mb-4">Scan to add me</h3>
    </template>

    <QRCodeView v-if="url" :value="url" :size="208" />
    <div
      v-else-if="failed"
      class="size-52 rounded-2xl border border-border bg-surface-2 p-4 flex items-center justify-center"
    >
      <p class="text-xs text-muted-foreground text-center leading-relaxed">
        {{
          failedOffline || !isOnline
            ? "You are currently offline. Connect to load your personal QR code."
            : "Could not generate your contact code right now. Please try again shortly."
        }}
      </p>
    </div>
    <div
      v-else
      class="size-52 rounded-2xl border border-border bg-surface-2 p-3 flex items-center justify-center"
    >
      <div class="size-full rounded-xl animate-pulse bg-border/40" />
    </div>

    <p
      v-if="shortId"
      class="font-mono tracking-[0.28em] text-sm mt-3 text-muted-foreground uppercase"
    >
      {{ shortId }}
    </p>

    <p class="text-xs text-muted-foreground text-center mt-2 text-pretty leading-relaxed">
      Show on screen to connect privately (like WhatsApp QR, without sharing your phone number).
      Permanent — no countdown. Anyone who scans this can send a request; once you accept, the chat stays open.
    </p>

    <div class="flex gap-2 mt-4 w-full">
      <button
        type="button"
        :disabled="!url"
        class="theme-motion flex-1 min-h-11 rounded-xl bg-primary text-primary-foreground font-semibold text-xs font-display flex items-center justify-center gap-2 disabled:opacity-50"
        @click="share"
      >
        <Share2 class="size-3.5" aria-hidden="true" /> Share
      </button>
      <button
        type="button"
        :disabled="!url"
        class="theme-motion flex-1 min-h-11 rounded-xl border border-border bg-surface-2 text-xs font-medium text-foreground flex items-center justify-center gap-2 hover:bg-surface-2/80 disabled:opacity-50"
        @click="copyText(url, 'Link copied')"
      >
        <Check v-if="copied" class="size-3.5 text-emerald-500" aria-hidden="true" />
        <Copy v-else class="size-3.5" aria-hidden="true" />
        {{ copied ? "Copied" : "Copy link" }}
      </button>
    </div>
  </div>
</template>
