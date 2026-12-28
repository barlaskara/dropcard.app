<script setup lang="ts">
import { computed, ref } from "vue";
import { Check, Copy, TicketPercent } from "lucide-vue-next";
import { toast } from "vue-sonner";
import { useCopyFeedback } from "~/composables/useCopyFeedback";
import { useMatchbox } from "~/composables/useMatchbox";
import type { MatchPool } from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

const props = withDefaults(
  defineProps<{
    pool: MatchPool;
    contextId: string;
    compact?: boolean;
  }>(),
  {
    compact: false,
  },
);

const { state, redeemMatchOffer } = useMatchbox();
const { copied, copyText } = useCopyFeedback();
const redeeming = ref(false);

const offer = computed(() => (props.pool.offer?.active ? props.pool.offer : null));
const redeemKey = computed(() => `${props.pool.id}:${props.contextId}`);
const isRedeemed = computed(() => (state.value.redeemedOfferKeys ?? []).includes(redeemKey.value));

function handleCopy() {
  if (!offer.value) return;
  void copyText(offer.value.code, `Copied ${offer.value.code}`);
}

async function handleRedeem() {
  if (!offer.value || isRedeemed.value || redeeming.value) return;
  redeeming.value = true;
  try {
    const ok = await redeemMatchOffer(props.pool.id, props.contextId);
    if (ok) {
      toast.success("Matched perk activated", {
        description: `Show code ${offer.value.code} at ${props.pool.name} when ordering together.`,
      });
    }
  } finally {
    redeeming.value = false;
  }
}
</script>

<template>
  <template v-if="offer">
    <div
      v-if="compact"
      class="rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-left"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="inline-flex items-center gap-1.5 text-xs font-bold text-primary">
          <TicketPercent class="size-4 shrink-0" aria-hidden="true" />
          <span>{{ offer.discountLabel }}</span>
        </span>
        <span class="font-mono text-[11px] font-bold text-foreground">{{ offer.code }}</span>
      </div>
      <p class="mt-1 text-xs font-medium text-foreground">{{ offer.title }}</p>
      <p class="mt-0.5 text-[11px] text-muted-foreground">{{ offer.terms }}</p>
    </div>

    <section
      v-else
      aria-label="Matched order perk"
      :class="
        cn(
          'surface-card mb-4 overflow-hidden border',
          isRedeemed ? 'border-emerald-500/40' : 'border-primary/35',
        )
      "
    >
      <div class="flex items-start justify-between gap-3 border-b border-border bg-secondary/40 px-4 py-3">
        <div class="min-w-0 space-y-0.5">
          <p class="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary">
            <TicketPercent class="size-3.5 shrink-0" aria-hidden="true" />
            <span>Order-Together Perk · {{ pool.name }}</span>
          </p>
          <h3 class="font-display text-base font-bold leading-snug text-foreground">
            {{ offer.discountLabel }} — {{ offer.title }}
          </h3>
        </div>
        <span
          :class="
            cn(
              'shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums',
              isRedeemed
                ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-400'
                : 'bg-primary text-primary-foreground',
            )
          "
        >
          {{ isRedeemed ? "Redeemed" : offer.discountLabel }}
        </span>
      </div>

      <div class="space-y-3 p-4">
        <p class="text-xs leading-relaxed text-muted-foreground">{{ offer.terms }}</p>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="theme-motion inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground hover:bg-secondary"
            @click="handleCopy"
          >
            <span class="text-muted-foreground">Code:</span>
            <code class="font-mono font-bold text-primary">{{ offer.code }}</code>
            <Check v-if="copied" class="size-3.5 text-emerald-500" aria-hidden="true" />
            <Copy v-else class="size-3.5 text-muted-foreground" aria-hidden="true" />
          </button>

          <button
            type="button"
            :disabled="isRedeemed || redeeming"
            :class="
              cn(
                'theme-motion inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold',
                isRedeemed
                  ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-500 dark:text-emerald-400'
                  : 'bg-primary text-primary-foreground shadow-soft hover:opacity-95',
              )
            "
            @click="handleRedeem"
          >
            <Check class="size-3.5" aria-hidden="true" />
            <span>{{ isRedeemed ? "Redeemed Together · Show Staff" : "Redeem Together at Counter" }}</span>
          </button>
        </div>
      </div>
    </section>
  </template>
</template>
