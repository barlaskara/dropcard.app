<script setup lang="ts">
import { ref, computed } from "vue";
import { Pause, Pencil, Play, Printer, QrCode, TicketPercent, Trash2, Users } from "lucide-vue-next";
import { toast } from "vue-sonner";
import PoolCategoryIcon from "~/components/matchbox/PoolCategoryIcon.vue";
import PrintablePoolCard from "~/components/matchbox/PrintablePoolCard.vue";
import { makeCouponCode } from "~~/shared/matchbox/pools";
import { POOL_CATEGORY_LABELS, type MatchPool, type PoolOffer } from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

const props = defineProps<{
  pool: MatchPool;
  liveVisitors: number;
  isQrExpanded: boolean;
}>();

const emit = defineEmits<{
  toggleQr: [];
  openRadar: [];
  toggleActive: [];
  updateOffer: [offer: PoolOffer | undefined];
  delete: [];
}>();

const isEditingOffer = ref(false);
const editOfferDraft = ref<PoolOffer>({
  title: "",
  discountLabel: "",
  code: "",
  terms: "",
  active: true,
  redemptions: 0,
});

const editOfferCode = computed({
  get: () => editOfferDraft.value.code,
  set: (v: string) => {
    editOfferDraft.value.code = v.toUpperCase();
  },
});

function openOfferEditor() {
  if (isEditingOffer.value) {
    isEditingOffer.value = false;
    return;
  }
  isEditingOffer.value = true;
  editOfferDraft.value = props.pool.offer
    ? { ...props.pool.offer }
    : {
        title: `2-for-1 Special at ${props.pool.name}`,
        discountLabel: "20% OFF",
        code: makeCouponCode(props.pool.name),
        terms: `Order together at ${props.pool.name} and show your active match thread.`,
        active: true,
        redemptions: 0,
      };
}

function saveOfferEdit() {
  if (!editOfferDraft.value.title.trim() || !editOfferDraft.value.discountLabel.trim()) {
    toast.error("Enter a discount badge and offer headline");
    return;
  }
  emit("updateOffer", {
    ...editOfferDraft.value,
    title: editOfferDraft.value.title.trim(),
    discountLabel: editOfferDraft.value.discountLabel.trim(),
    code: (editOfferDraft.value.code.trim() || makeCouponCode(props.pool.name)).toUpperCase(),
    terms: editOfferDraft.value.terms.trim() || "Order together and show your mutual match.",
  });
  isEditingOffer.value = false;
  toast.success(`Saved perk for ${props.pool.name}`);
}

function toggleOfferActive() {
  if (!props.pool.offer) return;
  emit("updateOffer", {
    ...props.pool.offer,
    active: !props.pool.offer.active,
  });
}

function removeOffer() {
  emit("updateOffer", undefined);
  isEditingOffer.value = false;
  toast("Coupon removed");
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
          <p class="mt-0.5 text-xs text-muted-foreground">
            {{ pool.category ? `${POOL_CATEGORY_LABELS[pool.category]} · ` : "" }}
            <code class="font-mono">{{ pool.id }}</code>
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

    <div class="rounded-xl border border-border bg-secondary/35 p-3 print:hidden">
      <div v-if="pool.offer" class="flex flex-wrap items-center justify-between gap-2">
        <div class="min-w-0 flex-1 space-y-0.5">
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-flex items-center gap-1 text-xs font-bold text-primary">
              <TicketPercent class="size-3.5" aria-hidden="true" />
              <span>{{ pool.offer.discountLabel }}</span>
            </span>
            <span class="truncate text-xs font-semibold text-foreground">
              {{ pool.offer.title }}
            </span>
            <span
              :class="
                cn(
                  'text-[10px] font-semibold uppercase tracking-wide',
                  pool.offer.active
                    ? 'text-emerald-500 dark:text-emerald-400'
                    : 'text-muted-foreground',
                )
              "
            >
              {{ pool.offer.active ? "Active" : "Off" }}
            </span>
          </div>
          <p class="text-[11px] text-muted-foreground tabular-nums">
            Code <code class="font-mono font-bold text-foreground">{{ pool.offer.code }}</code>
            · {{ pool.offer.redemptions }} matched
            {{ pool.offer.redemptions === 1 ? "order" : "orders" }} redeemed
          </p>
        </div>

        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="min-h-8 rounded-lg border border-border bg-background px-2.5 text-[11px] font-medium hover:bg-secondary"
            @click="toggleOfferActive"
          >
            {{ pool.offer.active ? "Disable Perk" : "Enable Perk" }}
          </button>
          <button
            type="button"
            :aria-label="`Edit coupon for ${pool.name}`"
            class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-medium hover:bg-secondary"
            @click="openOfferEditor"
          >
            <Pencil class="size-3" aria-hidden="true" />
            <span>Edit</span>
          </button>
        </div>
      </div>

      <div v-else class="flex items-center justify-between gap-2">
        <p class="text-xs text-muted-foreground">No matched-pair discount attached yet.</p>
        <button
          type="button"
          class="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-primary hover:bg-secondary"
          @click="openOfferEditor"
        >
          <TicketPercent class="size-3.5" aria-hidden="true" />
          <span>Add Pair Coupon</span>
        </button>
      </div>

      <form
        v-if="isEditingOffer"
        class="mt-3 grid gap-2.5 border-t border-border pt-3 sm:grid-cols-2"
        @submit.prevent="saveOfferEdit"
      >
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
          placeholder="Order-together terms"
          class="min-h-9 rounded-lg border border-border bg-background px-2.5 text-xs outline-none focus-visible:border-ring sm:col-span-2"
        />
        <div class="flex flex-wrap gap-2 sm:col-span-2">
          <button
            type="submit"
            class="min-h-9 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground"
          >
            Save Coupon
          </button>
          <button
            v-if="pool.offer"
            type="button"
            class="min-h-9 rounded-lg border border-border px-3 text-xs text-destructive hover:bg-destructive/10"
            @click="removeOffer"
          >
            Remove Coupon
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

    <PrintablePoolCard v-if="isQrExpanded" :pool="pool" />
  </section>
</template>
