<script setup lang="ts">
import ThemeToggle from "~/components/ThemeToggle.vue";
import OfflineIndicator from "~/components/matchbox/OfflineIndicator.vue";
</script>

<template>
  <div class="min-h-screen bg-night text-ink font-sans">
    <ClientOnly>
      <ThemeToggle />
      <OfflineIndicator />
    </ClientOnly>
    <slot />
  </div>
</template>
