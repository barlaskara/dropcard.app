<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import QRCode from "qrcode";

const props = withDefaults(
  defineProps<{
    value: string;
    size?: number;
    label?: string;
  }>(),
  {
    size: 220,
  },
);

const src = ref<string | null>(null);
const mounted = ref(false);

onMounted(() => {
  mounted.value = true;
});

watch(
  [mounted, () => props.value, () => props.size] as const,
  ([isMounted, val, sz], _prev, onCleanup) => {
    if (!isMounted || typeof window === "undefined") return;
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    if (!val) {
      src.value = null;
      return;
    }
    QRCode.toDataURL(val, { margin: 1, width: sz * 2, errorCorrectionLevel: "M" })
      .then((url) => {
        if (!cancelled) src.value = url;
      })
      .catch(() => {
        if (!cancelled) src.value = null;
      });
  },
);
</script>

<template>
  <div class="inline-flex flex-col items-center gap-2">
    <div
      class="grid place-items-center rounded-xl border border-border bg-white p-3"
      :style="{ width: `${size}px`, height: `${size}px` }"
    >
      <img
        v-if="src"
        :src="src"
        :alt="label ?? 'QR code'"
        :width="size - 24"
        :height="size - 24"
      />
      <div v-else class="size-full animate-pulse rounded-md bg-muted" />
    </div>
    <p v-if="label" class="text-xs text-muted-foreground">{{ label }}</p>
  </div>
</template>
