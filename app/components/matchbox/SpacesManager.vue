<script setup lang="ts">
import { ref, computed, watch } from "vue";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  MapPin,
  PauseCircle,
  Radio,
  Store,
  TicketPercent,
  Trash2,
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
  removedSpaces,
  dismissRemovedSpace,
  isSpaceActive,
  setSpaceActive,
  leaveSpace,
  poolLiveCount,
  lookupAndJoinSpace,
} = useMatchbox();

const subTab = ref<"spaces" | "host">(props.initialSubTab);
const joinInput = ref("");
const joiningByCode = ref(false);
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
  const poolsById = new Map(state.value.pools.map((p) => [p.id, p]));
  const result: MatchPool[] = [];
  for (const id of joinedSpaceIds.value) {
    const found = poolsById.get(id);
    if (found) result.push(found);
  }
  return result;
});

const visibleLiveCount = computed(() =>
  joinedPools.value.filter((p) => p.active && isSpaceActive(p.id)).length,
);

const hasGpsLocation = computed(() => Boolean(state.value.presence.location));

async function handleToggleVisibility(pool: MatchPool) {
  if (busyId.value) return;
  if (!pool.active && pool.id !== "open") {
    toast.error(`${pool.name} is currently paused by its host.`);
    return;
  }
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
      description: `Removed ${pool.name} from your spaces.`,
    });
  } finally {
    busyId.value = null;
  }
}

async function handleJoinByCode() {
  if (joiningByCode.value) return;
  const parsed = parsePoolJoinInput(joinInput.value);
  if (!parsed) {
    toast.error("Enter a valid space code or /join/ link");
    return;
  }

  joiningByCode.value = true;
  try {
    const res = await lookupAndJoinSpace(parsed.poolId);
    if (!res.ok) {
      if (res.reason === "paused") {
        toast.error(`${res.poolName ?? "This space"} is currently paused by its host.`);
      } else if (res.reason === "expired") {
        toast.error("This space has already ended.");
      } else if (res.reason === "reserved") {
        toast.error("Open Nearby is already in your spaces.");
      } else if (res.reason === "not_found") {
        toast.error("Space not found or has been removed by its host.");
      } else {
        toast.error("Could not verify space code. Please try again.");
      }
      return;
    }

    joinInput.value = "";
    emit("presenceChanged");
    toast.success(`Checked into ${res.pool.name}`, {
      description: "Your presence is now live here — open Radar to browse.",
    });
  } finally {
    joiningByCode.value = false;
  }
}

function handleHostOpenRadar(pool: MatchPool) {
  if (!pool.active) {
    toast.error(`${pool.name} is paused. Resume it first to open Radar.`);
    return;
  }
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
          ({{ visibleLiveCount }})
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
      <!-- Join Space by Code / Link (Server-Validated) -->
      <form class="surface-card space-y-2.5 p-4" @submit.prevent="handleJoinByCode">
        <label
          for="space-code"
          class="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
        >
          Check in by QR code or invite link
        </label>
        <div class="flex gap-2">
          <input
            id="space-code"
            v-model="joinInput"
            :disabled="joiningByCode"
            placeholder="Enter space code or /join/ link"
            class="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring disabled:opacity-60"
          />
          <button
            type="submit"
            :disabled="joiningByCode || !joinInput.trim()"
            class="theme-motion inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
          >
            <Loader2 v-if="joiningByCode" class="size-3.5 animate-spin" aria-hidden="true" />
            <span>{{ joiningByCode ? "Checking…" : "Check In" }}</span>
          </button>
        </div>
      </form>

      <!-- Closed / Removed by Host Notices (Auto-Checked Out, User Can Remove from UI) -->
      <div v-if="removedSpaces.length > 0" class="space-y-2">
        <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-amber-500">
          Closed by Host ({{ removedSpaces.length }})
        </h2>
        <div
          v-for="item in removedSpaces"
          :key="item.id"
          class="surface-card flex items-start gap-3 border-amber-500/35 bg-amber-500/5 p-3.5"
        >
          <AlertCircle class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold text-foreground">{{ item.name }}</p>
            <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              This space was removed by its host. You have been automatically checked out.
            </p>
          </div>
          <button
            type="button"
            class="theme-motion inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground hover:border-destructive/40 hover:text-destructive"
            @click="dismissRemovedSpace(item.id)"
          >
            <Trash2 class="size-3.5" aria-hidden="true" />
            <span>Remove</span>
          </button>
        </div>
      </div>

      <!-- Joined Spaces List (Open Nearby + QR/Code Checked-In Spaces Only) -->
      <div class="space-y-2.5">
        <div class="flex items-center justify-between px-1">
          <h2 class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Checked-In Spaces ({{ joinedPools.length }})
          </h2>
          <span class="text-[11px] text-muted-foreground tabular-nums">
            {{ visibleLiveCount }} visible in Radar
          </span>
        </div>

        <article
          v-for="pool in joinedPools"
          :key="pool.id"
          :class="
            cn(
              'surface-card space-y-3 p-4 transition-colors',
              !pool.active && pool.id !== 'open'
                ? 'border-amber-500/35 opacity-90'
                : isSpaceActive(pool.id)
                  ? 'border-primary/45'
                  : 'opacity-85',
            )
          "
        >
          <div class="flex items-start gap-3">
            <span
              :class="
                cn(
                  'grid size-11 shrink-0 place-items-center rounded-xl',
                  !pool.active && pool.id !== 'open'
                    ? 'bg-amber-500/15 text-amber-500'
                    : isSpaceActive(pool.id)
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
                  v-if="!pool.active && pool.id !== 'open'"
                  class="shrink-0 text-xs font-semibold text-amber-500"
                >
                  Paused by host
                </span>
                <span
                  v-else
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
                <template v-else-if="!pool.active">
                  Host paused check-ins — hidden until reopened, or check out to remove.
                </template>
                <template v-else>
                  {{ pool.category ? POOL_CATEGORY_LABELS[pool.category] : "Venue Space" }}
                  {{ pool.hostedByMe ? " · Hosted by you" : " · QR checked in" }}
                </template>
              </p>

              <p
                v-if="pool.active && pool.offer?.active"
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
              v-if="pool.active || pool.id === 'open'"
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
            <div
              v-else
              class="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 text-xs font-medium text-amber-500"
            >
              <PauseCircle class="size-3.5 shrink-0" aria-hidden="true" />
              <span>Paused by host</span>
            </div>

            <button
              v-if="(pool.active || pool.id === 'open') && isSpaceActive(pool.id)"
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
              aria-label="Check out and remove space"
              class="theme-motion inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:border-destructive/40 hover:text-destructive disabled:opacity-60"
              @click="handleCheckOut(pool)"
            >
              <LogOut class="size-3.5" aria-hidden="true" />
              <span>Check out</span>
            </button>
          </div>
        </article>
      </div>

      <!-- Symmetric Presence Explainer -->
      <div class="surface-card space-y-1 p-4 text-xs text-muted-foreground">
        <p class="font-semibold text-foreground">Symmetric presence &amp; clean check-out</p>
        <p class="leading-relaxed">
          Pausing hides you in that space and hides its visitors from your Radar until you resume.
          Checking out of a venue space removes it completely from your list; scan its QR or enter
          its code to rejoin anytime.
        </p>
      </div>
    </div>

    <!-- Sub-Tab 2: Host Mode (Create, Print QR, Offers, Pause, Delete) -->
    <HostModeDashboard v-else @open-radar="handleHostOpenRadar" />
  </div>
</template>
