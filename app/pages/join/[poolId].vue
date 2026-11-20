<script setup lang="ts">
import { computed } from "vue";
import { Check, Loader2, ShieldCheck, TicketPercent, Users } from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import PoolCategoryIcon from "~/components/matchbox/PoolCategoryIcon.vue";
import { formatPoolFallbackName, isValidPoolCategory } from "~~/shared/matchbox/pools";
import { useAuthed } from "~/composables/useAuthed";
import { useMatchbox } from "~/composables/useMatchbox";
import { POOL_CATEGORY_LABELS, type PoolCategory, type PoolOffer } from "~~/shared/matchbox/types";

useSeoMeta({
  title: "Join Match Pool — Matchbox",
  description:
    "Check in to a local Matchbox venue, festival, party, or campus pool with your signed-in account.",
});

const route = useRoute();
const { authed, ready: authReady } = useAuthed();
const { state, poolLiveCount, joinSpacePool, isSpaceActive } = useMatchbox();

const poolId = computed(() => String(route.params.poolId ?? ""));
const qName = computed(() => (typeof route.query.name === "string" ? route.query.name : undefined));
const qCat = computed<PoolCategory | undefined>(() =>
  isValidPoolCategory(route.query.cat) ? route.query.cat : undefined,
);
const qOffer = computed(() => (typeof route.query.offer === "string" ? route.query.offer : undefined));
const qDisc = computed(() => (typeof route.query.disc === "string" ? route.query.disc : undefined));
const qCode = computed(() => (typeof route.query.code === "string" ? route.query.code : undefined));

const existingPool = computed(() => state.value.pools.find((p) => p.id === poolId.value));
const displayName = computed(
  () => existingPool.value?.name ?? formatPoolFallbackName(poolId.value, qName.value),
);
const displayCategory = computed<PoolCategory>(
  () => existingPool.value?.category ?? qCat.value ?? "other",
);
const categoryLabel = computed(() => POOL_CATEGORY_LABELS[displayCategory.value]);

const previewOffer = computed<Omit<PoolOffer, "redemptions"> | undefined>(() => {
  if (existingPool.value?.offer?.active) return existingPool.value.offer;
  if (qOffer.value && qDisc.value && qCode.value) {
    return {
      title: qOffer.value,
      discountLabel: qDisc.value,
      code: qCode.value,
      terms: `Order together at ${displayName.value} and show your mutual match thread.`,
      active: true,
    };
  }
  return undefined;
});

const presentCount = computed(() => poolLiveCount(poolId.value));
const alreadyJoined = computed(() => isSpaceActive(poolId.value));

function handleJoin() {
  const pool = joinSpacePool(poolId.value, {
    name: displayName.value,
    category: displayCategory.value,
    offer: previewOffer.value,
  });
  toast.success(`Checked into ${pool.name}`, {
    description: previewOffer.value
      ? `Match here to unlock ${previewOffer.value.discountLabel}: ${previewOffer.value.title}.`
      : "Your presence is now live here. Pause or check out any time under Radar → Spaces.",
  });
  void navigateTo("/radar");
}
</script>

<template>
  <AppShell title="Join Space" subtitle="QR / code check-in" :back="{ to: '/spaces' }">
    <div
      v-if="!authReady"
      class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
    >
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Checking session…</span>
    </div>

    <RadarAuthGate
      v-else-if="!authed"
      :title="`Sign in to join ${displayName}`"
      description="Verify your email with a 6-digit code to check into this Radar space and meet people here."
    />

    <div v-else class="space-y-4">
      <section class="surface-card space-y-5 p-6 text-center">
        <div class="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/15 text-primary">
          <PoolCategoryIcon :category="displayCategory" class="size-6" />
        </div>

        <div class="space-y-1.5">
          <p class="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
            {{ categoryLabel }}
          </p>
          <h2 class="font-display text-2xl font-bold">{{ displayName }}</h2>
          <p class="mx-auto max-w-xs text-sm text-muted-foreground">
            {{
              existingPool?.blurb ??
              "You scanned a table, tent, or event poster. Check in to see who else is here right now."
            }}
          </p>
        </div>

        <div class="flex flex-wrap items-center justify-center gap-2 text-xs">
          <span class="inline-flex items-center gap-1.5 rounded-xl bg-secondary px-3 py-1 font-medium text-secondary-foreground tabular-nums">
            <Users class="size-3.5 text-primary" aria-hidden="true" />
            {{
              presentCount === 0
                ? "Be first to check in"
                : `${presentCount} ${presentCount === 1 ? "visitor" : "visitors"} live`
            }}
          </span>
          <span class="inline-flex items-center gap-1.5 rounded-xl bg-secondary px-3 py-1 font-mono text-muted-foreground">
            {{ poolId }}
          </span>
        </div>

        <div
          v-if="previewOffer"
          class="rounded-xl border border-primary/35 bg-primary/10 p-3.5 text-left"
        >
          <p class="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary">
            <TicketPercent class="size-4 shrink-0" aria-hidden="true" />
            <span>Matched-Pair Discount · {{ previewOffer.discountLabel }}</span>
          </p>
          <p class="mt-1 text-sm font-semibold text-foreground">{{ previewOffer.title }}</p>
          <p class="mt-0.5 text-xs text-muted-foreground">{{ previewOffer.terms }}</p>
          <p class="mt-1.5 text-[11px] text-muted-foreground">
            Counter code:
            <code class="font-mono font-bold text-foreground">{{ previewOffer.code }}</code>
          </p>
        </div>

        <div class="space-y-1 rounded-xl bg-secondary/70 p-3.5 text-left text-xs text-muted-foreground">
          <p class="flex items-center gap-1.5 font-semibold text-foreground">
            <ShieldCheck class="size-4 text-emerald-400" aria-hidden="true" />
            Verified QR check-in · No GPS required
          </p>
          <p>
            Scanning a venue QR proves you are here — no location sharing needed. You can be active
            in multiple spaces at once and pause or check out any time under Radar → Spaces.
          </p>
        </div>

        <div class="space-y-2 pt-1">
          <button
            type="button"
            class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft"
            @click="handleJoin"
          >
            <Check class="size-4" aria-hidden="true" />
            <span>{{ alreadyJoined ? "Already live · Open Radar" : `Check into ${displayName}` }}</span>
          </button>

          <NuxtLink
            to="/spaces"
            class="theme-motion flex min-h-11 w-full items-center justify-center rounded-xl border border-border bg-secondary text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
          >
            Browse all spaces
          </NuxtLink>
        </div>
      </section>
    </div>
  </AppShell>
</template>
