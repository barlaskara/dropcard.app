<script setup lang="ts">
import { Lock, Plus } from "lucide-vue-next";
import AirNotesFeedView from "~/components/airnotes/AirNotesFeedView.vue";
import AppShell from "~/components/matchbox/AppShell.vue";
import RadarSpacesHeaderTabs from "~/components/matchbox/RadarSpacesHeaderTabs.vue";
import { useAuthed } from "~/composables/useAuthed";

useSeoMeta({
  title: "AirNotes — DropNote",
  description:
    "Discover and unlock location-bound AirNotes on the map when you physically walk inside their radius on dropnote.ch.",
  ogTitle: "AirNotes — DropNote",
  ogDescription: "Asynchronous proximity-locked geo-notes on dropnote.ch.",
});

const { authed, canAccessRadarSpaces } = useAuthed();
</script>

<template>
  <AppShell title="AirNotes" subtitle="Drop &amp; unlock location-bound notes">
    <template #right>
      <NuxtLink
        v-if="!authed"
        to="/auth?next=/drop/airnote"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground shadow-soft"
      >
        <Lock class="size-3.5" aria-hidden="true" />
        <span>Sign in to drop</span>
      </NuxtLink>
      <NuxtLink
        v-else
        to="/drop/airnote?from=airnotes"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground shadow-soft hover:opacity-95"
      >
        <Plus class="size-3.5" aria-hidden="true" />
        <span>Drop AirNote</span>
      </NuxtLink>
    </template>

    <template v-if="authed && canAccessRadarSpaces" #tabs>
      <RadarSpacesHeaderTabs active="airnotes" />
    </template>

    <AirNotesFeedView from-route="airnotes" />
  </AppShell>
</template>
