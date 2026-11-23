<script setup lang="ts">
import { Flame, MessagesSquare, RefreshCw, ScanLine, UserRound, WifiOff } from "lucide-vue-next";

withDefaults(
  defineProps<{
    title?: string;
    description?: string;
    retrying?: boolean;
    showQuickLinks?: boolean;
  }>(),
  {
    title: "You are currently offline",
    description:
      "This feature needs an internet connection. Your cached chats, scanner, and local identity are still available.",
    retrying: false,
    showQuickLinks: true,
  },
);

const emit = defineEmits<{
  retry: [];
}>();
</script>

<template>
  <section
    role="status"
    aria-live="polite"
    class="surface-card space-y-5 p-6 text-center sm:p-8"
  >
    <div class="mx-auto grid size-14 place-items-center rounded-2xl border border-amber-500/30 bg-amber-500/15 text-amber-500">
      <WifiOff class="size-7" aria-hidden="true" />
    </div>

    <div class="space-y-1.5">
      <h2 class="font-display text-xl font-bold text-foreground">
        {{ title }}
      </h2>
      <p class="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
        {{ description }}
      </p>
    </div>

    <div class="mx-auto flex max-w-xs flex-col gap-2">
      <button
        type="button"
        :disabled="retrying"
        class="theme-motion inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
        @click="emit('retry')"
      >
        <RefreshCw :class="['size-4', retrying && 'animate-spin']" aria-hidden="true" />
        <span>{{ retrying ? "Checking connection…" : "Retry connection" }}</span>
      </button>
    </div>

    <div v-if="showQuickLinks" class="space-y-2 border-t border-border pt-4 text-left">
      <p class="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Available offline
      </p>
      <div class="grid grid-cols-2 gap-2">
        <NuxtLink
          to="/chats"
          class="theme-motion flex min-h-11 items-center gap-2 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80"
        >
          <MessagesSquare class="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span class="truncate">Saved Chats</span>
        </NuxtLink>
        <NuxtLink
          to="/scan"
          class="theme-motion flex min-h-11 items-center gap-2 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80"
        >
          <ScanLine class="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span class="truncate">Camera Scan</span>
        </NuxtLink>
        <NuxtLink
          to="/"
          class="theme-motion flex min-h-11 items-center gap-2 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80"
        >
          <Flame class="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span class="truncate">Drop Studio</span>
        </NuxtLink>
        <NuxtLink
          to="/profile"
          class="theme-motion flex min-h-11 items-center gap-2 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80"
        >
          <UserRound class="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span class="truncate">Profile &amp; ID</span>
        </NuxtLink>
      </div>
    </div>
  </section>
</template>
