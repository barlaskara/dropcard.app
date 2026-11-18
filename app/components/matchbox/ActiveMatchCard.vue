<script setup lang="ts">
import { computed } from "vue";
import { TicketPercent } from "lucide-vue-next";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import { useMatchbox } from "~/composables/useMatchbox";
import { countdown } from "~~/shared/matchbox/time";
import { MATCH_EXPIRY_MS, type MatchRecord } from "~~/shared/matchbox/types";

const props = defineProps<{
  match: MatchRecord;
}>();

const router = useRouter();
const { peer, closeMatch, state } = useMatchbox();

const p = computed(() => peer(props.match.peerId));
const silent = computed(() => !props.match.lastMessageAt);
const peerPool = computed(() =>
  p.value ? state.value.pools.find((pool) => pool.id === p.value!.pool) : undefined,
);
const activeOffer = computed(() => (peerPool.value?.offer?.active ? peerPool.value.offer : undefined));

function openChat() {
  if (props.match.threadId) {
    void router.push(`/chat/${props.match.threadId}`);
  } else {
    void router.push("/chats");
  }
}
</script>

<template>
  <div v-if="p" class="surface-card flex flex-col gap-3 p-4">
    <div class="flex items-center gap-3">
      <CartoonAvatar :seed="p.avatarSeed" :size="48" :fuzz="p.anonymity * 0.5" />
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-semibold">{{ p.displayHint }}</p>
        <p class="truncate text-xs text-muted-foreground">
          {{
            silent
              ? `No messages yet · expires in ${countdown(match.createdAt + MATCH_EXPIRY_MS)}`
              : "Chat open"
          }}
        </p>
        <p
          v-if="activeOffer"
          class="mt-1 flex items-center gap-1 truncate text-[11px] font-semibold text-primary"
        >
          <TicketPercent class="size-3.5 shrink-0" aria-hidden="true" />
          <span>
            {{ activeOffer.discountLabel }} at {{ peerPool?.name }} · Code {{ activeOffer.code }}
          </span>
        </p>
      </div>
    </div>
    <div class="flex gap-2">
      <button
        type="button"
        class="theme-motion min-h-11 flex-1 rounded-xl bg-primary px-4 text-center text-sm font-semibold text-primary-foreground shadow-soft"
        @click="openChat"
      >
        Open chat
      </button>

      <button
        type="button"
        class="theme-motion min-h-11 rounded-xl border border-border px-4 text-sm text-muted-foreground hover:bg-surface-2 transition-colors"
        @click="closeMatch(match.id)"
      >
        Close
      </button>
    </div>
  </div>
</template>
