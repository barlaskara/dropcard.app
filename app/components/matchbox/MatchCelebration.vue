<script setup lang="ts">
import { computed } from "vue";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import MatchOfferBanner from "~/components/matchbox/MatchOfferBanner.vue";
import { MAX_ACTIVE_MATCHES, useMatchbox } from "~/composables/useMatchbox";
import type { Peer } from "~~/shared/matchbox/types";

const props = defineProps<{
  peer: Peer;
  variant: "mutual" | "pending";
}>();

const emit = defineEmits<{
  close: [];
}>();

const { state } = useMatchbox();
const me = computed(() => state.value.identity);
const peerPool = computed(() => state.value.pools.find((p) => p.id === props.peer.pool));
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
    <div class="absolute inset-0 bg-black/75 backdrop-blur-sm" aria-hidden="true" @click="emit('close')" />
    <div
      role="dialog"
      aria-modal="true"
      :aria-label="variant === 'mutual' ? 'It is mutual' : 'Pending match'"
      class="animate-pop relative w-full max-w-sm rounded-3xl border border-border bg-card p-6 text-center text-card-foreground shadow-lift space-y-4"
    >
      <div class="flex items-center justify-center gap-2">
        <CartoonAvatar
          :seed="me?.avatarSeed || me?.publicKeyHex || 'me-local'"
          :size="72"
          :config="me?.avatarConfig"
          :image-url="me?.avatarDataUrl"
        />
        <span class="text-2xl" aria-hidden="true">·</span>
        <CartoonAvatar :seed="peer.avatarSeed" :size="72" :fuzz="peer.anonymity * 0.4" />
      </div>

      <template v-if="variant === 'mutual'">
        <h2 class="font-display text-2xl font-bold">You both said Hi</h2>
        <p class="text-sm text-muted-foreground">
          Mutual, so the thread is open. If neither of you writes within 48 hours it quietly
          expires — no scores, no notifications to anyone else.
        </p>
        <MatchOfferBanner
          v-if="peerPool?.offer?.active"
          :pool="peerPool"
          :context-id="peer.id"
          compact
        />
        <NuxtLink
          to="/chats"
          class="theme-motion inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-5 font-semibold text-primary-foreground shadow-soft"
          @click="emit('close')"
        >
          Open chats
        </NuxtLink>
      </template>

      <template v-else>
        <h2 class="font-display text-2xl font-bold">Pending match</h2>
        <p class="text-sm text-muted-foreground">
          You're both in — but you're at {{ MAX_ACTIVE_MATCHES }}/{{ MAX_ACTIVE_MATCHES }} active
          matches. Nothing was dropped. This one waits until you free a slot yourself.
        </p>
        <NuxtLink
          to="/chats"
          class="theme-motion inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-5 font-semibold text-primary-foreground shadow-soft"
          @click="emit('close')"
        >
          Manage matches
        </NuxtLink>
      </template>

      <button
        type="button"
        class="theme-motion min-h-11 w-full rounded-xl border border-border text-sm hover:bg-surface-2"
        @click="emit('close')"
      >
        Stay on Radar
      </button>
    </div>
  </div>
</template>
