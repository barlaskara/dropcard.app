<script setup lang="ts">
import { WifiOff } from "lucide-vue-next";
import { useOnlineStatus } from "~/composables/useOnlineStatus";

const isOnline = useOnlineStatus();
</script>

<template>
  <div
    v-if="!isOnline"
    role="status"
    aria-live="polite"
    class="fixed bottom-24 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500 px-3 py-2 text-xs font-semibold text-zinc-950 shadow-lift md:bottom-20 print:hidden"
  >
    <WifiOff class="size-3.5" aria-hidden="true" />
    <span>Offline — Cached slips &amp; chats active</span>
  </div>
</template>
