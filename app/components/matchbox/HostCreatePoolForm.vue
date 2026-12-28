<script setup lang="ts">
import { ref, computed } from "vue";
import { MapPin, Plus, Settings2, TicketPercent } from "lucide-vue-next";
import { toast } from "vue-sonner";
import LocationLockCard from "~/components/matchbox/LocationLockCard.vue";
import { useLocationLock } from "~/features/location/useLocationLock";
import { POOL_CATEGORY_OPTIONS, makeCouponCode } from "~~/shared/matchbox/pools";
import {
  DEFAULT_CHECKIN_TTL_MINUTES,
  type OfferTriggerType,
  type PoolCategory,
  type PoolOffer,
} from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

export interface CreatePoolInput {
  name: string;
  category: PoolCategory;
  blurb: string;
  lat: number;
  lng: number;
  radiusM: number;
  discoverableOnMap: boolean;
  requirePreapproval: boolean;
  checkinTtlMinutes: number;
  endsAt: string | null;
  offer?: Omit<PoolOffer, "redemptions">;
}

const props = withDefaults(
  defineProps<{
    submitting?: boolean;
  }>(),
  {
    submitting: false,
  },
);

const emit = defineEmits<{
  createPool: [input: CreatePoolInput];
}>();

const hostName = ref("");
const hostCategory = ref<PoolCategory>("cafe");
const hostBlurb = ref("");

const {
  pinLocation,
  radiusM,
  locationLabel,
  geoStatus,
  geoCoords,
  geoSource,
  geoError,
  requestGps,
  selectOsmLocation,
} = useLocationLock({ defaultRadiusM: 200 });
pinLocation.value = true;

const discoverableOnMap = ref(true);
const requirePreapproval = ref(false);
const checkinTtlMinutes = ref(DEFAULT_CHECKIN_TTL_MINUTES);
const endsAtLocal = ref("");

const includeOffer = ref(false);
const offerTriggerType = ref<OfferTriggerType>("pair_match");
const discountLabel = ref("");
const offerTitle = ref("");
const offerCode = ref("");
const offerTerms = ref("");

const offerCodeModel = computed({
  get: () => offerCode.value,
  set: (v: string) => {
    offerCode.value = v.toUpperCase();
  },
});

function handleSubmit() {
  if (!hostName.value.trim()) {
    toast.error("Enter a café, festival, party, or event name");
    return;
  }
  if (!geoCoords.value) {
    toast.error("Pin your venue's physical GPS location (Detect GPS or search OSM) so visitors can check in on-site.");
    return;
  }

  let parsedEndsAt: string | null = null;
  if (endsAtLocal.value.trim()) {
    const ts = Date.parse(endsAtLocal.value);
    if (Number.isFinite(ts) && ts > Date.now()) {
      parsedEndsAt = new Date(ts).toISOString();
    } else {
      toast.error("Closing time must be in the future.");
      return;
    }
  }

  const offerPayload: Omit<PoolOffer, "redemptions"> | undefined = includeOffer.value
    ? {
        title: offerTitle.value.trim() || "Order Together Discount",
        discountLabel: discountLabel.value.trim() || "15% OFF",
        code: (offerCode.value.trim() || makeCouponCode(hostName.value)).toUpperCase(),
        terms:
          offerTerms.value.trim() ||
          "Order together at the counter or stand & show your mutual match thread.",
        active: true,
        triggerType: offerTriggerType.value,
      }
    : undefined;

  emit("createPool", {
    name: hostName.value,
    category: hostCategory.value,
    blurb: hostBlurb.value,
    lat: geoCoords.value.lat,
    lng: geoCoords.value.lng,
    radiusM: radiusM.value,
    discoverableOnMap: discoverableOnMap.value,
    requirePreapproval: requirePreapproval.value,
    checkinTtlMinutes: checkinTtlMinutes.value,
    endsAt: parsedEndsAt,
    offer: offerPayload,
  });
}
</script>

<template>
  <form class="surface-card space-y-4 p-5 print:hidden" @submit.prevent="handleSubmit">
    <div class="space-y-1">
      <h2 class="font-display text-lg font-bold">Create a Space &amp; Pair Perk</h2>
      <p class="text-xs text-muted-foreground">
        Built for local cafés, folk festivals, organized parties, and campus venues. Visitors check
        in by scanning your venue QR while physically inside your venue radius.
      </p>
    </div>

    <div class="space-y-1.5">
      <label for="host-name" class="block text-xs font-semibold">
        Business, festival stage, or event name
      </label>
      <input
        id="host-name"
        v-model="hostName"
        maxlength="54"
        placeholder="Enter your venue, stage, or event name"
        class="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring"
      />
    </div>

    <div class="space-y-1.5">
      <p class="text-xs font-semibold">Venue or event type</p>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="c in POOL_CATEGORY_OPTIONS"
          :key="c.id"
          type="button"
          :class="
            cn(
              'min-h-9 rounded-xl border px-3 text-xs font-medium',
              hostCategory === c.id
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-secondary text-secondary-foreground hover:bg-secondary/80',
            )
          "
          @click="hostCategory = c.id"
        >
          {{ c.label }}
        </button>
      </div>
    </div>

    <div class="space-y-1.5">
      <label for="host-blurb" class="block text-xs font-semibold">
        Table tent / festival poster message
        <span class="font-normal text-muted-foreground">(optional)</span>
      </label>
      <input
        id="host-blurb"
        v-model="hostBlurb"
        maxlength="110"
        placeholder="Scan while you grab coffee or enjoy the band — meet someone here."
        class="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring"
      />
    </div>

    <!-- Required Venue GPS Geofence -->
    <div class="space-y-2 rounded-xl border border-border bg-secondary/30 p-3.5">
      <p class="flex items-center gap-1.5 text-xs font-bold text-foreground">
        <MapPin class="size-4 text-primary" aria-hidden="true" />
        <span>Physical Venue Location &amp; Check-In Radius (Required)</span>
      </p>
      <LocationLockCard
        v-model:radius-m="radiusM"
        v-model:location-label="locationLabel"
        :pin-location="pinLocation"
        :geo-status="geoStatus"
        :geo-coords="geoCoords"
        :geo-source="geoSource"
        :geo-error="geoError"
        description="Visitors must be physically inside this radius when scanning your QR to join, and pause automatically if they leave."
        @toggle-pin-location="() => {}"
        @request-gps="requestGps"
        @select-osm-location="selectOsmLocation"
      />
    </div>

    <!-- Map Discovery, Feed Moderation & Check-In TTL -->
    <div class="space-y-3 rounded-xl border border-border bg-secondary/30 p-3.5 text-xs">
      <p class="flex items-center gap-1.5 font-bold text-foreground">
        <Settings2 class="size-4 text-primary" aria-hidden="true" />
        <span>Space Visibility, Feed &amp; Session Rules</span>
      </p>

      <label class="flex cursor-pointer items-start justify-between gap-3">
        <div>
          <span class="font-semibold text-foreground">Show live headcount on Nearby Map</span>
          <span class="block text-[11px] text-muted-foreground">
            Shows venue pin &amp; attendee count only (no profiles, no remote joining).
          </span>
        </div>
        <input v-model="discoverableOnMap" type="checkbox" class="mt-0.5 size-4 accent-primary" />
      </label>

      <label class="flex cursor-pointer items-start justify-between gap-3">
        <div>
          <span class="font-semibold text-foreground">Require host approval before feed posts go live</span>
          <span class="block text-[11px] text-muted-foreground">
            Hold visitor Space Feed posts in a pending queue until you approve them.
          </span>
        </div>
        <input v-model="requirePreapproval" type="checkbox" class="mt-0.5 size-4 accent-primary" />
      </label>

      <div class="grid gap-2.5 sm:grid-cols-2">
        <div class="space-y-1">
          <label for="checkin-ttl" class="block text-[11px] font-semibold">
            Auto check-out timeout
          </label>
          <select
            id="checkin-ttl"
            v-model.number="checkinTtlMinutes"
            class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs outline-none focus-visible:border-ring"
          >
            <option :value="60">1 hour</option>
            <option :value="120">2 hours</option>
            <option :value="180">3 hours (default)</option>
            <option :value="360">6 hours</option>
            <option :value="720">12 hours</option>
            <option :value="1440">24 hours</option>
          </select>
        </div>

        <div class="space-y-1">
          <label for="space-ends-at" class="block text-[11px] font-semibold">
            Closing / expiry time <span class="font-normal text-muted-foreground">(optional)</span>
          </label>
          <input
            id="space-ends-at"
            v-model="endsAtLocal"
            type="datetime-local"
            class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs outline-none focus-visible:border-ring"
          />
        </div>
      </div>
    </div>

    <div class="space-y-3 rounded-xl border border-border bg-secondary/40 p-3.5">
      <label class="flex cursor-pointer items-start justify-between gap-3">
        <div>
          <span class="flex items-center gap-1.5 text-xs font-bold text-foreground">
            <TicketPercent class="size-4 text-primary" aria-hidden="true" />
            <span>Include Venue Promo / Discount Voucher</span>
          </span>
          <span class="mt-0.5 block text-[11px] text-muted-foreground">
            Add more vouchers anytime after creation (pair matches, trivia winners, or general).
          </span>
        </div>
        <input v-model="includeOffer" type="checkbox" class="mt-0.5 size-4 accent-primary" />
      </label>

      <div v-if="includeOffer" class="grid gap-3 pt-1 sm:grid-cols-2">
        <div class="space-y-1 sm:col-span-2">
          <label for="offer-trigger" class="block text-[11px] font-semibold">Unlock rule</label>
          <select
            id="offer-trigger"
            v-model="offerTriggerType"
            class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs outline-none focus-visible:border-ring"
          >
            <option value="pair_match">Matched Pair (Mutual Wave / Chat)</option>
            <option value="game_winner">Icebreaker Game Winner</option>
            <option value="puzzle_match">Puzzle Card Pair</option>
            <option value="general">Checked-In Guest Perk</option>
          </select>
        </div>

        <div class="space-y-1">
          <label for="offer-discount" class="block text-[11px] font-semibold">
            Discount badge
          </label>
          <input
            id="offer-discount"
            v-model="discountLabel"
            maxlength="20"
            placeholder="20% OFF, 2-for-1, €2 OFF"
            class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs outline-none focus-visible:border-ring"
          />
        </div>

        <div class="space-y-1">
          <label for="offer-code" class="block text-[11px] font-semibold">Coupon code</label>
          <div class="flex gap-1.5">
            <input
              id="offer-code"
              v-model="offerCodeModel"
              maxlength="18"
              placeholder="LINDEN-PAIR"
              class="min-h-10 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 font-mono text-xs uppercase outline-none focus-visible:border-ring"
            />
            <button
              type="button"
              class="min-h-10 shrink-0 rounded-xl border border-border bg-background px-2.5 text-[11px] font-medium hover:bg-secondary"
              @click="offerCode = makeCouponCode(hostName || 'PAIR')"
            >
              Random
            </button>
          </div>
        </div>

        <div class="space-y-1 sm:col-span-2">
          <label for="offer-title" class="block text-[11px] font-semibold">Perk headline</label>
          <input
            id="offer-title"
            v-model="offerTitle"
            maxlength="70"
            placeholder="e.g. 2-for-1 Drinks Together, Festival Pretzel + Cider Pair"
            class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs outline-none focus-visible:border-ring"
          />
        </div>

        <div class="space-y-1 sm:col-span-2">
          <label for="offer-terms" class="block text-[11px] font-semibold">
            Order-together rule
          </label>
          <input
            id="offer-terms"
            v-model="offerTerms"
            maxlength="120"
            placeholder="Order together at the counter or stand & show your mutual match thread."
            class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs outline-none focus-visible:border-ring"
          />
        </div>
      </div>
    </div>

    <button
      type="submit"
      :disabled="props.submitting"
      class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft disabled:cursor-not-allowed disabled:opacity-60"
    >
      <Plus class="size-4" aria-hidden="true" />
      <span>{{ props.submitting ? "Creating Space…" : "Create Space & Generate Unique QR" }}</span>
    </button>
  </form>
</template>
