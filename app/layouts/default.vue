<script setup lang="ts">
import { computed } from "vue";
import BottomNav from "~/components/BottomNav.vue";
import ThemeToggle from "~/components/ThemeToggle.vue";
import OfflineIndicator from "~/components/matchbox/OfflineIndicator.vue";
import { useMobileKeyboard } from "~/composables/useMobileKeyboard";
import { isMainNavPath } from "~/utils/navigation";

const route = useRoute();
const { isKeyboardOpen } = useMobileKeyboard();
const isChatThread = computed(() => route.path.startsWith("/chat/"));
const showThemeToggle = computed(() => isMainNavPath(route.path));
</script>

<template>
  <div class="min-h-screen bg-night text-ink font-sans">
    <ClientOnly>
      <ThemeToggle v-if="showThemeToggle" />
      <OfflineIndicator />
    </ClientOnly>
    <div :class="isKeyboardOpen || isChatThread ? 'pb-0' : 'pb-24 print:pb-0'">
      <slot />
    </div>
    <BottomNav v-if="!isChatThread" />
  </div>
</template>
