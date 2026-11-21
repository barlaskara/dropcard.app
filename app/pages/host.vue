<script setup lang="ts">
import { computed } from "vue";
import { Loader2, Plus } from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import HostModeDashboard from "~/components/matchbox/HostModeDashboard.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import { useAuthed } from "~/composables/useAuthed";
import { useMatchbox } from "~/composables/useMatchbox";
import type { MatchPool } from "~~/shared/matchbox/types";

useSeoMeta({
  title: "Host Mode — Dropnote",
  description:
    "Manage your hosted QR Spaces, print table cards, track live visitors, and edit matched-pair perks on dropnote.ch.",
  ogTitle: "Host Mode — Dropnote",
  ogDescription: "Host QR Spaces and matched-pair perks on dropnote.ch.",
});

const route = useRoute();
const { authed, ready: authReady } = useAuthed();
const { isSpaceActive, setSpaceActive } = useMatchbox();

const createdId = computed(() =>
  typeof route.query.created === "string" && route.query.created.trim()
    ? route.query.created.trim()
    : null,
);

async function handleOpenRadar(pool: MatchPool) {
  if (!pool.active) {
    toast.error(`${pool.name} is paused. Resume it first to open Radar.`);
    return;
  }
  if (!isSpaceActive(pool.id)) {
    await setSpaceActive(pool.id, true);
  }
  await navigateTo({
    path: "/radar",
    query: { space: pool.id },
  });
}
</script>

<template>
  <AppShell
    title="Host Mode"
    subtitle="Manage hosted Spaces, QR posters & perks"
    :back="{ to: '/spaces', label: 'Spaces' }"
  >
    <template v-if="authed" #right>
      <NuxtLink
        to="/spaces/create"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-soft hover:opacity-95"
      >
        <Plus class="size-3.5" aria-hidden="true" />
        <span>Create Space</span>
      </NuxtLink>
    </template>

    <div
      v-if="!authReady"
      class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
    >
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Checking session…</span>
    </div>

    <RadarAuthGate
      v-else-if="!authed"
      title="Sign in for Host Mode"
      description="Create and manage hosted QR Spaces, print posters, and track pair perks on dropnote.ch."
      next-path="/host"
    />

    <HostModeDashboard v-else :initial-expanded-id="createdId" @open-radar="handleOpenRadar" />
  </AppShell>
</template>
