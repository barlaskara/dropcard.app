<script setup lang="ts">
import { Loader2, Layers } from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import HostCreatePoolForm, { type CreatePoolInput } from "~/components/matchbox/HostCreatePoolForm.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import { useAuthed } from "~/composables/useAuthed";
import { useMatchbox } from "~/composables/useMatchbox";

useSeoMeta({
  title: "Create Space — Dropnote",
  description:
    "Create a hosted QR Space for your café, festival, party, or campus event with optional matched-pair perks on dropnote.ch.",
  ogTitle: "Create Space — Dropnote",
  ogDescription: "Create a QR venue or event Space on dropnote.ch.",
});

const { authed, ready: authReady } = useAuthed();
const { createPool } = useMatchbox();

function handleCreateSpace(input: CreatePoolInput) {
  const created = createPool(input);
  toast.success(`Created "${created.name}"`, {
    description: input.offer
      ? `Unique Space QR & coupon ${input.offer.code} ready to print.`
      : "Unique Space QR ready to print in Host Mode.",
  });
  void navigateTo({
    path: "/host",
    query: { created: created.id },
  });
}
</script>

<template>
  <AppShell
    title="Create Space"
    subtitle="Set up a QR venue or event Space on dropnote.ch"
    :back="{ to: '/host', label: 'Host Mode' }"
  >
    <template v-if="authed" #right>
      <NuxtLink
        to="/spaces"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
      >
        <Layers class="size-3.5 text-primary" aria-hidden="true" />
        <span>Spaces</span>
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
      title="Sign in to create a Space"
      description="Sign in to host a QR Space, print table cards, and offer matched-pair perks on dropnote.ch."
      next-path="/spaces/create"
    />

    <HostCreatePoolForm v-else @create-pool="handleCreateSpace" />
  </AppShell>
</template>
