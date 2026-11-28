<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { NuxtError } from "#app";
import BottomNav from "~/components/BottomNav.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import { isChunkLoadError, isNetworkOfflineError } from "~/utils/sanitize-error";

const props = defineProps<{
  error: NuxtError;
}>();

const route = useRoute();
const isOnline = useOnlineStatus();
const retrying = ref(false);

const isChunkError = computed(() => isChunkLoadError(props.error));
const isOfflineError = computed(
  () => !isChunkError.value && (!isOnline.value || isNetworkOfflineError(props.error)),
);
const isNotFound = computed(
  () => !isChunkError.value && !isOfflineError.value && props.error?.statusCode === 404,
);

watch(
  () => route.fullPath,
  (next, prev) => {
    if (next !== prev) {
      clearError();
    }
  },
);

async function handleRetryConnection() {
  if (isChunkError.value && typeof window !== "undefined") {
    window.location.reload();
    return;
  }
  if (retrying.value) return;
  retrying.value = true;
  try {
    const ok = await checkConnection();
    if (ok) {
      clearError();
    }
  } finally {
    retrying.value = false;
  }
}

function handleReloadApp() {
  if (typeof window !== "undefined") {
    window.location.reload();
  } else {
    clearError();
  }
}

function handleGoHome() {
  clearError({ redirect: "/" });
}
</script>

<template>
  <div class="flex min-h-screen flex-col justify-center bg-background px-4 pb-28 pt-10 text-foreground font-sans">
    <div v-if="isChunkError" class="mx-auto max-w-md text-center">
      <p class="mb-2 font-display text-sm uppercase tracking-widest text-primary">Update Ready</p>
      <h1 class="mb-3 font-display text-3xl font-bold text-foreground">
        DropNote has a new version.
      </h1>
      <p class="mb-6 text-sm text-muted-foreground">
        Reload once to fetch the latest app files and continue cleanly.
      </p>
      <button
        type="button"
        class="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-soft"
        @click="handleReloadApp"
      >
        Reload DropNote
      </button>
    </div>

    <div v-else-if="isOfflineError" class="mx-auto w-full max-w-md">
      <OfflineFallbackCard
        title="You are currently offline"
        description="This page could not be loaded without an internet connection. Use the menu below to switch to your cached Drop Studio, Scanner, or Saved Chats."
        :retrying="retrying"
        @retry="handleRetryConnection"
      />
    </div>

    <div v-else-if="isNotFound" class="mx-auto max-w-md text-center">
      <p class="mb-2 font-display text-sm uppercase tracking-widest text-primary">Lost Note</p>
      <h1 class="mb-3 font-display text-4xl font-bold text-foreground">This note doesn&apos;t exist.</h1>
      <p class="mb-6 text-sm text-muted-foreground">
        It may have expired, been claimed, or never existed at all.
      </p>
      <button
        type="button"
        class="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-soft"
        @click="handleGoHome"
      >
        Drop a new one
      </button>
    </div>

    <div v-else class="mx-auto max-w-md text-center">
      <h1 class="font-display text-2xl font-bold text-foreground">Something burned out.</h1>
      <p class="mt-2 text-sm text-muted-foreground">
        We couldn&apos;t open this view right now. Try again, or head back home.
      </p>
      <div class="mt-6 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          class="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-soft"
          @click="clearError()"
        >
          Try again
        </button>
        <button
          type="button"
          class="min-h-11 rounded-xl border border-border bg-secondary px-4 py-2 text-sm font-medium text-secondary-foreground"
          @click="handleGoHome"
        >
          Go home
        </button>
      </div>
    </div>

    <BottomNav />
  </div>
</template>
