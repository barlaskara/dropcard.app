<script setup lang="ts">
import type { NuxtError } from "#app";

const props = defineProps<{
  error: NuxtError;
}>();

const isNotFound = computed(() => props.error?.statusCode === 404);

function handleRetry() {
  clearError({ redirect: "/" });
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center bg-night px-6 text-ink font-sans">
    <div v-if="isNotFound" class="max-w-md text-center">
      <p class="text-flare font-display text-sm uppercase tracking-widest mb-2">Lost spark</p>
      <h1 class="font-display text-4xl text-ink mb-3">This note doesn't exist.</h1>
      <p class="text-ink-muted text-sm mb-6">
        It may have expired, been claimed, or never existed at all.
      </p>
      <button
        type="button"
        class="inline-flex items-center justify-center rounded-xl bg-flare text-night px-5 py-2.5 text-sm font-semibold"
        @click="handleRetry"
      >
        Drop a new one
      </button>
    </div>

    <div v-else class="max-w-md text-center">
      <h1 class="font-display text-2xl text-ink">Something burned out.</h1>
      <p class="mt-2 text-sm text-ink-muted">Try again, or head back home.</p>
      <div class="mt-6 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          class="rounded-xl bg-flare text-night px-4 py-2 text-sm font-semibold"
          @click="clearError()"
        >
          Try again
        </button>
        <button
          type="button"
          class="rounded-xl border border-white/10 px-4 py-2 text-sm font-medium text-ink"
          @click="handleRetry"
        >
          Go home
        </button>
      </div>
    </div>
  </div>
</template>
