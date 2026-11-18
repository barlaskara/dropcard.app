import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { HostCreatePoolForm } from "./HostCreatePoolForm";
import { HostMetricsStrip } from "./HostMetricsStrip";
import { HostPoolCard } from "./HostPoolCard";
import { useMatchbox } from "@/lib/matchbox/store";
import type { MatchPool } from "@/lib/matchbox/types";
import { cn } from "@/lib/utils";

export function HostModeDashboard({ onOpenRadar }: { onOpenRadar: (pool: MatchPool) => void }) {
  const {
    state,
    poolLiveCount,
    createPool,
    updatePoolOffer,
    togglePoolActive,
    deletePool,
  } = useMatchbox();

  const [filterStatus, setFilterStatus] = useState<"all" | "live" | "paused">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedQrPoolId, setExpandedQrPoolId] = useState<string | null>(null);

  const hostedPools = useMemo(() => state.pools.filter((p) => p.hostedByMe), [state.pools]);

  const metrics = useMemo(() => {
    const livePools = hostedPools.filter((p) => p.active);
    const liveVisitors = livePools.reduce((sum, p) => sum + poolLiveCount(p.id), 0);
    const activeOffers = hostedPools.filter((p) => p.active && p.offer?.active).length;
    const totalRedemptions = hostedPools.reduce(
      (sum, p) => sum + (p.offer?.redemptions ?? 0),
      0,
    );
    return {
      totalPools: hostedPools.length,
      livePools: livePools.length,
      liveVisitors,
      activeOffers,
      totalRedemptions,
    };
  }, [hostedPools, poolLiveCount]);

  const filteredPools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return hostedPools.filter((p) => {
      if (filterStatus === "live" && !p.active) return false;
      if (filterStatus === "paused" && p.active) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (p.offer?.code.toLowerCase().includes(q) ?? false) ||
        (p.offer?.title.toLowerCase().includes(q) ?? false)
      );
    });
  }, [hostedPools, filterStatus, searchQuery]);

  return (
    <div className="space-y-5">
      <HostMetricsStrip metrics={metrics} />

      <HostCreatePoolForm
        onCreatePool={(input) => {
          const created = createPool(input);
          setExpandedQrPoolId(created.id);
          return created;
        }}
      />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 print:hidden">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Your Hosted Pools ({hostedPools.length})
          </h2>

          {hostedPools.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-border bg-secondary p-0.5 text-[11px]">
                {(["all", "live", "paused"] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setFilterStatus(status)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 font-semibold capitalize transition-colors",
                      filterStatus === status
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {status}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter pools…"
                  aria-label="Filter hosted pools"
                  className="h-8 w-36 rounded-xl border border-border bg-background pl-7 pr-2.5 text-xs outline-none focus-visible:border-ring"
                />
              </div>
            </div>
          )}
        </div>

        {hostedPools.length === 0 ? (
          <div className="surface-card p-6 text-center text-sm text-muted-foreground">
            No hosted pools yet. Create one above for your café, festival, party, or public event.
          </div>
        ) : filteredPools.length === 0 ? (
          <div className="surface-card p-6 text-center text-sm text-muted-foreground">
            No pools match this filter.{" "}
            <button
              type="button"
              onClick={() => {
                setFilterStatus("all");
                setSearchQuery("");
              }}
              className="font-semibold text-primary hover:underline"
            >
              Reset filters
            </button>
          </div>
        ) : (
          filteredPools.map((pool) => (
            <HostPoolCard
              key={pool.id}
              pool={pool}
              liveVisitors={poolLiveCount(pool.id)}
              isQrExpanded={expandedQrPoolId === pool.id}
              onToggleQr={() =>
                setExpandedQrPoolId((cur) => (cur === pool.id ? null : pool.id))
              }
              onOpenRadar={() => onOpenRadar(pool)}
              onToggleActive={() => togglePoolActive(pool.id)}
              onUpdateOffer={(offer) => updatePoolOffer(pool.id, offer)}
              onDelete={() => {
                deletePool(pool.id);
                if (expandedQrPoolId === pool.id) setExpandedQrPoolId(null);
                toast("Pool removed");
              }}
            />
          ))
        )}
      </div>
    </div>
  );
}
