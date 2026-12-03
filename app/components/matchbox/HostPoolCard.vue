<script setup lang="ts">
import { ref, computed } from "vue";
import {
  MapPin,
  MessageSquare,
  Pause,
  Pencil,
  Play,
  Plus,
  Printer,
  QrCode,
  Settings2,
  TicketPercent,
  Trash2,
  UserX,
  Users,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import PoolCategoryIcon from "~/components/matchbox/PoolCategoryIcon.vue";
import PrintablePoolCard from "~/components/matchbox/PrintablePoolCard.vue";
import SpaceFeedPanel from "~/components/matchbox/SpaceFeedPanel.vue";
import { makeCouponCode } from "~~/shared/matchbox/pools";
import {
  DEFAULT_CHECKIN_TTL_MINUTES,
  POOL_CATEGORY_LABELS,
  type MatchPool,
  type OfferTriggerType,
  type PoolOffer,
} from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

const TRIGGER_LABELS: Record<OfferTriggerType, string> = {
  pair_match: "Pair Match",
  game_winner: "Game Winner",
  puzzle_match: "Puzzle Match",
  general: "All Checked-In",
};

const props = defineProps<{
  pool: MatchPool;
  liveVisitors: number;
  isQrExpanded: boolean;
}>();

const emit = defineEmits<{
  toggleQr: [];
  openRadar: [];
  toggleActive: [];
  clearSpace: [clearPosts: boolean];
  updateSettings: [
    patch: {
      discoverableOnMap?: boolean;
      requirePreapproval?: boolean;
      feedPaused?: boolean;
      checkinTtlMinutes?: number;
      endsAt?: string | null;
    },
  ];
  upsertOfferItem: [offer: Omit<PoolOffer, "redemptions">];
  deleteOfferItem: [offerId: string];
  updateOffer: [offer: PoolOffer | undefined];
  delete: [];
}>();

const showSettings = ref(false);
const showFeedMod = ref(false);
const isEditingOffer = ref(false);
const confirmingClear = ref(false);
const clearPostsToo = ref(false);

const allOffers = computed<PoolOffer[]>(() => {
  if (props.pool.offers && props.pool.offers.length > 0) return props.pool.offers;
  return props.pool.offer ? [props.pool.offer] : [];
});

const editOfferDraft = ref<PoolOffer>({
  title: "",
  discountLabel: "",
  code: "",
  terms: "",
  active: true,
  triggerType: "pair_match",
  maxRedemptions: null,
  redemptions: 0,
});

const editOfferCode = computed({
  get: () => editOfferDraft.value.code,
  set: (v: string) => {
    editOfferDraft.value.code = v.toUpperCase();
  },
});

function openNewOfferEditor() {
  isEditingOffer.value = true;
  editOfferDraft.value = {
    title: `2-for-1 Special at ${props.pool.name}`,
    discountLabel: "20% OFF",
    code: makeCouponCode(props.pool.name),
    terms: `Order together at ${props.pool.name} and show your match or winner badge.`,
    active: true,
    triggerType: "pair_match",
    maxRedemptions: null,
    redemptions: 0,
  };
}

function openEditOffer(offer: PoolOffer) {
  isEditingOffer.value = true;
  editOfferDraft.value = {
    ...offer,
    triggerType: offer.triggerType ?? "pair_match",
    maxRedemptions: offer.maxRedemptions ?? null,
  };
}

function saveOfferEdit() {
  if (!editOfferDraft.value.title.trim() || !editOfferDraft.value.discountLabel.trim()) {
    toast.error("Enter a discount badge and offer headline");
    return;
  }
  const cleanPayload: Omit<PoolOffer, "redemptions"> = {
    ...(editOfferDraft.value.id ? { id: editOfferDraft.value.id } : {}),
    title: editOfferDraft.value.title.trim(),
    discountLabel: editOfferDraft.value.discountLabel.trim(),
    code: (editOfferDraft.value.code.trim() || makeCouponCode(props.pool.name)).toUpperCase(),
    terms: editOfferDraft.value.terms.trim() || "Order together and show your mutual match.",
    active: editOfferDraft.value.active,
    triggerType: editOfferDraft.value.triggerType ?? "pair_match",
    maxRedemptions: editOfferDraft.value.maxRedemptions ?? null,
  };
  emit("upsertOfferItem", cleanPayload);
  isEditingOffer.value = false;
  toast.success(`Saved voucher for ${props.pool.name}`);
}

function toggleOfferActive(offer: PoolOffer) {
  if (offer.id) {
    emit("upsertOfferItem", {
      ...offer,
      active: !offer.active,
    });
  } else {
    emit("updateOffer", {
      ...offer,
      active: !offer.active,
    });
  }
}

function removeOffer(offer: PoolOffer) {
  if (offer.id) {
    emit("deleteOfferItem", offer.id);
  } else {
    emit("updateOffer", undefined);
  }
  isEditingOffer.value = false;
  toast("Voucher removed");
}

function handleEmptySpace() {
  emit("clearSpace", clearPostsToo.value);
  confirmingClear.value = false;
  clearPostsToo.value = false;
}
</script>

<template>
  <section class="surface-card space-y-4 p-4">
    <div class="flex flex-wrap items-start justify-between gap-3 print:hidden">
      <div class="flex min-w-0 flex-1 items-start gap-3">
        <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
          <PoolCategoryIcon :kind="pool.kind" :category="pool.category" />
        </span>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-baseline gap-2">
            <h3 class="font-display text-base font-bold">{{ pool.name }}</h3>
            <span
              :class="
                cn(
                  'text-[11px] font-semibold uppercase tracking-wide',
                  pool.active
                    ? 'text-emerald-500 dark:text-emerald-400'
                    : 'text-amber-500 dark:text-amber-400',
                )
              "
            >
              {{ pool.active ? "Live" : "Paused" }}
            </span>
          </div>
          <p class="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>{{ pool.category ? POOL_CATEGORY_LABELS[pool.category] : "Space" }} ·</span>
            <code class="font-mono">{{ pool.id }}</code>
            <span v-if="pool.lat != null" class="inline-flex items-center gap-0.5 text-[11px]">
              · <MapPin class="size-3 text-primary" aria-hidden="true" /> {{ pool.radiusM ?? 300 }}m
            </span>
          </p>
        </div>
      </div>

      <div class="flex items-center gap-2 rounded-xl border border-border bg-secondary/60 px-3 py-2 text-right">
        <Users
          :class="
            cn(
              'size-4 shrink-0',
              pool.active && liveVisitors > 0 ? 'text-emerald-500' : 'text-muted-foreground',
            )
          "
          aria-hidden="true"
        />
        <div>
          <p class="font-display text-sm font-bold leading-none tabular-nums">
            {{ liveVisitors }} {{ liveVisitors === 1 ? "visitor" : "visitors" }}
          </p>
          <p class="mt-0.5 text-[10px] text-muted-foreground">Active in Space</p>
        </div>
      </div>
    </div>

    <!-- Multi-Promo Vouchers Section -->
    <div class="space-y-2.5 rounded-xl border border-border bg-secondary/35 p-3 print:hidden">
      <div class="flex items-center justify-between gap-2">
        <span class="flex items-center gap-1.5 text-xs font-bold text-foreground">
          <TicketPercent class="size-3.5 text-primary" aria-hidden="true" />
          <span>Venue Promo Vouchers ({{ allOffers.length }})</span>
        </span>
        <button
          type="button"
          class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold text-primary hover:bg-secondary"
          @click="openNewOfferEditor"
        >
          <Plus class="size-3" aria-hidden="true" />
          <span>Add Voucher</span>
        </button>
      </div>

      <p v-if="allOffers.length === 0" class="text-xs text-muted-foreground">
        No promo vouchers attached yet. Add a pair-match, trivia winner, or guest voucher.
      </p>

      <div v-else class="space-y-2">
        <div
          v-for="(offer, idx) in allOffers"
          :key="offer.id ?? offer.code ?? idx"
          class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/60 p-2.5"
        >
          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-xs font-bold text-primary">{{ offer.discountLabel }}</span>
              <span class="truncate text-xs font-semibold text-foreground">{{ offer.title }}</span>
              <span class="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                {{ TRIGGER_LABELS[offer.triggerType ?? "pair_match"] }}
              </span>
              <span
                :class="
                  cn(
                    'text-[10px] font-semibold uppercase tracking-wide',
                    offer.active ? 'text-emerald-500' : 'text-muted-foreground',
                  )
                "
              >
                {{ offer.active ? "Active" : "Off" }}
              </span>
            </div>
            <p class="text-[11px] text-muted-foreground tabular-nums">
              Code <code class="font-mono font-bold text-foreground">{{ offer.code }}</code>
              · {{ offer.redemptions }} redeemed
              <template v-if="offer.maxRedemptions"> / {{ offer.maxRedemptions }} max</template>
            </p>
          </div>

          <div class="flex items-center gap-1">
            <button
              type="button"
              class="min-h-8 rounded-lg border border-border bg-background px-2 text-[11px] font-medium hover:bg-secondary"
              @click="toggleOfferActive(offer)"
            >
              {{ offer.active ? "Off" : "On" }}
            </button>
            <button
              type="button"
              :aria-label="`Edit voucher ${offer.title}`"
              class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-medium hover:bg-secondary"
              @click="openEditOffer(offer)"
            >
              <Pencil class="size-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <form
        v-if="isEditingOffer"
        class="mt-2 grid gap-2.5 border-t border-border pt-3 sm:grid-cols-2"
        @submit.prevent="saveOfferEdit"
      >
        <select
          v-model="editOfferDraft.triggerType"
          class="min-h-9 rounded-lg border border-border bg-background px-2.5 text-xs outline-none focus-visible:border-ring"
        >
          <option value="pair_match">Pair Match</option>
          <option value="game_winner">Game Winner</option>
          <option value="puzzle_match">Puzzle Card Match</option>
          <option value="general">All Checked-In</option>
        </select>
        <input
          v-model.number="editOfferDraft.maxRedemptions"
          type="number"
          min="1"
          placeholder="Max redemptions (optional)"
          class="min-h-9 rounded-lg border border-border bg-background px-2.5 text-xs outline-none focus-visible:border-ring"
        />
        <input
          v-model="editOfferDraft.discountLabel"
          placeholder="Discount (e.g. 20% OFF)"
          class="min-h-9 rounded-lg border border-border bg-background px-2.5 text-xs outline-none focus-visible:border-ring"
        />
        <input
          v-model="editOfferCode"
          placeholder="Coupon code"
          class="min-h-9 rounded-lg border border-border bg-background px-2.5 font-mono text-xs uppercase outline-none focus-visible:border-ring"
        />
        <input
          v-model="editOfferDraft.title"
          placeholder="Perk headline"
          class="min-h-9 rounded-lg border border-border bg-background px-2.5 text-xs outline-none focus-visible:border-ring sm:col-span-2"
        />
        <input
          v-model="editOfferDraft.terms"
          placeholder="Order-together / redemption terms"
          class="min-h-9 rounded-lg border border-border bg-background px-2.5 text-xs outline-none focus-visible:border-ring sm:col-span-2"
        />
        <div class="flex flex-wrap gap-2 sm:col-span-2">
          <button
            type="submit"
            class="min-h-9 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground"
          >
            Save Voucher
          </button>
          <button
            v-if="editOfferDraft.id || pool.offer"
            type="button"
            class="min-h-9 rounded-lg border border-border px-3 text-xs text-destructive hover:bg-destructive/10"
            @click="removeOffer(editOfferDraft)"
          >
            Remove
          </button>
          <button
            type="button"
            class="min-h-9 rounded-lg border border-border px-3 text-xs text-muted-foreground hover:bg-secondary"
            @click="isEditingOffer = false"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>

    <!-- Action Bar -->
    <div class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap print:hidden">
      <button
        type="button"
        :class="
          cn(
            'theme-motion inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold sm:flex-1',
            isQrExpanded
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-secondary text-secondary-foreground hover:bg-secondary/80',
          )
        "
        @click="emit('toggleQr')"
      >
        <QrCode class="size-3.5" aria-hidden="true" />
        <span>{{ isQrExpanded ? "Hide Space QR" : "Space QR & Poster" }}</span>
      </button>

      <button
        type="button"
        :class="
          cn(
            'theme-motion inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold',
            showFeedMod
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-secondary text-secondary-foreground hover:bg-secondary/80',
          )
        "
        @click="showFeedMod = !showFeedMod"
      >
        <MessageSquare class="size-3.5" aria-hidden="true" />
        <span>Moderate Feed</span>
      </button>

      <button
        type="button"
        :class="
          cn(
            'theme-motion inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold',
            showSettings
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-secondary text-secondary-foreground hover:bg-secondary/80',
          )
        "
        @click="showSettings = !showSettings"
      >
        <Settings2 class="size-3.5" aria-hidden="true" />
        <span>Controls</span>
      </button>

      <NuxtLink
        :to="{
          path: '/print',
          query: {
            from: 'host',
            venue: pool.name,
            ...(pool.offer?.active
              ? { perk: `${pool.offer.discountLabel} · ${pool.offer.title}` }
              : {}),
          },
        }"
        class="theme-motion inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
      >
        <Printer class="size-3.5" aria-hidden="true" />
        <span>Print Cards</span>
      </NuxtLink>

      <button
        type="button"
        class="theme-motion inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="emit('openRadar')"
      >
        <Users class="size-3.5" aria-hidden="true" />
        <span>Open Radar</span>
      </button>

      <button
        type="button"
        class="theme-motion inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-secondary"
        @click="emit('toggleActive')"
      >
        <template v-if="pool.active">
          <Pause class="size-3.5" aria-hidden="true" />
          <span>Pause</span>
        </template>
        <template v-else>
          <Play class="size-3.5" aria-hidden="true" />
          <span>Reopen</span>
        </template>
      </button>

      <button
        type="button"
        :aria-label="`Delete ${pool.name}`"
        class="theme-motion inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-medium text-destructive hover:bg-destructive/10"
        @click="emit('delete')"
      >
        <Trash2 class="size-3.5" aria-hidden="true" />
        <span>Delete</span>
      </button>
    </div>

    <!-- Host Space Controls & Empty Space Now -->
    <div v-if="showSettings" class="space-y-3 rounded-xl border border-border bg-secondary/25 p-3.5 text-xs print:hidden">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="font-semibold text-foreground">Discoverable on Nearby Map</span>
        <button
          type="button"
          class="rounded-lg border border-border bg-background px-3 py-1 font-semibold"
          @click="emit('updateSettings', { discoverableOnMap: !(pool.discoverableOnMap ?? true) })"
        >
          {{ (pool.discoverableOnMap ?? true) ? "Shown on map" : "Hidden" }}
        </button>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="font-semibold text-foreground">Feed pre-approval queue</span>
        <button
          type="button"
          class="rounded-lg border border-border bg-background px-3 py-1 font-semibold"
          @click="emit('updateSettings', { requirePreapproval: !pool.requirePreapproval })"
        >
          {{ pool.requirePreapproval ? "Approval required" : "Instant publish" }}
        </button>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="font-semibold text-foreground">Pause Space Feed posting</span>
        <button
          type="button"
          class="rounded-lg border border-border bg-background px-3 py-1 font-semibold"
          @click="emit('updateSettings', { feedPaused: !pool.feedPaused })"
        >
          {{ pool.feedPaused ? "Feed paused" : "Feed open" }}
        </button>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="font-semibold text-foreground">Check-in timeout</span>
        <select
          :value="pool.checkinTtlMinutes ?? DEFAULT_CHECKIN_TTL_MINUTES"
          class="rounded-lg border border-border bg-background px-2.5 py-1 text-xs"
          @change="
            emit('updateSettings', {
              checkinTtlMinutes: Number(($event.target as HTMLSelectElement).value),
            })
          "
        >
          <option :value="60">1 hour</option>
          <option :value="120">2 hours</option>
          <option :value="180">3 hours</option>
          <option :value="360">6 hours</option>
          <option :value="720">12 hours</option>
          <option :value="1440">24 hours</option>
        </select>
      </div>

      <div class="border-t border-border pt-3">
        <div v-if="!confirmingClear" class="flex items-center justify-between gap-2">
          <p class="text-[11px] text-muted-foreground">
            Closing for the night? Check everyone out at once.
          </p>
          <button
            type="button"
            class="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 font-semibold text-amber-600 dark:text-amber-400"
            @click="confirmingClear = true"
          >
            <UserX class="size-3.5" aria-hidden="true" />
            <span>Empty Space Now</span>
          </button>
        </div>
        <div v-else class="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5">
          <label class="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-foreground">
            <input v-model="clearPostsToo" type="checkbox" class="size-3.5 accent-primary" />
            <span>Also clear all Space Feed posts</span>
          </label>
          <div class="flex gap-2">
            <button
              type="button"
              class="min-h-8 rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white"
              @click="handleEmptySpace"
            >
              Confirm Empty Space
            </button>
            <button
              type="button"
              class="min-h-8 rounded-lg border border-border bg-background px-3 text-xs"
              @click="confirmingClear = false"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Host Inline Space Feed Moderation -->
    <div v-if="showFeedMod" class="border-t border-border pt-4 print:hidden">
      <SpaceFeedPanel :short-id="pool.id" :space-name="pool.name" :include-pending="true" />
    </div>

    <PrintablePoolCard v-if="isQrExpanded" :pool="pool" />
  </section>
</template>
