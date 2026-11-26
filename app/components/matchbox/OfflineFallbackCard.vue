<script setup lang="ts">
import { OfflineFallbackCard as UiOfflineFallbackCard } from "@dropnote/ui";
import { Flame, MessagesSquare, ScanLine, UserRound } from "lucide-vue-next";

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
  <UiOfflineFallbackCard
    :title="title"
    :description="description"
    :retrying="retrying"
    :show-quick-links="showQuickLinks"
    @retry="emit('retry')"
  >
    <template #quick-links>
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
    </template>
  </UiOfflineFallbackCard>
</template>
