<script setup lang="ts">
import { computed } from "vue";
import { Mail, MapPin, MessageCircle, QrCode, X } from "lucide-vue-next";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import PresenceDot from "~/components/matchbox/PresenceDot.vue";
import WaveButton from "~/components/matchbox/WaveButton.vue";
import { GENDER_LABELS, type Peer } from "~~/shared/matchbox/types";
import { timeAgo } from "~~/shared/matchbox/time";

export type RadarPeerView = Peer;

const props = defineProps<{
  peer: RadarPeerView;
  waveSent: boolean;
  waveBusy?: boolean;
}>();

const emit = defineEmits<{
  pass: [];
  wave: [peerId: string];
  openDm: [peer: RadarPeerView];
}>();

const distanceText = computed(() => {
  if (props.peer.distanceKm == null) return null;
  if (props.peer.distanceKm < 1) return "< 1 km away";
  return `${props.peer.distanceKm.toFixed(1)} km away`;
});

const sharedVenueNames = computed(() =>
  (props.peer.sharedSpaces ?? [])
    .filter((s) => s.id !== "open")
    .map((s) => s.name),
);

const spaceBadgeText = computed(() => {
  if (sharedVenueNames.value.length > 0) {
    return sharedVenueNames.value.slice(0, 2).join(" · ");
  }
  return distanceText.value ?? "Open Nearby";
});

const isVenuePeer = computed(() => sharedVenueNames.value.length > 0);

const metaLine = computed(() => {
  const parts: string[] = [];
  if (props.peer.gender) parts.push(GENDER_LABELS[props.peer.gender]);
  if (isVenuePeer.value && distanceText.value) {
    parts.push(distanceText.value);
  } else if (!isVenuePeer.value && props.peer.locationLabel) {
    parts.push(props.peer.locationLabel);
  }
  return parts.join(" · ");
});

const visibleInterests = computed(() => (props.peer.interests ?? []).slice(0, 4));
</script>

<template>
  <article class="surface-card overflow-hidden">
    <!-- Portrait / Avatar Stage -->
    <div class="relative grid place-items-center border-b border-border bg-secondary/40 px-6 py-9">
      <CartoonAvatar
        :seed="peer.avatarSeed"
        :size="168"
        :fuzz="peer.anonymity"
        :config="peer.avatarConfig ?? undefined"
        :image-url="peer.avatarMode === 'photo' ? (peer.photoUrl ?? undefined) : undefined"
      />
      <div class="absolute top-3 left-3">
        <PresenceDot :presence="peer.presence" />
      </div>
      <span
        class="absolute top-3 right-3 inline-flex max-w-[60%] items-center gap-1 rounded-lg border border-border bg-background/85 px-2.5 py-1 text-[11px] font-medium text-foreground tabular-nums backdrop-blur-sm"
      >
        <QrCode v-if="isVenuePeer" class="size-3 shrink-0 text-primary" aria-hidden="true" />
        <MapPin v-else class="size-3 shrink-0 text-primary" aria-hidden="true" />
        <span class="truncate">{{ spaceBadgeText }}</span>
      </span>
    </div>

    <!-- Profile Details -->
    <div class="space-y-3.5 p-5">
      <div class="space-y-1">
        <div class="flex items-baseline justify-between gap-2">
          <h2 class="truncate font-display text-xl font-bold text-foreground">
            {{ peer.displayHint }}<span v-if="peer.age" class="font-semibold tabular-nums">, {{ peer.age }}</span>
          </h2>
          <span class="shrink-0 text-[11px] text-muted-foreground tabular-nums">
            {{ timeAgo(peer.lastSeenAt) }}
          </span>
        </div>
        <p v-if="metaLine" class="text-xs text-muted-foreground">
          {{ metaLine }}
        </p>
      </div>

      <p v-if="peer.bio" class="text-sm leading-relaxed text-foreground/90">
        {{ peer.bio }}
      </p>
      <p v-if="peer.caption" class="text-xs italic text-muted-foreground">
        “{{ peer.caption }}”
      </p>

      <p
        v-if="visibleInterests.length > 0"
        class="border-t border-border pt-2.5 text-xs font-medium text-muted-foreground"
      >
        {{ visibleInterests.join(" · ") }}
      </p>

      <!-- Action Bar (min 48px touch targets) -->
      <div class="flex items-center gap-2 pt-1">
        <button
          type="button"
          aria-label="Pass"
          class="theme-motion inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-border bg-secondary px-3 text-secondary-foreground hover:bg-secondary/80"
          @click="emit('pass')"
        >
          <X class="size-5" aria-hidden="true" />
        </button>

        <NuxtLink
          v-if="peer.mutualChatId"
          :to="`/chat/${peer.mutualChatId}`"
          class="theme-motion inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-soft hover:brightness-105"
        >
          <MessageCircle class="size-4" aria-hidden="true" />
          <span>Open Chat</span>
        </NuxtLink>

        <template v-else>
          <button
            type="button"
            :disabled="Boolean(peer.dmSentByMe)"
            class="theme-motion inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-50"
            @click="emit('openDm', peer)"
          >
            <Mail class="size-4" aria-hidden="true" />
            <span>{{ peer.dmSentByMe ? "DM sent" : "Direct Msg" }}</span>
          </button>

          <WaveButton
            :peer-id="peer.id"
            :sent="waveSent"
            :busy="waveBusy"
            class="flex-1"
            @wave="emit('wave', $event)"
          />
        </template>
      </div>
    </div>
  </article>
</template>
