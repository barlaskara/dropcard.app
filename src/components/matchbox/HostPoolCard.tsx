import { useState, type FormEvent } from "react";
import { Pause, Pencil, Play, Printer, TicketPercent, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { PoolCategoryIcon } from "./PoolCategoryIcon";
import { PrintablePoolCard } from "./PrintablePoolCard";
import { makeCouponCode } from "@/lib/matchbox/pools";
import { POOL_CATEGORY_LABELS, type MatchPool, type PoolOffer } from "@/lib/matchbox/types";
import { cn } from "@/lib/utils";

export function HostPoolCard({
  pool,
  liveVisitors,
  isQrExpanded,
  onToggleQr,
  onOpenRadar,
  onToggleActive,
  onUpdateOffer,
  onDelete,
}: {
  pool: MatchPool;
  liveVisitors: number;
  isQrExpanded: boolean;
  onToggleQr: () => void;
  onOpenRadar: () => void;
  onToggleActive: () => void;
  onUpdateOffer: (offer: PoolOffer | undefined) => void;
  onDelete: () => void;
}) {
  const [isEditingOffer, setIsEditingOffer] = useState(false);
  const [editOfferDraft, setEditOfferDraft] = useState<PoolOffer>({
    title: "",
    discountLabel: "",
    code: "",
    terms: "",
    active: true,
    redemptions: 0,
  });

  const openOfferEditor = () => {
    if (isEditingOffer) {
      setIsEditingOffer(false);
      return;
    }
    setIsEditingOffer(true);
    setEditOfferDraft(
      pool.offer
        ? { ...pool.offer }
        : {
            title: `2-for-1 Special at ${pool.name}`,
            discountLabel: "20% OFF",
            code: makeCouponCode(pool.name),
            terms: `Order together at ${pool.name} and show your active match thread.`,
            active: true,
            redemptions: 0,
          },
    );
  };

  const saveOfferEdit = (e: FormEvent) => {
    e.preventDefault();
    if (!editOfferDraft.title.trim() || !editOfferDraft.discountLabel.trim()) {
      toast.error("Enter a discount badge and offer headline");
      return;
    }
    onUpdateOffer({
      ...editOfferDraft,
      title: editOfferDraft.title.trim(),
      discountLabel: editOfferDraft.discountLabel.trim(),
      code: (editOfferDraft.code.trim() || makeCouponCode(pool.name)).toUpperCase(),
      terms: editOfferDraft.terms.trim() || "Order together and show your mutual match.",
    });
    setIsEditingOffer(false);
    toast.success(`Saved perk for ${pool.name}`);
  };

  return (
    <section className="surface-card space-y-4 p-4">
      {/* Pool Header & Live Visitor Count */}
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
            <PoolCategoryIcon kind={pool.kind} category={pool.category} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-2">
              <h3 className="font-display text-base font-bold">{pool.name}</h3>
              <span
                className={cn(
                  "text-[11px] font-semibold uppercase tracking-wide",
                  pool.active
                    ? "text-emerald-500 dark:text-emerald-400"
                    : "text-amber-500 dark:text-amber-400",
                )}
              >
                {pool.active ? "Live" : "Paused"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {pool.category ? `${POOL_CATEGORY_LABELS[pool.category]} · ` : ""}
              <code className="font-mono">{pool.id}</code>
            </p>
          </div>
        </div>

        {/* Active Live Visitor Badge */}
        <div className="flex items-center gap-2 rounded-xl border border-border bg-secondary/60 px-3 py-2 text-right">
          <span
            className={cn(
              "size-2 shrink-0 rounded-full",
              pool.active && liveVisitors > 0
                ? "animate-pulse bg-emerald-500"
                : "bg-muted-foreground/40",
            )}
            aria-hidden
          />
          <div>
            <p className="font-display text-sm font-bold leading-none tabular-nums">
              {liveVisitors} {liveVisitors === 1 ? "visitor" : "visitors"}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">Active in pool</p>
          </div>
        </div>
      </div>

      {/* Matched-Pair Discount / Coupon Summary Row */}
      <div className="rounded-xl border border-border bg-secondary/35 p-3 print:hidden">
        {pool.offer ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-primary">
                  <TicketPercent className="size-3.5" aria-hidden />
                  <span>{pool.offer.discountLabel}</span>
                </span>
                <span className="truncate text-xs font-semibold text-foreground">
                  {pool.offer.title}
                </span>
                <span
                  className={cn(
                    "text-[10px] font-semibold uppercase tracking-wide",
                    pool.offer.active
                      ? "text-emerald-500 dark:text-emerald-400"
                      : "text-muted-foreground",
                  )}
                >
                  {pool.offer.active ? "Active" : "Off"}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                Code <code className="font-mono font-bold text-foreground">{pool.offer.code}</code>{" "}
                · {pool.offer.redemptions} matched{" "}
                {pool.offer.redemptions === 1 ? "order" : "orders"} redeemed
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateOffer({
                    ...pool.offer!,
                    active: !pool.offer!.active,
                  })
                }
                className="min-h-8 rounded-lg border border-border bg-background px-2.5 text-[11px] font-medium hover:bg-secondary"
              >
                {pool.offer.active ? "Disable Perk" : "Enable Perk"}
              </button>
              <button
                type="button"
                onClick={openOfferEditor}
                aria-label={`Edit coupon for ${pool.name}`}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-medium hover:bg-secondary"
              >
                <Pencil className="size-3" aria-hidden />
                <span>Edit</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">No matched-pair discount attached yet.</p>
            <button
              type="button"
              onClick={openOfferEditor}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-primary hover:bg-secondary"
            >
              <TicketPercent className="size-3.5" aria-hidden />
              <span>Add Pair Coupon</span>
            </button>
          </div>
        )}

        {isEditingOffer && (
          <form
            onSubmit={saveOfferEdit}
            className="mt-3 grid gap-2.5 border-t border-border pt-3 sm:grid-cols-2"
          >
            <input
              value={editOfferDraft.discountLabel}
              onChange={(e) =>
                setEditOfferDraft((d) => ({ ...d, discountLabel: e.target.value }))
              }
              placeholder="Discount (e.g. 20% OFF)"
              className="min-h-9 rounded-lg border border-border bg-background px-2.5 text-xs outline-none focus-visible:border-ring"
            />
            <input
              value={editOfferDraft.code}
              onChange={(e) =>
                setEditOfferDraft((d) => ({
                  ...d,
                  code: e.target.value.toUpperCase(),
                }))
              }
              placeholder="Coupon code"
              className="min-h-9 rounded-lg border border-border bg-background px-2.5 font-mono text-xs uppercase outline-none focus-visible:border-ring"
            />
            <input
              value={editOfferDraft.title}
              onChange={(e) => setEditOfferDraft((d) => ({ ...d, title: e.target.value }))}
              placeholder="Perk headline"
              className="min-h-9 rounded-lg border border-border bg-background px-2.5 text-xs outline-none focus-visible:border-ring sm:col-span-2"
            />
            <input
              value={editOfferDraft.terms}
              onChange={(e) => setEditOfferDraft((d) => ({ ...d, terms: e.target.value }))}
              placeholder="Order-together terms"
              className="min-h-9 rounded-lg border border-border bg-background px-2.5 text-xs outline-none focus-visible:border-ring sm:col-span-2"
            />
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <button
                type="submit"
                className="min-h-9 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground"
              >
                Save Coupon
              </button>
              {pool.offer && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateOffer(undefined);
                    setIsEditingOffer(false);
                    toast("Coupon removed");
                  }}
                  className="min-h-9 rounded-lg border border-border px-3 text-xs text-destructive hover:bg-destructive/10"
                >
                  Remove Coupon
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsEditingOffer(false)}
                className="min-h-9 rounded-lg border border-border px-3 text-xs text-muted-foreground hover:bg-secondary"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Action Controls */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap print:hidden">
        <button
          type="button"
          onClick={onToggleQr}
          className={cn(
            "theme-motion inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold sm:flex-1",
            isQrExpanded
              ? "bg-primary text-primary-foreground"
              : "border border-border bg-secondary text-secondary-foreground hover:bg-secondary/80",
          )}
        >
          <Printer className="size-3.5" aria-hidden />
          <span>{isQrExpanded ? "Hide Pool QR" : "Pool QR & Print"}</span>
        </button>

        <button
          type="button"
          onClick={onOpenRadar}
          className="theme-motion inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          <Users className="size-3.5" aria-hidden />
          <span>Open Radar</span>
        </button>

        <button
          type="button"
          onClick={onToggleActive}
          className="theme-motion inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-secondary"
        >
          {pool.active ? (
            <>
              <Pause className="size-3.5" aria-hidden />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="size-3.5" aria-hidden />
              <span>Reopen</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${pool.name}`}
          className="theme-motion inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-medium text-destructive hover:bg-destructive/10"
        >
          <Trash2 className="size-3.5" aria-hidden />
          <span>Delete</span>
        </button>
      </div>

      {isQrExpanded && <PrintablePoolCard pool={pool} />}
    </section>
  );
}
