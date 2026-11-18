import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Check, ShieldCheck, TicketPercent, Users } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/matchbox/AppShell";
import { PoolCategoryIcon } from "@/components/matchbox/PoolCategoryIcon";
import { formatPoolFallbackName, isValidPoolCategory } from "@/lib/matchbox/pools";
import { useMatchbox } from "@/lib/matchbox/store";
import { POOL_CATEGORY_LABELS, type PoolCategory, type PoolOffer } from "@/lib/matchbox/types";

interface JoinSearch {
  name?: string;
  cat?: PoolCategory;
  offer?: string;
  disc?: string;
  code?: string;
}

export const Route = createFileRoute("/join/$poolId")({
  validateSearch: (search: Record<string, unknown>): JoinSearch => {
    const rawName = typeof search.name === "string" ? search.name : undefined;
    const rawCat = isValidPoolCategory(search.cat) ? search.cat : undefined;
    const rawOffer = typeof search.offer === "string" ? search.offer : undefined;
    const rawDisc = typeof search.disc === "string" ? search.disc : undefined;
    const rawCode = typeof search.code === "string" ? search.code : undefined;
    return { name: rawName, cat: rawCat, offer: rawOffer, disc: rawDisc, code: rawCode };
  },
  head: () => ({
    meta: [
      { title: "Join Match Pool — Matchbox" },
      {
        name: "description",
        content:
          "Check in to a local Matchbox venue, festival, party, or campus pool using your anonymous device identity.",
      },
    ],
  }),
  component: JoinPoolPage,
});

function JoinPoolPage() {
  const { poolId } = Route.useParams();
  const { name, cat, offer, disc, code } = Route.useSearch();
  const navigate = useNavigate();
  const { state, poolLiveCount, joinSpacePool } = useMatchbox();

  const existingPool = state.pools.find((p) => p.id === poolId);
  const displayName = existingPool?.name ?? formatPoolFallbackName(poolId, name);
  const displayCategory = existingPool?.category ?? cat ?? "other";
  const categoryLabel = POOL_CATEGORY_LABELS[displayCategory];

  const previewOffer: Omit<PoolOffer, "redemptions"> | undefined = existingPool?.offer?.active
    ? existingPool.offer
    : offer && disc && code
      ? {
          title: offer,
          discountLabel: disc,
          code,
          terms: `Order together at ${displayName} and show your mutual match thread.`,
          active: true,
        }
      : undefined;

  const presentCount = poolLiveCount(poolId);
  const alreadyJoined = state.presence.pool === poolId;

  const handleJoin = () => {
    const pool = joinSpacePool(poolId, {
      name: displayName,
      category: displayCategory,
      offer: previewOffer,
    });
    toast.success(`Checked into ${pool.name}`, {
      description: previewOffer
        ? `Match here to unlock ${previewOffer.discountLabel}: ${previewOffer.title}.`
        : "Your fuzzy presence is live here until you switch or leave.",
    });
    navigate({ to: "/radar" });
  };

  return (
    <AppShell
      title="Join Space"
      subtitle="QR / code check-in"
      back={{ to: "/spaces" }}
    >
      <div className="space-y-4">
        <section className="surface-card space-y-5 p-6 text-center">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/15 text-primary">
            <PoolCategoryIcon category={displayCategory} className="size-6" />
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
              {categoryLabel}
            </p>
            <h2 className="font-display text-2xl font-bold">{displayName}</h2>
            <p className="mx-auto max-w-xs text-sm text-muted-foreground">
              {existingPool?.blurb ??
                "You scanned a table, tent, or event poster. Check in to see who else is here right now."}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-secondary px-3 py-1 font-medium text-secondary-foreground tabular-nums">
              <Users className="size-3.5 text-primary" aria-hidden />
              {presentCount === 0
                ? "Be first to check in"
                : `${presentCount} ${presentCount === 1 ? "visitor" : "visitors"} live`}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-secondary px-3 py-1 font-mono text-muted-foreground">
              {poolId}
            </span>
          </div>

          {previewOffer && (
            <div className="rounded-xl border border-primary/35 bg-primary/10 p-3.5 text-left">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary">
                <TicketPercent className="size-4 shrink-0" aria-hidden />
                <span>Matched-Pair Discount · {previewOffer.discountLabel}</span>
              </p>
              <p className="mt-1 text-sm font-semibold text-foreground">{previewOffer.title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{previewOffer.terms}</p>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                Counter code:{" "}
                <code className="font-mono font-bold text-foreground">{previewOffer.code}</code>
              </p>
            </div>
          )}

          <div className="space-y-1 rounded-xl bg-secondary/70 p-3.5 text-left text-xs text-muted-foreground">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <ShieldCheck className="size-4 text-emerald-400" aria-hidden />
              Zero account · Ephemeral presence
            </p>
            <p>
              Only your current pool sees your blurred avatar &amp; short caption. Leave the pool
              any time from Radar.
            </p>
          </div>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={handleJoin}
              className="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft"
            >
              <Check className="size-4" aria-hidden />
              <span>{alreadyJoined ? "Return to Radar" : `Join ${displayName}`}</span>
            </button>

            <Link
              to="/spaces"
              className="theme-motion flex min-h-11 w-full items-center justify-center rounded-xl border border-border bg-secondary text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
            >
              Browse all spaces
            </Link>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
