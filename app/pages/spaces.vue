<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { Loader2, ScanLine, Store, TicketPercent, Users } from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import HostModeDashboard from "~/components/matchbox/HostModeDashboard.vue";
import PoolCategoryIcon from "~/components/matchbox/PoolCategoryIcon.vue";
import { parsePoolJoinInput } from "~~/shared/matchbox/pools";
import { useAuthed } from "~/composables/useAuthed";
import { useMatchbox } from "~/composables/useMatchbox";
import { POOL_CATEGORY_LABELS, type MatchPool } from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

useSeoMeta({
  title: "Spaces & Host Mode — Matchbox",
  description:
    "Join an open nearby or venue pool, or switch to Host Mode to create printable QR pools and matched-pair discounts for cafés, festivals, and parties.",
  ogTitle: "Spaces & Host Mode — Matchbox",
  ogDescription: "Join local spaces or host printable QR match pools with paired order discounts.",
});

const route = useRoute();
const { authed, ready: authReady } = useAuthed();
const { state, setPresence, poolLiveCount, joinSpacePool } = useMatchbox();

const tab = ref<"join" | "host">(route.query.mode === "host" ? "host" : "join");
const scanning = ref<string | null>(null);
const joinInput = ref("");

watch(
  () => route.query.mode,
  (m) => {
    if (m === "host" || m === "join") {
      tab.value = m;
    }
  },
);

const activePools = computed(() =>
  state.value.pools.filter((p) => p.active || state.value.presence.pool === p.id),
);

function choose(pool: MatchPool) {
  if (pool.kind === "space") {
    scanning.value = pool.name;
    setTimeout(() => {
      scanning.value = null;
      setPresence({ pool: pool.id, checkedInAt: Date.now() });
      toast.success(`Presence live in ${pool.name}`, {
        description: pool.offer?.active
          ? `Match here to unlock ${pool.offer.discountLabel} (${pool.offer.title}).`
          : "You'll drop out of this pool when you leave the space.",
      });
      void navigateTo("/radar");
    }, 750);
    return;
  }
  setPresence({ pool: pool.id, checkedInAt: Date.now() });
  void navigateTo("/radar");
}

function handleJoinByCode() {
  const parsed = parsePoolJoinInput(joinInput.value);
  if (!parsed) {
    toast.error("Enter a space join code or link");
    return;
  }

  const existing = state.value.pools.find(
    (p) =>
      p.id.toLowerCase() === parsed.poolId.toLowerCase() ||
      p.name.toLowerCase() === joinInput.value.trim().toLowerCase(),
  );

  if (existing && !existing.active) {
    toast.error(`${existing.name} is currently paused by the host.`);
    return;
  }

  const joined = joinSpacePool(existing?.id ?? parsed.poolId, {
    name: existing?.name ?? parsed.name,
    category: existing?.category ?? parsed.cat,
    offer: parsed.offer,
  });
  joinInput.value = "";
  toast.success(`Joined ${joined.name}`);
  void navigateTo("/radar");
}
</script>

<template>
  <AppShell title="Spaces" subtitle="Join a local pool or host one" :back="{ to: '/radar' }">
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

    <div v-else class="space-y-4">
      <!-- Top Mode Switcher -->
      <div
        role="tablist"
        aria-label="Spaces mode"
        class="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-secondary p-1 print:hidden"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'join'"
          :class="
            cn(
              'theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-semibold',
              tab === 'join'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-foreground/80 hover:text-foreground',
            )
          "
          @click="tab = 'join'"
        >
          <Users class="size-4" aria-hidden="true" />
          <span>Join Pool</span>
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'host'"
          :class="
            cn(
              'theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-semibold',
              tab === 'host'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-foreground/80 hover:text-foreground',
            )
          "
          @click="tab = 'host'"
        >
          <Store class="size-4" aria-hidden="true" />
          <span>Host Mode</span>
        </button>
      </div>

      <div v-if="tab === 'join'" class="space-y-4">
        <!-- Quick Code / Link Entry -->
        <form class="surface-card space-y-2.5 p-4" @submit.prevent="handleJoinByCode">
          <label
            for="space-code"
            class="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            Join by code or link
          </label>
          <div class="flex gap-2">
            <input
              id="space-code"
              v-model="joinInput"
              placeholder="Enter pool code or /join/ link"
              class="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring"
            />
            <button
              type="submit"
              class="theme-motion min-h-11 shrink-0 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
            >
              Join
            </button>
          </div>
        </form>

        <!-- Pools List -->
        <div class="space-y-3">
          <button
            v-for="pool in activePools"
            :key="pool.id"
            type="button"
            :class="
              cn(
                'surface-card theme-motion flex w-full items-start gap-4 p-4 text-left hover:shadow-lift',
                state.presence.pool === pool.id && 'ring-2 ring-ring',
              )
            "
            @click="choose(pool)"
          >
            <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
              <PoolCategoryIcon :kind="pool.kind" :category="pool.category" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex items-center justify-between gap-2">
                <span class="truncate font-display text-base font-semibold text-foreground">
                  {{ pool.name }}
                </span>
                <span
                  v-if="state.presence.pool === pool.id"
                  class="shrink-0 text-xs font-semibold text-primary"
                >
                  Active
                </span>
              </span>
              <span class="mt-0.5 block text-[11px] font-medium text-muted-foreground">
                {{ pool.category ? POOL_CATEGORY_LABELS[pool.category] : "Nearby Radius" }}
                {{ pool.hostedByMe ? " · Hosted" : "" }}
              </span>
              <span class="mt-1 block text-xs text-muted-foreground">{{ pool.blurb }}</span>

              <span
                v-if="pool.offer?.active"
                class="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary"
              >
                <TicketPercent class="size-3.5 shrink-0" aria-hidden="true" />
                <span>{{ pool.offer.discountLabel }} · {{ pool.offer.title }}</span>
              </span>

              <span class="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
                <span>{{ poolLiveCount(pool.id) }} live now</span>
                <span aria-hidden="true">·</span>
                <span class="font-mono opacity-80">{{ pool.id }}</span>
              </span>
            </span>
          </button>
        </div>

        <div v-if="scanning" class="surface-card animate-pop flex items-center gap-3 p-4">
          <ScanLine class="size-5 animate-pulse text-primary" aria-hidden="true" />
          <div>
            <p class="text-sm font-medium">Checking into {{ scanning }}…</p>
            <p class="text-xs text-muted-foreground">
              Switching your presence to this bounded space.
            </p>
          </div>
        </div>

        <div class="surface-card space-y-1.5 p-4 text-xs text-muted-foreground">
          <p class="font-semibold text-foreground">Presence has no timer</p>
          <p>
            You stay visible while checked into a café, folk festival tent, party, or nearby radius.
            Switch back to Open or leave any time.
          </p>
        </div>
      </div>

      <HostModeDashboard v-else @open-radar="choose" />
    </div>
  </AppShell>
</template>
