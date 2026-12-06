<script setup lang="ts">
import { ref } from "vue";
import { Loader2, Lock, Plus } from "lucide-vue-next";
import AirNotesFeedView from "~/components/airnotes/AirNotesFeedView.vue";
import AppShell from "~/components/matchbox/AppShell.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import RadarLiveView from "~/components/matchbox/RadarLiveView.vue";
import { useAuthed } from "~/composables/useAuthed";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";

useSeoMeta({
  title: "Radar & AirNotes — DropNote",
  description:
    "Discover and unlock location-bound AirNotes on the map when you physically walk inside their radius on dropnote.ch.",
  ogTitle: "Radar & AirNotes — DropNote",
  ogDescription: "Location-bound AirNotes and nearby discovery on dropnote.ch.",
});

const { authed, ready: authReady, canAccessRadarSpaces } = useAuthed();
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

  <AppShell v-else title="AirNotes" subtitle="Drop &amp; unlock location-bound notes">
    <template #right>
      <NuxtLink
        v-if="!authed"
        to="/auth?next=%2Fdrop%2Fairnote%3Ffrom%3Dradar"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground shadow-soft"
      >
        <Lock class="size-3.5" aria-hidden="true" />
        <span>Sign in</span>
      </NuxtLink>
      <NuxtLink
        v-else
        to="/drop/airnote?from=radar"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground shadow-soft hover:opacity-95"
      >
        <Plus class="size-3.5" aria-hidden="true" />
        <span>Drop AirNote</span>
      </NuxtLink>
    </template>

    <AirNotesFeedView from-route="radar" />
  </AppShell>
</template>
