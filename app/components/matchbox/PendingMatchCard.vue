<script setup lang="ts">
import { computed } from "vue";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import { useMatchbox } from "~/composables/useMatchbox";
import type { MatchRecord } from "~~/shared/matchbox/types";

const props = defineProps<{
  match: MatchRecord;
}>();

const { peer } = useMatchbox();
const p = computed(() => peer(props.match.peerId));
</script>

<template>
  <div v-if="p" class="surface-card flex items-center gap-3 border-amber-500/40 p-4">
    <CartoonAvatar :seed="p.avatarSeed" :size="48" :fuzz="p.anonymity" />
    <div class="min-w-0 flex-1">
      <p class="text-sm font-semibold">Pending match · {{ p.displayHint }}</p>
      <p class="text-xs text-muted-foreground">
        Waiting for a free slot. Nothing expires on its own to make room.
      </p>
    </div>
  </div>
</template>
