<script setup lang="ts">
import { computed, ref } from "vue";
import { Building2, Loader2, Plus, Printer, WifiOff } from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import FeatureUnavailableCard from "~/components/matchbox/FeatureUnavailableCard.vue";
import HostModeDashboard from "~/components/matchbox/HostModeDashboard.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import { useAuthed } from "~/composables/useAuthed";
import { useMatchbox } from "~/composables/useMatchbox";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import type { MatchPool } from "~~/shared/matchbox/types";
import { buildPlaneUrl } from "~~/shared/plane";

useSeoMeta({
  title: "Host Mode — DropNote",
  description:
    "Manage your hosted QR Spaces, print table cards, track live visitors, and edit matched-pair perks on dropnote.ch.",
  ogTitle: "Host Mode — DropNote",
  ogDescription: "Host QR Spaces and matched-pair perks on dropnote.ch.",
});

const route = useRoute();
const { authed, ready: authReady, canAccessRadarSpaces } = useAuthed();
const isOnline = useOnlineStatus();
const { isSpaceActive, setSpaceActive } = useMatchbox();
const retrying = ref(false);

const createdId = computed(() =>
  typeof route.query.created === "string" && route.query.created.trim()
    ? route.query.created.trim()
    : null,
);

const hostPortalUrl = computed(() =>
  import.meta.client ? buildPlaneUrl("host", window.location.origin, "/portal") : "https://host.dropnote.ch/portal",
);

async function retryConnection() {
  if (retrying.value) return;
  retrying.value = true;
  try {
    await checkConnection();
  } finally {
    retrying.value = false;
  }
}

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
    <template v-if="canAccessRadarSpaces" #right>
      <div class="flex items-center gap-1.5">
        <NuxtLink
          :to="{ path: '/print', query: { from: 'host' } }"
          class="theme-motion inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          <Printer class="size-3.5" aria-hidden="true" />
          <span>Print Kit</span>
        </NuxtLink>
        <NuxtLink
          v-if="authed"
          to="/spaces/create"
          class="theme-motion inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-soft hover:opacity-95"
        >
          <Plus class="size-3.5" aria-hidden="true" />
          <span>Create Space</span>
        </NuxtLink>
      </div>
    </template>

    <OfflineFallbackCard
      v-if="!isOnline && (!authReady || (!authed && canAccessRadarSpaces))"
      title="You are currently offline"
      description="Host Mode requires an internet connection to manage QR Spaces and track live visitors."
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

    <FeatureUnavailableCard
      v-else-if="!canAccessRadarSpaces"
      title="Consumer Host Mode isn't in this release"
      description="Consumer QR Space hosting is disabled for this release. Business partners can continue using the Host Portal on host.dropnote.ch."
      next-path="/host"
    />

    <RadarAuthGate
      v-else-if="!authed"
      title="Sign in for Host Mode"
      description="Create and manage hosted QR Spaces, print posters, and track pair perks on dropnote.ch."
      next-path="/host"
    />

    <div v-else class="space-y-4">
      <div class="surface-card flex flex-wrap items-center justify-between gap-3 border-primary/25 bg-primary/5 p-3.5 text-xs">
        <div class="space-y-0.5">
          <p class="inline-flex items-center gap-1.5 font-bold text-foreground">
            <Building2 class="size-3.5 text-primary" aria-hidden="true" />
            Running a café, bar, campus, or event?
          </p>
          <p class="text-muted-foreground">
            Personal Host Mode here stays free for casual rooms. Open the dedicated B2B Host Portal for team login, Verified Venue badge, and POS/ERP tools.
          </p>
        </div>
        <a
          :href="hostPortalUrl"
          class="theme-motion inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3 font-bold text-primary-foreground shadow-soft"
        >
          Open Host Portal
        </a>
      </div>

      <div
        v-if="!isOnline"
        class="surface-card flex items-start gap-2.5 border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-foreground"
      >
        <WifiOff class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
        <p class="leading-relaxed">
          You&apos;re offline — showing hosted Spaces cached on this device. Reconnect to sync changes or live visitor counts.
        </p>
      </div>
      <HostModeDashboard :initial-expanded-id="createdId" @open-radar="handleOpenRadar" />
    </div>
  </AppShell>
</template>
