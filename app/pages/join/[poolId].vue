<script setup lang="ts">
import { ref, computed, watch } from "vue";
import {
  AlertCircle,
  Check,
  Loader2,
  LocateFixed,
  PauseCircle,
  ShieldCheck,
  TicketPercent,
  Users,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import FeatureUnavailableCard from "~/components/matchbox/FeatureUnavailableCard.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import RadarOptInCard from "~/components/matchbox/RadarOptInCard.vue";
import PoolCategoryIcon from "~/components/matchbox/PoolCategoryIcon.vue";
import { formatPoolFallbackName, isValidPoolCategory } from "~~/shared/matchbox/pools";
import { useAuthed } from "~/composables/useAuthed";
import { useGeolocation } from "~/composables/useGeolocation";
import { useMatchbox } from "~/composables/useMatchbox";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { POOL_CATEGORY_LABELS, type PoolCategory, type PoolOffer } from "~~/shared/matchbox/types";

useSeoMeta({
  title: "Join Space — DropNote",
  description:
    "Check in to a local DropNote venue, festival, party, or campus Space with your signed-in account.",
});

const route = useRoute();
const { authed, ready: authReady, canAccessRadarSpaces, userRadarEnabled } = useAuthed();
const isOnline = useOnlineStatus();
const { state, poolLiveCount, joinAndVerifySpace, lookupSpace, isSpaceActive } = useMatchbox();
const { requestLocation, status: geoStatus, error: geoError } = useGeolocation();
const joining = ref(false);
const locationRejectionMsg = ref<string | null>(null);

const poolId = computed(() => String(route.params.poolId ?? ""));
const qName = computed(() => (typeof route.query.name === "string" ? route.query.name : undefined));
const qCat = computed<PoolCategory | undefined>(() =>
  isValidPoolCategory(route.query.cat) ? route.query.cat : undefined,
);
const qOffer = computed(() => (typeof route.query.offer === "string" ? route.query.offer : undefined));
const qDisc = computed(() => (typeof route.query.disc === "string" ? route.query.disc : undefined));
const qCode = computed(() => (typeof route.query.code === "string" ? route.query.code : undefined));

interface RemotePoolInfo {
  id: string;
  name: string;
  category: PoolCategory;
  blurb: string;
  hostedByMe: boolean;
  active: boolean;
  liveVisitors: number;
  offer?: PoolOffer;
}

const lookupState = ref<"idle" | "loading" | "found" | "not_found" | "expired" | "error">("idle");
const lookupErrorMsg = ref<string | null>(null);
const remotePool = ref<RemotePoolInfo | null>(null);
const retrying = ref(false);

async function retryConnectionAndVerify() {
  if (retrying.value) return;
  retrying.value = true;
  try {
    const ok = await checkConnection();
    if (ok) {
      await verifySpace();
    }
  } finally {
    retrying.value = false;
  }
}

async function verifySpace() {
  if (!isOnline.value) {
    lookupState.value = "error";
    return;
  }
  if (!authed.value || !canAccessRadarSpaces.value || !poolId.value || poolId.value === "open") {
    lookupState.value = poolId.value === "open" ? "found" : "idle";
    return;
  }
  lookupState.value = "loading";
  lookupErrorMsg.value = null;
  try {
    const res = await lookupSpace(poolId.value);
    if (!res.found) {
      remotePool.value = null;
      lookupState.value = res.reason === "expired" ? "expired" : "not_found";
      return;
    }
    remotePool.value = res.pool;
    lookupState.value = "found";
  } catch (e) {
    lookupState.value = "error";
    lookupErrorMsg.value = sanitizeErrorMessage(e, "Could not verify Space right now.");
  }
}

watch(
  [authReady, authed, canAccessRadarSpaces, poolId],
  ([ready, isAuthed, canUseRadar]) => {
    if (ready && isAuthed && canUseRadar) {
      void verifySpace();
    }
  },
  { immediate: true },
);

const existingPool = computed(() => state.value.pools.find((p) => p.id === poolId.value));
const displayName = computed(
  () =>
    remotePool.value?.name ??
    existingPool.value?.name ??
    formatPoolFallbackName(poolId.value, qName.value),
);
const displayCategory = computed<PoolCategory>(
  () => remotePool.value?.category ?? existingPool.value?.category ?? qCat.value ?? "other",
);
const categoryLabel = computed(() => POOL_CATEGORY_LABELS[displayCategory.value]);
const isHostPaused = computed(
  () => poolId.value !== "open" && remotePool.value !== null && !remotePool.value.active,
);

const previewOffer = computed<Omit<PoolOffer, "redemptions"> | undefined>(() => {
  if (remotePool.value?.offer?.active) return remotePool.value.offer;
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

const presentCount = computed(() =>
  remotePool.value ? remotePool.value.liveVisitors : poolLiveCount(poolId.value),
);
const alreadyJoined = computed(() => isSpaceActive(poolId.value));

async function handleJoin() {
  if (poolId.value === "open") {
    void navigateTo("/radar");
    return;
  }
  if (lookupState.value === "not_found" || lookupState.value === "expired") {
    toast.error("This space has been removed or has ended.");
    return;
  }
  if (isHostPaused.value) {
    toast.error(`${displayName.value} is currently paused by its host.`);
    return;
  }
  if (joining.value) return;
  joining.value = true;
  locationRejectionMsg.value = null;

  try {
    const coords = await requestLocation();
    if (!coords) {
      locationRejectionMsg.value =
        geoError.value || "Enable GPS location access to verify you are physically at this venue.";
      toast.error(locationRejectionMsg.value);
      return;
    }

    const res = await joinAndVerifySpace(
      remotePool.value?.id ?? poolId.value,
      { lat: coords.lat, lng: coords.lng, accuracyM: coords.accuracyM ?? undefined },
      {
        name: displayName.value,
        category: displayCategory.value,
        blurb: remotePool.value?.blurb,
        hostedByMe: remotePool.value?.hostedByMe,
        active: true,
        liveVisitors: remotePool.value?.liveVisitors,
        offer: remotePool.value?.offer ?? previewOffer.value,
      },
    );

    if (!res.ok) {
      if (res.reason === "outside_radius") {
        locationRejectionMsg.value = `You appear to be outside ${displayName.value}'s check-in zone. Move inside the venue and try again.`;
      } else if (res.reason === "expired") {
        locationRejectionMsg.value = "This Space has ended.";
      } else {
        locationRejectionMsg.value = "Could not verify on-site QR check-in.";
      }
      toast.error(locationRejectionMsg.value);
      return;
    }

    toast.success(`Checked into ${res.pool.name}`, {
      description: previewOffer.value
        ? `Match here to unlock ${previewOffer.value.discountLabel}: ${previewOffer.value.title}.`
        : "Your presence is now live here. Pause or check out any time under Spaces.",
    });
    void navigateTo({ path: "/radar", query: { space: res.pool.id } });
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not verify venue check-in right now."));
  } finally {
    joining.value = false;
  }
}
</script>

<template>
  <AppShell title="Join Space" subtitle="QR / code check-in" :back="{ to: '/spaces', label: 'Spaces' }">
    <OfflineFallbackCard
      v-if="!isOnline || lookupState === 'error'"
      :title="!isOnline ? 'You are currently offline' : 'Could not verify Space'"
      :description="
        !isOnline
          ? 'Checking into a Space requires an internet connection. Your saved chats and scanner are still available.'
          : (lookupErrorMsg || 'Could not reach this Space right now. Please try again.')
      "
      :retrying="retrying || lookupState === 'loading'"
      @retry="retryConnectionAndVerify"
    />

    <div
      v-else-if="!authReady || (authed && canAccessRadarSpaces && lookupState === 'loading')"
      class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
    >
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>{{ !authReady ? "Checking session…" : "Verifying Space…" }}</span>
    </div>

    <FeatureUnavailableCard
      v-else-if="!canAccessRadarSpaces"
      title="Spaces aren't in this release"
      description="Venue Space check-ins are disabled for this release. You can still explore AirNotes, DropCodes, and Quick QRs."
    />

    <RadarAuthGate
      v-else-if="!authed"
      :title="`Sign in to join ${displayName}`"
      description="Verify your email with a 6-digit code to check into this Radar space and meet people here."
    />

    <RadarOptInCard
      v-else-if="!userRadarEnabled"
      :title="`Enable Radar to join ${displayName}`"
      description="Radar is currently off on your account. Enable it to check into this Space and meet people here."
    />

    <!-- Space Not Found / Removed / Expired -->
    <section
      v-else-if="lookupState === 'not_found' || lookupState === 'expired'"
      class="surface-card space-y-4 p-6 text-center"
    >
      <div class="mx-auto grid size-14 place-items-center rounded-2xl bg-amber-500/15 text-amber-500">
        <AlertCircle class="size-6" aria-hidden="true" />
      </div>
      <div class="space-y-1.5">
        <h2 class="font-display text-xl font-bold">
          {{ lookupState === "expired" ? "This Space has ended" : "Space closed or not found" }}
        </h2>
        <p class="mx-auto max-w-xs text-sm text-muted-foreground">
          The host may have removed this Space or the invite code
          <code class="font-mono text-foreground">{{ poolId }}</code> is no longer active.
        </p>
      </div>
      <NuxtLink
        to="/spaces"
        class="theme-motion inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft"
      >
        Back to Spaces
      </NuxtLink>
    </section>

    <div v-else class="space-y-4">
      <section class="surface-card space-y-5 p-6 text-center">
        <div
          :class="
            isHostPaused
              ? 'mx-auto grid size-14 place-items-center rounded-2xl bg-amber-500/15 text-amber-500'
              : 'mx-auto grid size-14 place-items-center rounded-2xl bg-primary/15 text-primary'
          "
        >
          <PauseCircle v-if="isHostPaused" class="size-6" aria-hidden="true" />
          <PoolCategoryIcon v-else :category="displayCategory" class="size-6" />
        </div>

        <div class="space-y-1.5">
          <p class="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
            {{ categoryLabel }}
          </p>
          <h2 class="font-display text-2xl font-bold">{{ displayName }}</h2>
          <p class="mx-auto max-w-xs text-sm text-muted-foreground">
            {{
              isHostPaused
                ? "This space is currently paused by its host. Check back once the host reopens check-ins."
                : (remotePool?.blurb ??
                  existingPool?.blurb ??
                  "You scanned a table, tent, or event poster. Check in to see who else is here right now.")
            }}
          </p>
        </div>

        <div class="flex flex-wrap items-center justify-center gap-2 text-xs">
          <span
            v-if="isHostPaused"
            class="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-1 font-semibold text-amber-500"
          >
            Paused by host
          </span>
          <span
            v-else
            class="inline-flex items-center gap-1.5 rounded-xl bg-secondary px-3 py-1 font-medium text-secondary-foreground tabular-nums"
          >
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
          v-if="!isHostPaused && previewOffer"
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
            Verified QR + Physical Location Check-In
          </p>
          <p>
            Checking into a venue Space verifies both this on-site QR and your physical presence
            inside the venue radius. If you step away, your presence pauses automatically and
            resumes when you return.
          </p>
        </div>

        <div
          v-if="locationRejectionMsg"
          class="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-left text-xs text-destructive"
        >
          {{ locationRejectionMsg }}
        </div>

        <div class="space-y-2 pt-1">
          <button
            type="button"
            :disabled="isHostPaused || joining || geoStatus === 'locating'"
            class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft disabled:opacity-50"
            @click="void handleJoin()"
          >
            <Loader2
              v-if="joining || geoStatus === 'locating'"
              class="size-4 animate-spin"
              aria-hidden="true"
            />
            <LocateFixed v-else-if="!alreadyJoined" class="size-4" aria-hidden="true" />
            <Check v-else class="size-4" aria-hidden="true" />
            <span>
              {{
                isHostPaused
                  ? "Check-ins paused by host"
                  : joining || geoStatus === "locating"
                    ? "Verifying venue GPS…"
                    : alreadyJoined
                      ? "Verify GPS & Open Radar"
                      : `Verify Location & Check into ${displayName}`
              }}
            </span>
          </button>

          <NuxtLink
            to="/spaces"
            class="theme-motion flex min-h-11 w-full items-center justify-center rounded-xl border border-border bg-secondary text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
          >
            Manage my Spaces
          </NuxtLink>
        </div>
      </section>
    </div>
  </AppShell>
</template>
