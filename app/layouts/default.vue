<script setup lang="ts">
import BottomNav from "~/components/BottomNav.vue";
import ThemeToggle from "~/components/ThemeToggle.vue";
import OfflineIndicator from "~/components/matchbox/OfflineIndicator.vue";
</script>

<template>
  <div class="min-h-screen bg-night text-ink font-sans">
    <ClientOnly>
      <ThemeToggle />
      <OfflineIndicator />
    </ClientOnly>
    <div class="pb-24 print:pb-0">
      <slot />
    </div>
    <BottomNav />
  </div>
</template>
