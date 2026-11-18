import { Check, Copy, TicketPercent } from "lucide-react";
import { toast } from "sonner";
import { useCopyFeedback } from "@/hooks/useCopyFeedback";
import { useMatchbox } from "@/lib/matchbox/store";
import type { MatchPool } from "@/lib/matchbox/types";
import { cn } from "@/lib/utils";

/**
 * Shared Matched-User Coupon Pass shown inside mutual DM threads (and celebration/preview)
 * so two matched visitors can order together at a café counter, festival stand, or party bar.
 */
export function MatchOfferBanner({
  pool,
  contextId,
  compact = false,
}: {
  pool: MatchPool;
  contextId: string;
  compact?: boolean;
}) {
  const { state, redeemMatchOffer } = useMatchbox();
  const { copied, copyText } = useCopyFeedback();

  const offer = pool.offer;
  if (!offer || !offer.active) return null;

  const redeemKey = `${pool.id}:${contextId}`;
  const isRedeemed = (state.redeemedOfferKeys ?? []).includes(redeemKey);

  const handleCopy = () => {
    void copyText(offer.code, `Copied ${offer.code}`);
  };

  const handleRedeem = () => {
    if (isRedeemed) return;
    const ok = redeemMatchOffer(pool.id, contextId);
    if (ok) {
      toast.success("Matched perk activated", {
        description: `Show code ${offer.code} at ${pool.name} when ordering together.`,
      });
    }
  };

  if (compact) {
    return (
      <div className="rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-left">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary">
            <TicketPercent className="size-4 shrink-0" aria-hidden />
            <span>{offer.discountLabel}</span>
          </span>
          <span className="font-mono text-[11px] font-bold text-foreground">{offer.code}</span>
        </div>
        <p className="mt-1 text-xs font-medium text-foreground">{offer.title}</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">{offer.terms}</p>
      </div>
    );
  }

  return (
    <section
      aria-label="Matched order perk"
      className={cn(
        "surface-card mb-4 overflow-hidden border",
        isRedeemed ? "border-emerald-500/40" : "border-primary/35",
      )}
    >
      <div className="flex items-start justify-between gap-3 border-b border-border bg-secondary/40 px-4 py-3">
        <div className="min-w-0 space-y-0.5">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary">
            <TicketPercent className="size-3.5 shrink-0" aria-hidden />
            <span>Order-Together Perk · {pool.name}</span>
          </p>
          <h3 className="font-display text-base font-bold leading-snug text-foreground">
            {offer.discountLabel} — {offer.title}
          </h3>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums",
            isRedeemed
              ? "bg-emerald-500/15 text-emerald-500 dark:text-emerald-400"
              : "bg-primary text-primary-foreground",
          )}
        >
          {isRedeemed ? "Redeemed" : offer.discountLabel}
        </span>
      </div>

      <div className="space-y-3 p-4">
        <p className="text-xs leading-relaxed text-muted-foreground">{offer.terms}</p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="theme-motion inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground hover:bg-secondary"
          >
            <span className="text-muted-foreground">Code:</span>
            <code className="font-mono font-bold text-primary">{offer.code}</code>
            {copied ? (
              <Check className="size-3.5 text-emerald-500" aria-hidden />
            ) : (
              <Copy className="size-3.5 text-muted-foreground" aria-hidden />
            )}
          </button>

          <button
            type="button"
            onClick={handleRedeem}
            disabled={isRedeemed}
            className={cn(
              "theme-motion inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold",
              isRedeemed
                ? "border border-emerald-500/40 bg-emerald-500/10 text-emerald-500 dark:text-emerald-400"
                : "bg-primary text-primary-foreground shadow-soft hover:opacity-95",
            )}
          >
            <Check className="size-3.5" aria-hidden />
            <span>{isRedeemed ? "Redeemed Together · Show Staff" : "Redeem Together at Counter"}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
