<script setup lang="ts">
import { MessageCircle } from "lucide-vue-next";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import PresenceDot from "~/components/matchbox/PresenceDot.vue";
import HiButton from "~/components/matchbox/HiButton.vue";
import type { RadarPeerView } from "~/components/matchbox/RadarCard.vue";

defineProps<{
  peer: RadarPeerView;
  hiSent: boolean;
  hiBusy?: boolean;
}>();

const emit = defineEmits<{
  sayHi: [peerId: string];
}>();
</script>

<template>
  <article class="surface-card flex flex-col justify-between gap-3 p-4 transition-colors hover:border-primary/40">
    <div class="flex items-start gap-3">
      <CartoonAvatar :seed="peer.avatarSeed" :size="52" :fuzz="peer.anonymity" />
      <div class="min-w-0 flex-1">
        <h3 class="truncate text-sm font-semibold text-foreground">{{ peer.displayHint }}</h3>
        <p class="mt-0.5 line-clamp-2 text-xs text-muted-foreground">“{{ peer.caption }}”</p>
        <div class="mt-1.5">
          <PresenceDot :presence="peer.presence" />
        </div>
      </div>
    </div>
    <NuxtLink
      v-if="peer.mutualChatId"
      :to="`/chat/${peer.mutualChatId}`"
      class="theme-motion inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white shadow-soft"
    >
      <MessageCircle class="size-3.5" aria-hidden="true" />
      <span>Open Chat</span>
    </NuxtLink>
    <HiButton
      v-else
      :peer-id="peer.id"
      :sent="hiSent"
      :busy="hiBusy"
      size="sm"
      @say-hi="emit('sayHi', $event)"
    />
  </article>
</template>
