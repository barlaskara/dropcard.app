<script setup lang="ts">
import { computed } from "vue";
import { WifiOff } from "lucide-vue-next";
import { useMobileKeyboard } from "~/composables/useMobileKeyboard";
import { useOnlineStatus } from "~/composables/useOnlineStatus";

const route = useRoute();
const isOnline = useOnlineStatus();
const { isKeyboardOpen } = useMobileKeyboard();
const isChatThread = computed(() => route.path.startsWith("/chat/"));
</script>

<template>
  <div
    v-if="!isOnline && !isKeyboardOpen"
    role="status"
    aria-live="polite"
    :class="[
      'fixed left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500 px-3 py-2 text-xs font-semibold text-zinc-950 shadow-lift print:hidden',
      isChatThread ? 'bottom-36 md:bottom-40' : 'bottom-24 md:bottom-20',
    ]"
  >
    <WifiOff class="size-3.5 shrink-0" aria-hidden="true" />
    <span>Offline — Cached DropCodes &amp; chats active</span>
  </div>
</template>
