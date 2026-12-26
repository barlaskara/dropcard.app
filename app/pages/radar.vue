<script setup lang="ts">
import { ref } from "vue";
import { Loader2 } from "lucide-vue-next";
import AppShell from "~/components/matchbox/AppShell.vue";
import FeatureUnavailableCard from "~/components/matchbox/FeatureUnavailableCard.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import RadarLiveView from "~/components/matchbox/RadarLiveView.vue";
import { useAuthed } from "~/composables/useAuthed";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";

useSeoMeta({
  title: "Radar — DropNote",
  description:
    "Discover people nearby and check into active venue Spaces on dropnote.ch.",
  ogTitle: "Radar — DropNote",
  ogDescription: "Live nearby discovery and venue Spaces on dropnote.ch.",
});

const { ready: authReady, canAccessRadarSpaces } = useAuthed();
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
</script>

<template>
  <AppShell v-if="!authReady" title="Radar" subtitle="DropNote nearby discovery">
    <OfflineFallbackCard
      v-if="!isOnline"
      title="You are currently offline"
      description="Nearby discovery requires an internet connection."
      :retrying="retrying"
      @retry="retryConnection"
    />
    <div
      v-else
      class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
    >
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Checking session…</span>
    </div>
  </AppShell>

  <RadarLiveView v-else-if="canAccessRadarSpaces" />

  <AppShell v-else title="Radar" subtitle="DropNote nearby discovery">
    <FeatureUnavailableCard next-path="/radar" />
  </AppShell>
</template>
