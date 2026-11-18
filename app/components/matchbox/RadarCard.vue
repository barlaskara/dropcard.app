<script setup lang="ts">
import { MessageCircle } from "lucide-vue-next";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import PresenceDot from "~/components/matchbox/PresenceDot.vue";
import HiButton from "~/components/matchbox/HiButton.vue";
import type { Peer } from "~~/shared/matchbox/types";
import { timeAgo } from "~~/shared/matchbox/time";

export interface RadarPeerView extends Peer {
  alreadySentByMe?: boolean;
  mutualChatId?: string | null;
}

defineProps<{
  peer: RadarPeerView;
  hiSent: boolean;
  hiBusy?: boolean;
  onSayHi?: (peerId: string) => void | Promise<void>;
}>();

const emit = defineEmits<{
  pass: [];
}>();
</script>

<template>
  <article class="surface-card overflow-hidden">
    <div class="relative grid place-items-center border-b border-border bg-secondary/40 px-6 py-10">
      <CartoonAvatar :seed="peer.avatarSeed" :size="160" :fuzz="peer.anonymity" />
      <span
        v-if="peer.anonymity > 0.4"
        class="absolute top-3 right-3 rounded-lg border border-border bg-background/85 px-2.5 py-1 text-[11px] font-medium text-muted-foreground backdrop-blur-sm"
      >
        Fuzzed presentation
      </span>
    </div>
    <div class="space-y-4 p-5">
      <div class="space-y-1">
        <div class="flex items-center justify-between gap-2">
          <h2 class="truncate font-display text-xl font-bold text-foreground">
            {{ peer.displayHint }}
          </h2>
          <PresenceDot :presence="peer.presence" />
        </div>
        <p class="text-sm italic text-muted-foreground">“{{ peer.caption }}”</p>
      </div>
      <div class="flex items-center justify-between border-t border-border pt-2.5 text-xs text-muted-foreground">
        <span class="font-mono">Visitor {{ peer.id.slice(0, 6) }}</span>
        <span>Seen {{ timeAgo(peer.lastSeenAt) }}</span>
      </div>
      <div class="flex items-center gap-2 pt-1">
        <button
          type="button"
          class="theme-motion min-h-12 flex-1 rounded-xl border border-border bg-secondary px-4 text-sm font-medium text-secondary-foreground hover:bg-secondary/80"
          @click="emit('pass')"
        >
          Not now
        </button>
        <NuxtLink
          v-if="peer.mutualChatId"
          :to="`/chat/${peer.mutualChatId}`"
          class="theme-motion inline-flex min-h-12 flex-[2] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-soft hover:brightness-105"
        >
          <MessageCircle class="size-4" aria-hidden="true" />
          <span>Open Mutual Chat</span>
        </NuxtLink>
        <HiButton
          v-else
          :peer-id="peer.id"
          :sent="hiSent"
          :busy="hiBusy"
          :on-say-hi="onSayHi"
          class-name="flex-[2]"
        />
      </div>
    </div>
  </article>
</template>
