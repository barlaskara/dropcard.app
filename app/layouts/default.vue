<script setup lang="ts">
import { computed } from "vue";
import BottomNav from "~/components/BottomNav.vue";
import ThemeToggle from "~/components/ThemeToggle.vue";
import OfflineIndicator from "~/components/matchbox/OfflineIndicator.vue";
import { useMobileKeyboard } from "~/composables/useMobileKeyboard";

const route = useRoute();
const { isKeyboardOpen } = useMobileKeyboard();
const isChatThread = computed(() => route.path.startsWith("/chat/"));
</script>

<template>
  <div class="min-h-screen bg-night text-ink font-sans">
    <ClientOnly>
      <ThemeToggle />
      <OfflineIndicator />
    </ClientOnly>
    <div :class="isKeyboardOpen || isChatThread ? 'pb-0' : 'pb-24 print:pb-0'">
      <slot />
    </div>
    <BottomNav />
  </div>
</template>
