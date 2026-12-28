<script setup lang="ts">
import { ref } from "vue";
import { Loader2, Layers } from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import FeatureUnavailableCard from "~/components/matchbox/FeatureUnavailableCard.vue";
import HostCreatePoolForm, { type CreatePoolInput } from "~/components/matchbox/HostCreatePoolForm.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import { useAuthed } from "~/composables/useAuthed";
import { useMatchbox } from "~/composables/useMatchbox";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";

useSeoMeta({
  title: "Create Space — DropNote",
  description:
    "Create a hosted QR Space for your café, festival, party, or campus event with optional matched-pair perks on dropnote.ch.",
  ogTitle: "Create Space — DropNote",
  ogDescription: "Create a QR venue or event Space on dropnote.ch.",
});

const { authed, ready: authReady, canAccessHostMode } = useAuthed();
const isOnline = useOnlineStatus();
const { createPool } = useMatchbox();
const retrying = ref(false);
const creating = ref(false);

async function retryConnection() {
  if (retrying.value) return;
  retrying.value = true;
  try {
    await checkConnection();
  } finally {
    retrying.value = false;
  }
}

async function handleCreateSpace(input: CreatePoolInput) {
  if (creating.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to create a live Space.");
    return;
  }
  creating.value = true;
  try {
    const created = await createPool(input);
    if (!created) return;
    toast.success(`Created "${created.name}"`, {
      description: input.offer
        ? `Unique Space QR & coupon ${input.offer.code} ready to print.`
        : "Unique Space QR ready to print in Host Mode.",
    });
    void navigateTo({
      path: "/host",
      query: { created: created.id },
    });
  } finally {
    creating.value = false;
  }
}
</script>

<template>
  <AppShell
    title="Create Space"
    subtitle="Set up a QR venue or event Space on dropnote.ch"
    :back="{ to: '/host', label: 'Host Mode' }"
  >
    <template v-if="authed && canAccessHostMode" #right>
      <NuxtLink
        to="/spaces"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
      >
        <Layers class="size-3.5 text-primary" aria-hidden="true" />
        <span>Spaces</span>
      </NuxtLink>
    </template>

    <OfflineFallbackCard
      v-if="!isOnline && (!authReady || canAccessHostMode)"
      title="You are currently offline"
      description="Creating and registering a new QR Space requires an active internet connection."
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
      v-else-if="!canAccessHostMode"
      title="Creating Spaces isn't in this release"
      description="Consumer Space creation is disabled for this release. Use AirNotes, DropCodes, or Quick QRs instead."
      next-path="/spaces/create"
    />

    <RadarAuthGate
      v-else-if="!authed"
      title="Sign in to create a Space"
      description="Sign in to host a QR Space, print table cards, and offer matched-pair perks on dropnote.ch."
      next-path="/spaces/create"
    />

    <HostCreatePoolForm v-else :submitting="creating" @create-pool="handleCreateSpace" />
  </AppShell>
</template>
