<script setup lang="ts">
import { QrCode, Tag, TicketPercent, Users } from "lucide-vue-next";

export interface HostMetrics {
  totalPools: number;
  livePools: number;
  liveVisitors: number;
  activeOffers: number;
  totalRedemptions: number;
}

defineProps<{
  metrics: HostMetrics;
}>();
</script>

<template>
  <section
    aria-label="Host live overview"
    class="grid grid-cols-2 gap-2.5 sm:grid-cols-4 print:hidden"
  >
    <div class="surface-card p-3.5">
      <div class="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
        <span>Live visitors</span>
        <Users class="size-3.5 text-emerald-500" aria-hidden="true" />
      </div>
      <p class="mt-1 font-display text-2xl font-bold tabular-nums text-foreground">
        {{ metrics.liveVisitors }}
      </p>
      <p class="text-[11px] text-muted-foreground">Across live Spaces</p>
    </div>

    <div class="surface-card p-3.5">
      <div class="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
        <span>Hosted Spaces</span>
        <QrCode class="size-3.5 text-primary" aria-hidden="true" />
      </div>
      <p class="mt-1 font-display text-2xl font-bold tabular-nums text-foreground">
        {{ metrics.livePools
        }}<span class="text-sm font-normal text-muted-foreground">/{{ metrics.totalPools }}</span>
      </p>
      <p class="text-[11px] text-muted-foreground">Live right now</p>
    </div>

    <div class="surface-card p-3.5">
      <div class="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
        <span>Pair perks</span>
        <TicketPercent class="size-3.5 text-primary" aria-hidden="true" />
      </div>
      <p class="mt-1 font-display text-2xl font-bold tabular-nums text-foreground">
        {{ metrics.activeOffers }}
      </p>
      <p class="text-[11px] text-muted-foreground">Active coupons</p>
    </div>

    <div class="surface-card p-3.5">
      <div class="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
        <span>Redeemed</span>
        <Tag class="size-3.5 text-emerald-500" aria-hidden="true" />
      </div>
      <p class="mt-1 font-display text-2xl font-bold tabular-nums text-foreground">
        {{ metrics.totalRedemptions }}
      </p>
      <p class="text-[11px] text-muted-foreground">Matched orders</p>
    </div>
  </section>
</template>
