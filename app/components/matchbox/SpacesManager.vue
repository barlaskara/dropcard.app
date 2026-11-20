<script setup lang="ts">
import { ref, computed, watch } from "vue";
import {
  Eye,
  EyeOff,
  LogOut,
  MapPin,
  Plus,
  Radio,
  Store,
  TicketPercent,
  Users,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import HostModeDashboard from "~/components/matchbox/HostModeDashboard.vue";
import PoolCategoryIcon from "~/components/matchbox/PoolCategoryIcon.vue";
import { parsePoolJoinInput } from "~~/shared/matchbox/pools";
import { useMatchbox } from "~/composables/useMatchbox";
import { POOL_CATEGORY_LABELS, type MatchPool } from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

const props = withDefaults(
  defineProps<{
    initialSubTab?: "spaces" | "host";
  }>(),
  {
    initialSubTab: "spaces",
  },
);

const emit = defineEmits<{
  openRadar: [pool?: MatchPool];
  presenceChanged: [];
}>();

const {
  state,
  joinedSpaceIds,
  activeSpaceIds,
  isSpaceActive,
  setSpaceActive,
  leaveSpace,
  poolLiveCount,
  joinSpacePool,
} = useMatchbox();

const subTab = ref<"spaces" | "host">(props.initialSubTab);
const joinInput = ref("");
const busyId = ref<string | null>(null);

watch(
  () => props.initialSubTab,
  (next) => {
    if (next === "host" || next === "spaces") {
      subTab.value = next;
    }
  },
);

const joinedPools = computed(() => {
  const joinedSet = new Set(joinedSpaceIds.value);
  const poolsById = new Map(state.value.pools.map((p) => [p.id, p]));
  const result: MatchPool[] = [];

  for (const id of joinedSpaceIds.value) {
    const found = poolsById.get(id);
    if (found) result.push(found);
  }
  // Ensure any hosted space that is live is easy to find too
  for (const p of state.value.pools) {
    if (p.hostedByMe && !joinedSet.has(p.id) && p.active) {
      // Leave in discoverable section unless joined
    }
  }
  return result;
});

const discoverablePools = computed(() => {
  const joinedSet = new Set(joinedSpaceIds.value);
  return state.value.pools.filter((p) => p.id !== "open" && p.active && !joinedSet.has(p.id));
});

const hasGpsLocation = computed(() => Boolean(state.value.presence.location));

async function handleToggleVisibility(pool: MatchPool) {
  if (busyId.value) return;
  const nextActive = !isSpaceActive(pool.id);
  busyId.value = pool.id;
  try {
    await setSpaceActive(pool.id, nextActive);
    emit("presenceChanged");
    if (nextActive) {
      toast.success(`Visible in ${pool.name}`, {
        description:
          pool.id === "open" && !hasGpsLocation.value
            ? "Detect GPS on Radar to see & appear to Open Nearby visitors."
            : "Others here can see you and you see them on Radar.",
      });
    } else {
      toast("Presence paused", {
        description: `Hidden from ${pool.name} — people from this space won't appear in your Radar.`,
      });
    }
  } finally {
    busyId.value = null;
  }
}

async function handleCheckOut(pool: MatchPool) {
  if (busyId.value || pool.id === "open") return;
  busyId.value = pool.id;
  try {
    await leaveSpace(pool.id);
    emit("presenceChanged");
    toast("Checked out", {
      description: `Removed ${pool.name} from your active spaces.`,
    });
  } finally {
    busyId.value = null;
  }
}

function handleQuickCheckIn(pool: MatchPool) {
  joinSpacePool(pool.id, {
    name: pool.name,
    category: pool.category,
    offer: pool.offer,
  });
  emit("presenceChanged");
  toast.success(`Checked into ${pool.name}`, {
    description: "Now active alongside your other spaces in Radar.",
  });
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
  emit("presenceChanged");
  toast.success(`Checked into ${joined.name}`, {
    description: "Your presence is now live here — open Radar to browse.",
  });
}

function handleHostOpenRadar(pool: MatchPool) {
  if (!isSpaceActive(pool.id)) {
    void setSpaceActive(pool.id, true);
  }
  emit("presenceChanged");
  emit("openRadar", pool);
}
</script>

<template>
  <div class="space-y-4">
    <!-- Sub-Tab Switcher: My Spaces | Host Mode -->
    <div
      role="tablist"
      aria-label="Spaces sections"
      class="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-secondary p-1 print:hidden"
    >
      <button
        type="button"
        role="tab"
        :aria-selected="subTab === 'spaces'"
        :class="
          cn(
            'theme-motion flex min-h-11 items-center justify-center gap-2 rounded-lg text-xs font-semibold',
            subTab === 'spaces'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )
        "
        @click="subTab = 'spaces'"
      >
        <Users class="size-3.5 text-primary" aria-hidden="true" />
        <span>My Spaces</span>
        <span class="font-mono text-[11px] text-primary tabular-nums">
          ({{ activeSpaceIds.length }})
        </span>
      </button>

      <button
        type="button"
        role="tab"
        :aria-selected="subTab === 'host'"
        :class="
          cn(
            'theme-motion flex min-h-11 items-center justify-center gap-2 rounded-lg text-xs font-semibold',
            subTab === 'host'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )
        "
        @click="subTab = 'host'"
      >
        <Store class="size-3.5 text-primary" aria-hidden="true" />
        <span>Host Mode</span>
      </button>
    </div>

    <!-- Sub-Tab 1: Manage Check-ins & Symmetric Visibility -->
    <div v-if="subTab === 'spaces'" class="space-y-4">
      <!-- Join Space by Code / Link -->
      <form class="surface-card space-y-2.5 p-4" @submit.prevent="handleJoinByCode">
        <label
          for="space-code"
          class="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
        >
          Check in by code or link
        </label>
        <div class="flex gap-2">
          <input
            id="space-code"
            v-model="joinInput"
            placeholder="Enter space code or /join/ link"
            class="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring"
          />
          <button
            type="submit"
            class="theme-motion min-h-11 shrink-0 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
          >
            Check In
          </button>
        </div>
      </form>

      <!-- Joined Spaces List (Multi-Space with Visible / Paused + Check Out) -->
      <div class="space-y-2.5">
        <div class="flex items-center justify-between px-1">
          <h2 class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Checked-In Spaces ({{ joinedPools.length }})
          </h2>
          <span class="text-[11px] text-muted-foreground tabular-nums">
            {{ activeSpaceIds.length }} visible in Radar
          </span>
        </div>

        <article
          v-for="pool in joinedPools"
          :key="pool.id"
          :class="
            cn(
              'surface-card space-y-3 p-4 transition-colors',
              isSpaceActive(pool.id) ? 'border-primary/45' : 'opacity-85',
            )
          "
        >
          <div class="flex items-start gap-3">
            <span
              :class="
                cn(
                  'grid size-11 shrink-0 place-items-center rounded-xl',
                  isSpaceActive(pool.id)
                    ? 'bg-primary/15 text-primary'
                    : 'bg-secondary text-muted-foreground',
                )
              "
            >
              <PoolCategoryIcon :kind="pool.kind" :category="pool.category" />
            </span>

            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <h3 class="truncate font-display text-base font-bold text-foreground">
                  {{ pool.name }}
                </h3>
                <span
                  :class="
                    cn(
                      'shrink-0 text-xs font-semibold',
                      isSpaceActive(pool.id) ? 'text-emerald-500' : 'text-muted-foreground',
                    )
                  "
                >
                  {{ isSpaceActive(pool.id) ? "Visible" : "Paused" }}
                </span>
              </div>

              <p class="mt-0.5 text-xs text-muted-foreground">
                <template v-if="pool.id === 'open'">
                  <span v-if="hasGpsLocation" class="inline-flex items-center gap-1">
                    <MapPin class="size-3 text-primary" aria-hidden="true" />
                    {{ state.presence.location?.label }} · ~1.1 km grid
                  </span>
                  <span v-else>GPS detection needed on Radar to browse nearby</span>
                </template>
                <template v-else>
                  {{ pool.category ? POOL_CATEGORY_LABELS[pool.category] : "Venue Space" }}
                  {{ pool.hostedByMe ? " · Hosted by you" : " · QR checked in" }}
                </template>
              </p>

              <p
                v-if="pool.offer?.active"
                class="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-primary"
              >
                <TicketPercent class="size-3.5 shrink-0" aria-hidden="true" />
                <span class="truncate">{{ pool.offer.discountLabel }} · {{ pool.offer.title }}</span>
              </p>

              <p class="mt-1.5 flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
                <span>{{ poolLiveCount(pool.id) }} live now</span>
                <template v-if="pool.id !== 'open'">
                  <span aria-hidden="true">·</span>
                  <span class="font-mono opacity-80">{{ pool.id }}</span>
                </template>
              </p>
            </div>
          </div>

          <!-- Symmetric Controls: Activate/Deactivate + View in Radar + Check Out -->
          <div class="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
            <button
              type="button"
              :disabled="busyId === pool.id"
              :class="
                cn(
                  'theme-motion inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-60',
                  isSpaceActive(pool.id)
                    ? 'border border-border bg-secondary text-foreground hover:bg-secondary/80'
                    : 'bg-primary text-primary-foreground shadow-soft',
                )
              "
              @click="handleToggleVisibility(pool)"
            >
              <EyeOff v-if="isSpaceActive(pool.id)" class="size-3.5" aria-hidden="true" />
              <Eye v-else class="size-3.5" aria-hidden="true" />
              <span>{{ isSpaceActive(pool.id) ? "Pause presence" : "Go visible" }}</span>
            </button>

            <button
              v-if="isSpaceActive(pool.id)"
              type="button"
              class="theme-motion inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-3.5 text-xs font-semibold text-primary hover:bg-primary/15"
              @click="emit('openRadar', pool)"
            >
              <Radio class="size-3.5" aria-hidden="true" />
              <span>Radar</span>
            </button>

            <button
              v-if="pool.id !== 'open'"
              type="button"
              :disabled="busyId === pool.id"
              aria-label="Check out of space"
              class="theme-motion inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:border-destructive/40 hover:text-destructive disabled:opacity-60"
              @click="handleCheckOut(pool)"
            >
              <LogOut class="size-3.5" aria-hidden="true" />
              <span>Check out</span>
            </button>
          </div>
        </article>
      </div>

      <!-- Other Available Spaces (Not Yet Checked In) -->
      <div v-if="discoverablePools.length > 0" class="space-y-2.5">
        <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Available Spaces ({{ discoverablePools.length }})
        </h2>
        <div class="space-y-2">
          <div
            v-for="pool in discoverablePools"
            :key="pool.id"
            class="surface-card flex items-center gap-3 p-3.5"
          >
            <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
              <PoolCategoryIcon :kind="pool.kind" :category="pool.category" />
            </span>
            <div class="min-w-0 flex-1">
              <p class="truncate font-display text-sm font-semibold text-foreground">
                {{ pool.name }}
              </p>
              <p class="text-[11px] text-muted-foreground tabular-nums">
                {{ poolLiveCount(pool.id) }} live · {{ pool.id }}
              </p>
            </div>
            <button
              type="button"
              class="theme-motion inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-soft"
              @click="handleQuickCheckIn(pool)"
            >
              <Plus class="size-3.5" aria-hidden="true" />
              <span>Check In</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Symmetric Presence Explainer -->
      <div class="surface-card space-y-1 p-4 text-xs text-muted-foreground">
        <p class="font-semibold text-foreground">Symmetric presence across spaces</p>
        <p class="leading-relaxed">
          Stay visible in multiple spaces at once. Pausing a space hides you there and hides that
          space's visitors from your Radar until you turn visibility back on.
        </p>
      </div>
    </div>

    <!-- Sub-Tab 2: Host Mode (Create, Print QR, Offers, Pause, Delete) -->
    <HostModeDashboard v-else @open-radar="handleHostOpenRadar" />
  </div>
</template>
