<script setup lang="ts">
import { ref, computed, watch, onMounted } from "vue";
import { Check, Copy, PenTool, QrCode, Share2 } from "lucide-vue-next";
import QRCodeView from "~/components/matchbox/QRCodeView.vue";
import PrintableDropCard from "~/components/drawcode/PrintableDropCard.vue";
import { useCopyFeedback } from "~/composables/useCopyFeedback";

const props = defineProps<{
  shortId: string;
  doodleHex?: string | null;
  title?: string | null;
  message?: string | null;
}>();

const hasDrawCode = computed(() => Boolean(props.doodleHex));
const mode = ref<"paper" | "qr">(props.doodleHex ? "paper" : "qr");

watch(
  () => props.doodleHex,
  (val) => {
    mode.value = val ? "paper" : "qr";
  },
);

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
      text: "Scan to join our 48h chat",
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
      v-if="hasDrawCode"
      role="tablist"
      aria-label="Spark display mode"
      class="grid grid-cols-2 rounded-xl border border-border bg-secondary/70 p-1"
    >
      <button
        type="button"
        role="tab"
        :aria-selected="mode === 'paper'"
        :class="[
          'theme-motion flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold',
          mode === 'paper'
            ? 'bg-card text-foreground shadow-xs'
            : 'text-muted-foreground hover:text-foreground',
        ]"
        @click="mode = 'paper'"
      >
        <PenTool class="size-3.5 text-primary" aria-hidden="true" />
        <span>Paper DrawCode</span>
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="mode === 'qr'"
        :class="[
          'theme-motion flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold',
          mode === 'qr'
            ? 'bg-card text-foreground shadow-xs'
            : 'text-muted-foreground hover:text-foreground',
        ]"
        @click="mode = 'qr'"
      >
        <QrCode class="size-3.5 text-primary" aria-hidden="true" />
        <span>QR Code</span>
      </button>
    </div>

    <PrintableDropCard
      v-if="mode === 'paper' && doodleHex"
      :short-id="shortId"
      :bitmap-hex="doodleHex"
      :title="title || 'Hand-Drawn Spark'"
      :message="message || 'Scan this Paper DrawCode to open our 48h chat.'"
    />

    <div v-else class="surface-card flex flex-col items-center gap-4 p-5 text-center">
      <div class="space-y-1">
        <p class="font-mono text-xs font-semibold uppercase tracking-widest text-primary">
          Spark · 6-Digit Code #{{ shortId }}
        </p>
        <p v-if="message" class="text-sm italic text-muted-foreground">“{{ message }}”</p>
      </div>

      <QRCodeView :value="shareUrl" :size="220" label="Scan with camera or Matchbox Scan" />

      <div class="flex w-full gap-2">
        <button
          type="button"
          class="theme-motion flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          @click="copyText(shareUrl, 'Spark link copied')"
        >
          <Check v-if="copied" class="size-3.5 text-emerald-500" />
          <Copy v-else class="size-3.5" />
          <span>{{ copied ? "Copied" : "Copy link" }}</span>
        </button>
        <button
          type="button"
          class="theme-motion flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          @click="handleShare"
        >
          <Share2 class="size-3.5" />
          <span>Share</span>
        </button>
      </div>
    </div>
  </div>
</template>
