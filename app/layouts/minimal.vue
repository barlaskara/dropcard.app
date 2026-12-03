<script setup lang="ts">
import OfflineIndicator from "~/components/matchbox/OfflineIndicator.vue";
</script>

<template>
  <div class="min-h-screen bg-night text-ink font-sans">
    <ClientOnly>
      <OfflineIndicator />
    </ClientOnly>
    <slot />
  </div>
</template>
