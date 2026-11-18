<script setup lang="ts">
import { ref, watch } from "vue";
import QRCode from "qrcode";
import { cn } from "~~/shared/utils";

const props = withDefaults(
  defineProps<{
    value: string;
    size?: number;
    className?: string;
    label?: string;
  }>(),
  {
    size: 220,
    className: "",
  },
);

const src = ref<string | null>(null);

watch(
  () => [props.value, props.size] as const,
  ([val, sz], _prev, onCleanup) => {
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
  { immediate: true },
);
</script>

<template>
  <div :class="cn('inline-flex flex-col items-center gap-2', className)">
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
