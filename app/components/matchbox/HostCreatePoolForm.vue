<script setup lang="ts">
import { ref } from "vue";
import { Plus, TicketPercent } from "lucide-vue-next";
import { toast } from "vue-sonner";
import { POOL_CATEGORY_OPTIONS, makeCouponCode } from "~~/shared/matchbox/pools";
import type { MatchPool, PoolCategory, PoolOffer } from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

const props = defineProps<{
  onCreatePool: (input: {
    name: string;
    category: PoolCategory;
    blurb: string;
    offer?: Omit<PoolOffer, "redemptions">;
  }) => MatchPool;
}>();

const hostName = ref("");
const hostCategory = ref<PoolCategory>("cafe");
const hostBlurb = ref("");

const includeOffer = ref(false);
const discountLabel = ref("");
const offerTitle = ref("");
const offerCode = ref("");
const offerTerms = ref("");

function handleSubmit() {
  if (!hostName.value.trim()) {
    toast.error("Enter a café, festival, party, or event name");
    return;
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
      }
    : undefined;

  const created = props.onCreatePool({
    name: hostName.value,
    category: hostCategory.value,
    blurb: hostBlurb.value,
    offer: offerPayload,
  });

  hostName.value = "";
  hostBlurb.value = "";
  toast.success(`Created "${created.name}"`, {
    description: offerPayload
      ? `Unique Pool QR & coupon ${offerPayload.code} ready to print.`
      : "Unique Pool QR ready to print below.",
  });
}
</script>

<template>
  <form class="surface-card space-y-4 p-5 print:hidden" @submit.prevent="handleSubmit">
    <div class="space-y-1">
      <h2 class="font-display text-lg font-bold">Create Host Pool &amp; Pair Discount</h2>
      <p class="text-xs text-muted-foreground">
        Built for local cafés, folk festivals, organized parties, and campus spaces. Print the
        unique QR so guests check in and unlock paired order perks.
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

    <div class="space-y-3 rounded-xl border border-border bg-secondary/40 p-3.5">
      <label class="flex cursor-pointer items-start justify-between gap-3">
        <div>
          <span class="flex items-center gap-1.5 text-xs font-bold text-foreground">
            <TicketPercent class="size-4 text-primary" aria-hidden="true" />
            <span>Include Matched-Pair Discount / Coupon</span>
          </span>
          <span class="mt-0.5 block text-[11px] text-muted-foreground">
            Visitors who match in this pool unlock this coupon when ordering together.
          </span>
        </div>
        <input v-model="includeOffer" type="checkbox" class="mt-0.5 size-4 accent-primary" />
      </label>

      <div v-if="includeOffer" class="grid gap-3 pt-1 sm:grid-cols-2">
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
              :value="offerCode"
              maxlength="18"
              placeholder="LINDEN-PAIR"
              class="min-h-10 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 font-mono text-xs uppercase outline-none focus-visible:border-ring"
              @input="offerCode = ($event.target as HTMLInputElement).value.toUpperCase()"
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
      class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft"
    >
      <Plus class="size-4" aria-hidden="true" />
      <span>Create Pool &amp; Generate Unique QR</span>
    </button>
  </form>
</template>
