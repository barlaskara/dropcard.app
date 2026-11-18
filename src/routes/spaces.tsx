import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { ScanLine, Store, TicketPercent, Users } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/matchbox/AppShell";
import { HostModeDashboard } from "@/components/matchbox/HostModeDashboard";
import { PoolCategoryIcon } from "@/components/matchbox/PoolCategoryIcon";
import { parsePoolJoinInput } from "@/lib/matchbox/pools";
import { useMatchbox } from "@/lib/matchbox/store";
import { POOL_CATEGORY_LABELS, type MatchPool } from "@/lib/matchbox/types";
import { cn } from "@/lib/utils";

interface SpacesSearch {
  mode?: "join" | "host";
}

export const Route = createFileRoute("/spaces")({
  validateSearch: (search: Record<string, unknown>): SpacesSearch => ({
    mode: search.mode === "host" ? "host" : search.mode === "join" ? "join" : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Spaces & Host Mode — Matchbox" },
      {
        name: "description",
        content:
          "Join an open nearby or venue pool, or switch to Host Mode to create printable QR pools and matched-pair discounts for cafés, festivals, and parties.",
      },
      { property: "og:title", content: "Spaces & Host Mode — Matchbox" },
      {
        property: "og:description",
        content: "Join local spaces or host printable QR match pools with paired order discounts.",
      },
    ],
  }),
  component: SpacesPage,
});

function SpacesPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const { state, setPresence, poolLiveCount, joinSpacePool } = useMatchbox();

  const [tab, setTab] = useState<"join" | "host">(search.mode ?? "join");
  const [scanning, setScanning] = useState<string | null>(null);
  const [joinInput, setJoinInput] = useState("");

  const activePools = state.pools.filter((p) => p.active || state.presence.pool === p.id);

  const choose = (pool: MatchPool) => {
    if (pool.kind === "space") {
      setScanning(pool.name);
      setTimeout(() => {
        setScanning(null);
        setPresence({ pool: pool.id, checkedInAt: Date.now() });
        toast.success(`Presence live in ${pool.name}`, {
          description: pool.offer?.active
            ? `Match here to unlock ${pool.offer.discountLabel} (${pool.offer.title}).`
            : "You'll drop out of this pool when you leave the space.",
        });
        navigate({ to: "/radar" });
      }, 750);
      return;
    }
    setPresence({ pool: pool.id, checkedInAt: Date.now() });
    navigate({ to: "/radar" });
  };

  const handleJoinByCode = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parsePoolJoinInput(joinInput);
    if (!parsed) {
      toast.error("Enter a space join code or link");
      return;
    }

    const existing = state.pools.find(
      (p) =>
        p.id.toLowerCase() === parsed.poolId.toLowerCase() ||
        p.name.toLowerCase() === joinInput.trim().toLowerCase(),
    );

    if (existing && !existing.active) {
      toast.error(`${existing.name} is currently paused by the host.`);
      return;
    }

    const joined = joinSpacePool(existing?.id ?? parsed.poolId, {
      name: existing?.name ?? parsed.name,
      category: existing?.category ?? parsed.cat,
      offer: parsed.offer,
    });
    setJoinInput("");
    toast.success(`Joined ${joined.name}`);
    navigate({ to: "/radar" });
  };

  return (
    <AppShell
      title="Spaces"
      subtitle="Join a local pool or host one"
      back={{ to: "/radar" }}
    >
      <div className="space-y-4">
        {/* Top Mode Switcher */}
        <div
          role="tablist"
          aria-label="Spaces mode"
          className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-secondary p-1 print:hidden"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "join"}
            onClick={() => setTab("join")}
            className={cn(
              "theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-semibold",
              tab === "join"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-foreground/80 hover:text-foreground",
            )}
          >
            <Users className="size-4" aria-hidden />
            <span>Join Pool</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "host"}
            onClick={() => setTab("host")}
            className={cn(
              "theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-semibold",
              tab === "host"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-foreground/80 hover:text-foreground",
            )}
          >
            <Store className="size-4" aria-hidden />
            <span>Host Mode</span>
          </button>
        </div>

        {tab === "join" ? (
          <div className="space-y-4">
            {/* Quick Code / Link Entry */}
            <form onSubmit={handleJoinByCode} className="surface-card space-y-2.5 p-4">
              <label
                htmlFor="space-code"
                className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
              >
                Join by code or link
              </label>
              <div className="flex gap-2">
                <input
                  id="space-code"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  placeholder="Enter pool code or /join/ link"
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring"
                />
                <button
                  type="submit"
                  className="theme-motion min-h-11 shrink-0 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
                >
                  Join
                </button>
              </div>
            </form>

            {/* Pools List */}
            <div className="space-y-3">
              {activePools.map((pool) => {
                const active = state.presence.pool === pool.id;
                const count = poolLiveCount(pool.id);
                const activeOffer = pool.offer?.active ? pool.offer : undefined;
                return (
                  <button
                    key={pool.id}
                    type="button"
                    onClick={() => choose(pool)}
                    className={cn(
                      "surface-card theme-motion flex w-full items-start gap-4 p-4 text-left hover:shadow-lift",
                      active && "ring-2 ring-ring",
                    )}
                  >
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
                      <PoolCategoryIcon kind={pool.kind} category={pool.category} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-display text-base font-semibold text-foreground">
                          {pool.name}
                        </span>
                        {active && (
                          <span className="shrink-0 text-xs font-semibold text-primary">
                            Active
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block text-[11px] font-medium text-muted-foreground">
                        {pool.category ? POOL_CATEGORY_LABELS[pool.category] : "Nearby Radius"}
                        {pool.hostedByMe ? " · Hosted" : ""}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">{pool.blurb}</span>

                      {activeOffer && (
                        <span className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
                          <TicketPercent className="size-3.5 shrink-0" aria-hidden />
                          <span>
                            {activeOffer.discountLabel} · {activeOffer.title}
                          </span>
                        </span>
                      )}

                      <span className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
                        <span>{count} live now</span>
                        <span aria-hidden>·</span>
                        <span className="font-mono opacity-80">{pool.id}</span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {scanning && (
              <div className="surface-card animate-pop flex items-center gap-3 p-4">
                <ScanLine className="size-5 animate-pulse text-primary" aria-hidden />
                <div>
                  <p className="text-sm font-medium">Checking into {scanning}…</p>
                  <p className="text-xs text-muted-foreground">
                    Switching your presence to this bounded space.
                  </p>
                </div>
              </div>
            )}

            <div className="surface-card space-y-1.5 p-4 text-xs text-muted-foreground">
              <p className="font-semibold text-foreground">Presence has no timer</p>
              <p>
                You stay visible while checked into a café, folk festival tent, party, or nearby
                radius. Switch back to Open or leave any time.
              </p>
            </div>
          </div>
        ) : (
          <HostModeDashboard onOpenRadar={choose} />
        )}
      </div>
    </AppShell>
  );
}
