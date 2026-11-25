<script setup lang="ts">
import { ref, watch } from "vue";
import { Loader2, Store } from "lucide-vue-next";
import AppShell from "~/components/matchbox/AppShell.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import RadarSpacesHeaderTabs from "~/components/matchbox/RadarSpacesHeaderTabs.vue";
import SpacesManager from "~/components/matchbox/SpacesManager.vue";
import { useAuthed } from "~/composables/useAuthed";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import type { MatchPool } from "~~/shared/matchbox/types";

useSeoMeta({
  title: "Spaces — DropNote",
  description:
    "Manage your checked-in Spaces, pause or resume symmetric presence, and check in by QR or Space code on dropnote.ch.",
  ogTitle: "Spaces — DropNote",
  ogDescription: "Manage checked-in Spaces and symmetric visibility on dropnote.ch.",
});

const route = useRoute();
const { authed, ready: authReady } = useAuthed();
const isOnline = useOnlineStatus();
const retrying = ref(false);

async function retryConnection() {
  if (retrying.value) return;
  retrying.value = true;
  try {
    await checkConnection();
  } finally {
    retrying.value = false;
  }
}

watch(
  () => route.query.mode,
  (mode) => {
    if (mode === "host") {
      void navigateTo("/host", { replace: true });
    } else if (mode === "create") {
      void navigateTo("/spaces/create", { replace: true });
    }
  },
  { immediate: true },
);

function handleOpenRadar(pool?: MatchPool) {
  void navigateTo({
    path: "/radar",
    query: pool ? { space: pool.id } : undefined,
  });
}
</script>

<template>
  <AppShell title="Spaces" subtitle="Your checked-in Spaces">
    <template v-if="authed" #right>
      <NuxtLink
        to="/host"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
      >
        <Store class="size-3.5 text-primary" aria-hidden="true" />
        <span>Host Mode</span>
      </NuxtLink>
    </template>

    <template v-if="authed" #tabs>
      <RadarSpacesHeaderTabs active="spaces" />
    </template>

    <OfflineFallbackCard
      v-if="!isOnline && (!authReady || !authed)"
      title="You are currently offline"
      description="Checking into Spaces and syncing live venue visibility require an internet connection."
      :retrying="retrying"
      @retry="retryConnection"
    />

    <div
      v-else-if="!authReady"
      class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
    >
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Checking session…</span>
    </div>

    <RadarAuthGate
      v-else-if="!authed"
      title="Sign in to manage Spaces"
      description="Venue Spaces, printed QR check-ins, and Radar presence on dropnote.ch require a signed-in account."
      next-path="/spaces"
    />

    <SpacesManager v-else @open-radar="handleOpenRadar" />
  </AppShell>
</template>
