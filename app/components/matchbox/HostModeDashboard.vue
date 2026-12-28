<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { Plus, Search } from "lucide-vue-next";
import { toast } from "vue-sonner";
import HostMetricsStrip from "~/components/matchbox/HostMetricsStrip.vue";
import HostPoolCard from "~/components/matchbox/HostPoolCard.vue";
import { useMatchbox } from "~/composables/useMatchbox";
import type { MatchPool } from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

const props = withDefaults(
  defineProps<{
    initialExpandedId?: string | null;
  }>(),
  {
    initialExpandedId: null,
  },
);

const emit = defineEmits<{
  openRadar: [pool: MatchPool];
}>();

const {
  state,
  poolLiveCount,
  clearSpace,
  updateSpaceSettings,
  upsertPoolOfferItem,
  deletePoolOfferItem,
  updatePoolOffer,
  togglePoolActive,
  deletePool,
} = useMatchbox();

const filterStatus = ref<"all" | "live" | "paused">("all");
const searchQuery = ref("");
const expandedQrPoolId = ref<string | null>(props.initialExpandedId ?? null);

watch(
  () => props.initialExpandedId,
  (next) => {
    if (next) expandedQrPoolId.value = next;
  },
);

const hostedPools = computed(() => state.value.pools.filter((p) => p.hostedByMe));

const metrics = computed(() => {
  const livePools = hostedPools.value.filter((p) => p.active);
  const liveVisitors = livePools.reduce((sum, p) => sum + poolLiveCount(p.id), 0);
  let activeOffers = 0;
  let totalRedemptions = 0;
  for (const p of hostedPools.value) {
    const list = p.offers && p.offers.length > 0 ? p.offers : p.offer ? [p.offer] : [];
    for (const o of list) {
      if (p.active && o.active) activeOffers += 1;
      totalRedemptions += o.redemptions ?? 0;
    }
  }
  return {
    totalPools: hostedPools.value.length,
    livePools: livePools.length,
    liveVisitors,
    activeOffers,
    totalRedemptions,
  };
});

const filteredPools = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return hostedPools.value.filter((p) => {
    if (filterStatus.value === "live" && !p.active) return false;
    if (filterStatus.value === "paused" && p.active) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q) ||
      (p.offer?.code.toLowerCase().includes(q) ?? false) ||
      (p.offer?.title.toLowerCase().includes(q) ?? false)
    );
  });
});

async function handleDelete(poolId: string) {
  const targetName = hostedPools.value.find((p) => p.id === poolId)?.name ?? "Space";
  const { checkedOutCount } = await deletePool(poolId);
  if (expandedQrPoolId.value === poolId) expandedQrPoolId.value = null;
  toast(`Removed "${targetName}"`, {
    description:
      checkedOutCount > 0
        ? `All ${checkedOutCount} checked-in ${checkedOutCount === 1 ? "member was" : "members were"} automatically checked out.`
        : "Space and QR check-ins have been cleaned up.",
  });
}
async function handleClearSpace(poolId: string, clearPosts: boolean) {
  try {
    const res = await clearSpace(poolId, clearPosts);
    toast.success(`Space emptied (${res.clearedCheckins} visitors checked out${res.clearedPosts ? `, ${res.clearedPosts} posts cleared` : ""})`);
  } catch {
    toast.error("Could not empty Space right now.");
  }
}

async function handleUpdateSettings(
  poolId: string,
  patch: {
    discoverableOnMap?: boolean;
    requirePreapproval?: boolean;
    feedPaused?: boolean;
    checkinTtlMinutes?: number;
    endsAt?: string | null;
  },
) {
  try {
    await updateSpaceSettings(poolId, patch);
    toast.success("Space controls updated");
  } catch {
    toast.error("Could not update Space settings.");
  }
}
</script>

<template>
  <div class="space-y-5">
    <HostMetricsStrip :metrics="metrics" />

    <div class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2 px-1 print:hidden">
        <h2 class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Your Hosted Spaces ({{ hostedPools.length }})
        </h2>

        <div v-if="hostedPools.length > 0" class="flex flex-wrap items-center gap-2">
          <div class="inline-flex rounded-xl border border-border bg-secondary p-0.5 text-[11px]">
            <button
              v-for="status in (['all', 'live', 'paused'] as const)"
              :key="status"
              type="button"
              :class="
                cn(
                  'rounded-lg px-2.5 py-1 font-semibold capitalize transition-colors',
                  filterStatus === status
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )
              "
              @click="filterStatus = status"
            >
              {{ status }}
            </button>
          </div>

          <div class="relative">
            <Search
              class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              v-model="searchQuery"
              type="search"
              placeholder="Filter Spaces…"
              aria-label="Filter hosted Spaces"
              class="h-8 w-36 rounded-xl border border-border bg-background pl-7 pr-2.5 text-xs outline-none focus-visible:border-ring"
            />
          </div>
        </div>
      </div>

      <div
        v-if="hostedPools.length === 0"
        class="surface-card space-y-3 p-6 text-center text-sm text-muted-foreground"
      >
        <p>
          No hosted Spaces yet. Create a QR Space for your café, festival, party, or public event.
        </p>
        <div>
          <NuxtLink
            to="/spaces/create"
            class="theme-motion inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-soft"
          >
            <Plus class="size-4" aria-hidden="true" />
            <span>Create your first Space</span>
          </NuxtLink>
        </div>
      </div>

      <div
        v-else-if="filteredPools.length === 0"
        class="surface-card p-6 text-center text-sm text-muted-foreground"
      >
        No Spaces match this filter.
        <button
          type="button"
          class="font-semibold text-primary hover:underline"
          @click="
            filterStatus = 'all';
            searchQuery = '';
          "
        >
          Reset filters
        </button>
      </div>

      <HostPoolCard
        v-for="pool in filteredPools"
        v-else
        :key="pool.id"
        :pool="pool"
        :live-visitors="poolLiveCount(pool.id)"
        :is-qr-expanded="expandedQrPoolId === pool.id"
        @toggle-qr="expandedQrPoolId = expandedQrPoolId === pool.id ? null : pool.id"
        @open-radar="emit('openRadar', pool)"
        @toggle-active="void togglePoolActive(pool.id)"
        @clear-space="handleClearSpace(pool.id, $event)"
        @update-settings="handleUpdateSettings(pool.id, $event)"
        @upsert-offer-item="void upsertPoolOfferItem(pool.id, $event)"
        @delete-offer-item="void deletePoolOfferItem(pool.id, $event)"
        @update-offer="void updatePoolOffer(pool.id, $event)"
        @delete="handleDelete(pool.id)"
      />
    </div>
  </div>
</template>
