import { QrCode, Tag, TicketPercent } from "lucide-react";

export interface HostMetrics {
  totalPools: number;
  livePools: number;
  liveVisitors: number;
  activeOffers: number;
  totalRedemptions: number;
}

export function HostMetricsStrip({ metrics }: { metrics: HostMetrics }) {
  return (
    <section
      aria-label="Host live overview"
      className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 print:hidden"
    >
      <div className="surface-card p-3.5">
        <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
          <span>Live visitors</span>
          <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
        </div>
        <p className="mt-1 font-display text-2xl font-bold tabular-nums text-foreground">
          {metrics.liveVisitors}
        </p>
        <p className="text-[11px] text-muted-foreground">Across live pools</p>
      </div>

      <div className="surface-card p-3.5">
        <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
          <span>Hosted pools</span>
          <QrCode className="size-3.5 text-primary" aria-hidden />
        </div>
        <p className="mt-1 font-display text-2xl font-bold tabular-nums text-foreground">
          {metrics.livePools}
          <span className="text-sm font-normal text-muted-foreground">/{metrics.totalPools}</span>
        </p>
        <p className="text-[11px] text-muted-foreground">Live right now</p>
      </div>

      <div className="surface-card p-3.5">
        <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
          <span>Pair perks</span>
          <TicketPercent className="size-3.5 text-primary" aria-hidden />
        </div>
        <p className="mt-1 font-display text-2xl font-bold tabular-nums text-foreground">
          {metrics.activeOffers}
        </p>
        <p className="text-[11px] text-muted-foreground">Active coupons</p>
      </div>

      <div className="surface-card p-3.5">
        <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
          <span>Redeemed</span>
          <Tag className="size-3.5 text-emerald-500" aria-hidden />
        </div>
        <p className="mt-1 font-display text-2xl font-bold tabular-nums text-foreground">
          {metrics.totalRedemptions}
        </p>
        <p className="text-[11px] text-muted-foreground">Matched orders</p>
      </div>
    </section>
  );
}
