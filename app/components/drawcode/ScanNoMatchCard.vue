<script setup lang="ts">
import { FileQuestion, RotateCcw } from "lucide-vue-next";

const emit = defineEmits<{
  reset: [];
}>();
</script>

<template>
  <div class="surface-card space-y-4 p-6 text-center">
    <div class="mx-auto flex size-14 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-500 dark:text-amber-400">
      <FileQuestion class="size-7" aria-hidden="true" />
    </div>

    <div>
      <h2 class="font-display text-lg font-bold text-foreground">
        No Matching Spark Found
      </h2>
      <p class="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
        Markers were locked, but this drawing did not match an active Spark in the pool.
      </p>
    </div>

    <div class="flex gap-2">
      <button
        type="button"
        class="theme-motion flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary text-xs font-bold text-primary-foreground"
        @click="emit('reset')"
      >
        <RotateCcw class="size-3.5" aria-hidden="true" />
        <span>Scan Again</span>
      </button>
      <NuxtLink
        to="/"
        class="theme-motion flex min-h-11 items-center justify-center rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
      >
        Drop a Spark
      </NuxtLink>
    </div>
  </div>
</template>
