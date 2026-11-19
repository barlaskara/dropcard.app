<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { ArrowRight, Check, Copy, MapPin, MessageCircle, RotateCcw, Share2 } from "lucide-vue-next";
import QRCodeView from "~/components/matchbox/QRCodeView.vue";
import PrintableDropCard from "~/components/drawcode/PrintableDropCard.vue";
import { useCopyFeedback } from "~/composables/useCopyFeedback";

const props = defineProps<{
  shortId: string;
  hex: string;
  message: string;
  pinLocation: boolean;
  hasCoords: boolean;
  radiusM: number;
  locationLabel: string;
  chatId?: string | null;
  canOpenChat?: boolean;
}>();

const emit = defineEmits<{
  openChat: [];
  testScan: [];
  resetNew: [];
}>();

const { copied, copyText } = useCopyFeedback(1500);
const origin = ref("");
onMounted(() => {
  origin.value = window.location.origin;
});
const shareUrl = computed(() =>
  origin.value ? `${origin.value}/n/${props.shortId}` : `/n/${props.shortId}`,
);

async function handleShare() {
  if (!navigator.share) {
    void copyText(shareUrl.value, "Link copied");
    return;
  }
  try {
    await navigator.share({
      title: "Matchbox Spark",
      text: "Scan to open our 48h chat",
      url: shareUrl.value,
    });
  } catch {
    /* dismissed */
  }
}
</script>

<template>
  <div class="space-y-4">
    <div
      v-if="pinLocation && hasCoords"
      class="surface-card flex items-center gap-2.5 border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-600 dark:text-emerald-400"
    >
      <MapPin class="size-4 shrink-0" aria-hidden="true" />
      <span>
        Location lock active: scanners must be within
        <strong>{{ radiusM >= 1000 ? `${radiusM / 1000} km` : `${radiusM} m` }}</strong>
        {{ locationLabel.trim() ? ` of ${locationLabel.trim()}` : "" }}.
      </span>
    </div>

    <div class="surface-card flex items-center justify-between gap-3 border-primary/30 bg-primary/5 px-4 py-3 text-xs">
      <div class="flex items-center gap-2 text-foreground">
        <MessageCircle class="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span>
          <strong>Pending chat opened.</strong> Waiting for someone to scan this
          {{ hex ? "slip" : "QR" }} and join.
        </span>
      </div>
      <button
        v-if="canOpenChat"
        type="button"
        class="shrink-0 font-bold text-primary hover:underline"
        @click="emit('openChat')"
      >
        {{ chatId ? "Open Chat →" : "Chats →" }}
      </button>
    </div>

    <PrintableDropCard
      v-if="hex"
      :short-id="shortId"
      :bitmap-hex="hex"
      title="Hand-Drawn Spark"
      :message="message"
    />

    <div v-else class="surface-card flex flex-col items-center gap-4 p-6 text-center">
      <div class="space-y-1">
        <p class="font-mono text-xs font-semibold uppercase tracking-widest text-primary">
          Spark · 6-Digit Code #{{ shortId }}
        </p>
        <p class="text-sm text-muted-foreground">“{{ message }}”</p>
      </div>

      <QRCodeView :value="shareUrl" :size="216" label="Scan with camera or Matchbox Scan" />

      <div class="flex w-full gap-2">
        <button
          type="button"
          class="theme-motion flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          @click="copyText(shareUrl, 'Spark link copied')"
        >
          <Check v-if="copied" class="size-3.5 text-emerald-500" />
          <Copy v-else class="size-3.5" />
          <span>{{ copied ? "Copied" : "Copy link" }}</span>
        </button>
        <button
          type="button"
          class="theme-motion flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          @click="handleShare"
        >
          <Share2 class="size-3.5" />
          <span>Share</span>
        </button>
      </div>
    </div>

    <div class="flex gap-2">
      <button
        v-if="canOpenChat"
        type="button"
        class="theme-motion flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft"
        @click="emit('openChat')"
      >
        <MessageCircle class="size-4" aria-hidden="true" />
        <span>Open Pending Chat</span>
      </button>

      <button
        v-if="hex"
        type="button"
        class="theme-motion flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-secondary text-sm font-bold text-secondary-foreground hover:bg-secondary/80"
        @click="emit('testScan')"
      >
        <span>Test Scan</span>
        <ArrowRight class="size-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="theme-motion flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="emit('resetNew')"
      >
        <RotateCcw class="size-3.5" aria-hidden="true" />
        <span>New</span>
      </button>
    </div>
  </div>
</template>
