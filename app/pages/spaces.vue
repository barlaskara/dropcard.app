<script setup lang="ts">
import { computed } from "vue";
import { Loader2 } from "lucide-vue-next";
import AppShell from "~/components/matchbox/AppShell.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import SpacesManager from "~/components/matchbox/SpacesManager.vue";
import { useAuthed } from "~/composables/useAuthed";
import type { MatchPool } from "~~/shared/matchbox/types";

useSeoMeta({
  title: "Spaces & Host Mode — Matchbox",
  description:
    "Manage your checked-in spaces, pause or resume presence per space, or switch to Host Mode to create printable QR pools and matched-pair discounts.",
  ogTitle: "Spaces & Host Mode — Matchbox",
  ogDescription: "Manage local space check-ins or host printable QR match pools with paired order discounts.",
});

const route = useRoute();
const { authed, ready: authReady } = useAuthed();

const initialSubTab = computed<"spaces" | "host">(() =>
  route.query.mode === "host" ? "host" : "spaces",
);

function handleOpenRadar(_pool?: MatchPool) {
  void navigateTo("/radar");
}
</script>

<template>
  <AppShell title="Spaces" subtitle="Manage check-ins or host a space" :back="{ to: '/radar' }">
    <div
      v-if="!authReady"
      class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
    >
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Checking session…</span>
    </div>

    <RadarAuthGate
      v-else-if="!authed"
      title="Sign in to join or host Spaces"
      description="Venue pools, printed QR spaces, and Radar check-ins require a signed-in account."
    />

    <SpacesManager
      v-else
      :initial-sub-tab="initialSubTab"
      @open-radar="handleOpenRadar"
    />
  </AppShell>
</template>
