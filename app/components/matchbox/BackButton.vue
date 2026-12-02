<script setup lang="ts">
import { ArrowLeft } from "lucide-vue-next";

const props = withDefaults(
  defineProps<{
    to?: string;
    label?: string;
    fallback?: string;
  }>(),
  {
    label: "Back",
    fallback: "/",
  },
);

const router = useRouter();

function goBack() {
  if (typeof window !== "undefined" && Boolean(window.history.state?.back)) {
    router.back();
    return;
  }
  void navigateTo(props.fallback);
}
</script>

<template>
  <NuxtLink
    v-if="to"
    :to="to"
    :aria-label="label"
    class="theme-motion inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border/70 bg-surface-2/70 px-2.5 text-xs font-semibold text-foreground hover:bg-secondary sm:text-sm"
  >
    <ArrowLeft class="size-4" aria-hidden="true" />
    <span class="hidden sm:inline">{{ label }}</span>
  </NuxtLink>
  <button
    v-else
    type="button"
    :aria-label="label"
    class="theme-motion inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border/70 bg-surface-2/70 px-2.5 text-xs font-semibold text-foreground hover:bg-secondary sm:text-sm"
    @click="goBack"
  >
    <ArrowLeft class="size-4" aria-hidden="true" />
    <span class="hidden sm:inline">{{ label }}</span>
  </button>
</template>
