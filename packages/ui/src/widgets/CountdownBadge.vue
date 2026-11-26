<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";

const props = defineProps<{
  expiresAt: string | null;
}>();

const now = ref<number | null>(null);
let timer: ReturnType<typeof setInterval> | null = null;

onMounted(() => {
  now.value = Date.now();
  timer = setInterval(() => {
    now.value = Date.now();
  }, 1000);
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
});

const diff = computed(() => {
  if (!props.expiresAt || now.value === null) return null;
  return Math.max(0, new Date(props.expiresAt).getTime() - now.value);
});

const expired = computed(() => diff.value !== null && diff.value <= 0);
const label = computed(() => {
  if (diff.value === null) return "--:--:--";
  if (expired.value) return "Expired";
  const h = Math.floor(diff.value / 3_600_000);
  const m = Math.floor((diff.value % 3_600_000) / 60_000);
  const s = Math.floor((diff.value % 60_000) / 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
});
</script>

<template>
  <div
    v-if="expiresAt"
    :class="[
      'inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium font-display tabular-nums',
      expired
        ? 'bg-pulse/20 text-pulse ring-1 ring-pulse/30'
        : 'bg-pulse/10 text-pulse ring-1 ring-pulse/20',
    ]"
  >
    <span class="size-1.5 rounded-full bg-pulse animate-pulse" />
    {{ label }}
  </div>
</template>
