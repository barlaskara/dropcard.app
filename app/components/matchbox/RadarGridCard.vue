<script setup lang="ts">
import { computed } from "vue";
import { Mail, MapPin, MessageCircle, QrCode } from "lucide-vue-next";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import PresenceDot from "~/components/matchbox/PresenceDot.vue";
import WaveButton from "~/components/matchbox/WaveButton.vue";
import type { RadarPeerView } from "~/components/matchbox/RadarCard.vue";
import { GENDER_LABELS } from "~~/shared/matchbox/types";

const props = defineProps<{
  peer: RadarPeerView;
  waveSent: boolean;
  waveBusy?: boolean;
}>();

const emit = defineEmits<{
  wave: [peerId: string];
  openDm: [peer: RadarPeerView];
}>();

const distanceText = computed(() => {
  if (props.peer.distanceKm == null) return null;
  if (props.peer.distanceKm < 1) return "< 1 km";
  return `${props.peer.distanceKm.toFixed(1)} km`;
});

const sharedVenueName = computed(
  () => (props.peer.sharedSpaces ?? []).find((s) => s.id !== "open")?.name ?? null,
);

const subtitleLine = computed(() => {
  const parts: string[] = [];
  if (sharedVenueName.value) parts.push(sharedVenueName.value);
  else if (distanceText.value) parts.push(distanceText.value);
  if (props.peer.gender) parts.push(GENDER_LABELS[props.peer.gender]);
  if (sharedVenueName.value && distanceText.value) parts.push(distanceText.value);
  return parts.join(" · ");
});

const visibleInterests = computed(() => (props.peer.interests ?? []).slice(0, 3));
</script>

<template>
  <article class="surface-card flex flex-col justify-between gap-3 p-4 transition-colors hover:border-primary/40">
    <div class="space-y-2.5">
      <div class="flex items-start gap-3">
        <CartoonAvatar
          :seed="peer.avatarSeed"
          :size="56"
          :fuzz="peer.anonymity"
          :config="peer.avatarConfig ?? undefined"
          :image-url="peer.avatarMode === 'photo' ? (peer.photoUrl ?? undefined) : undefined"
        />
        <div class="min-w-0 flex-1">
          <div class="flex items-baseline justify-between gap-1.5">
            <h3 class="truncate font-display text-sm font-bold text-foreground">
              {{ peer.displayHint }}<span v-if="peer.age" class="font-semibold tabular-nums">, {{ peer.age }}</span>
            </h3>
            <PresenceDot :presence="peer.presence" />
          </div>
          <p v-if="subtitleLine" class="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
            <QrCode v-if="sharedVenueName" class="size-3 shrink-0 text-primary" aria-hidden="true" />
            <MapPin v-else-if="distanceText" class="size-3 shrink-0 text-primary" aria-hidden="true" />
            <span class="truncate">{{ subtitleLine }}</span>
          </p>
          <p v-if="peer.bio" class="mt-1 line-clamp-2 text-xs text-foreground/85">
            {{ peer.bio }}
          </p>
          <p v-else-if="peer.caption" class="mt-1 line-clamp-2 text-xs italic text-muted-foreground">
            “{{ peer.caption }}”
          </p>
        </div>
      </div>

      <p
        v-if="visibleInterests.length > 0"
        class="truncate border-t border-border/70 pt-2 text-[11px] text-muted-foreground"
      >
        {{ visibleInterests.join(" · ") }}
      </p>
    </div>

    <NuxtLink
      v-if="peer.mutualChatId"
      :to="`/chat/${peer.mutualChatId}`"
      class="theme-motion inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white shadow-soft"
    >
      <MessageCircle class="size-3.5" aria-hidden="true" />
      <span>Open Chat</span>
    </NuxtLink>

    <div v-else class="grid grid-cols-2 gap-2">
      <button
        type="button"
        :disabled="Boolean(peer.dmSentByMe)"
        class="theme-motion inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-2.5 text-xs font-semibold text-primary hover:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-50"
        @click="emit('openDm', peer)"
      >
        <Mail class="size-3.5" aria-hidden="true" />
        <span>{{ peer.dmSentByMe ? "DM sent" : "DM" }}</span>
      </button>

      <WaveButton
        :peer-id="peer.id"
        :sent="waveSent"
        :busy="waveBusy"
        size="sm"
        class="min-h-11"
        @wave="emit('wave', $event)"
      />
    </div>
  </article>
</template>
