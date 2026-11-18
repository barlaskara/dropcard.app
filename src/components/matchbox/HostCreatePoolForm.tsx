import { useState, type FormEvent } from "react";
import { Plus, TicketPercent } from "lucide-react";
import { toast } from "sonner";
import { POOL_CATEGORY_OPTIONS, makeCouponCode } from "@/lib/matchbox/pools";
import type { MatchPool, PoolCategory, PoolOffer } from "@/lib/matchbox/types";
import { cn } from "@/lib/utils";

export function HostCreatePoolForm({
  onCreatePool,
}: {
  onCreatePool: (input: {
    name: string;
    category: PoolCategory;
    blurb: string;
    offer?: Omit<PoolOffer, "redemptions">;
  }) => MatchPool;
}) {
  const [hostName, setHostName] = useState("");
  const [hostCategory, setHostCategory] = useState<PoolCategory>("cafe");
  const [hostBlurb, setHostBlurb] = useState("");

  const [includeOffer, setIncludeOffer] = useState(false);
  const [discountLabel, setDiscountLabel] = useState("");
  const [offerTitle, setOfferTitle] = useState("");
  const [offerCode, setOfferCode] = useState("");
  const [offerTerms, setOfferTerms] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!hostName.trim()) {
      toast.error("Enter a café, festival, party, or event name");
      return;
    }

    const offerPayload: Omit<PoolOffer, "redemptions"> | undefined = includeOffer
      ? {
          title: offerTitle.trim() || "Order Together Discount",
          discountLabel: discountLabel.trim() || "15% OFF",
          code: (offerCode.trim() || makeCouponCode(hostName)).toUpperCase(),
          terms:
            offerTerms.trim() ||
            "Order together at the counter or stand & show your mutual match thread.",
          active: true,
        }
      : undefined;

    const created = onCreatePool({
      name: hostName,
      category: hostCategory,
      blurb: hostBlurb,
      offer: offerPayload,
    });

    setHostName("");
    setHostBlurb("");
    toast.success(`Created "${created.name}"`, {
      description: offerPayload
        ? `Unique Pool QR & coupon ${offerPayload.code} ready to print.`
        : "Unique Pool QR ready to print below.",
    });
  };

  return (
    <form onSubmit={handleSubmit} className="surface-card space-y-4 p-5 print:hidden">
      <div className="space-y-1">
        <h2 className="font-display text-lg font-bold">Create Host Pool &amp; Pair Discount</h2>
        <p className="text-xs text-muted-foreground">
          Built for local cafés, folk festivals, organized parties, and campus spaces. Print the
          unique QR so guests check in and unlock paired order perks.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="host-name" className="block text-xs font-semibold">
          Business, festival stage, or event name
        </label>
        <input
          id="host-name"
          value={hostName}
          maxLength={54}
          onChange={(e) => setHostName(e.target.value)}
          placeholder="Enter your venue, stage, or event name"
          className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring"
        />
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-semibold">Venue or event type</p>
        <div className="flex flex-wrap gap-1.5">
          {POOL_CATEGORY_OPTIONS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setHostCategory(c.id)}
              className={cn(
                "min-h-9 rounded-xl border px-3 text-xs font-medium",
                hostCategory === c.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-secondary text-secondary-foreground hover:bg-secondary/80",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="host-blurb" className="block text-xs font-semibold">
          Table tent / festival poster message{" "}
          <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <input
          id="host-blurb"
          value={hostBlurb}
          maxLength={110}
          onChange={(e) => setHostBlurb(e.target.value)}
          placeholder="Scan while you grab coffee or enjoy the band — meet someone here."
          className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring"
        />
      </div>

      {/* Matched-User Discount / Coupon Builder */}
      <div className="space-y-3 rounded-xl border border-border bg-secondary/40 p-3.5">
        <label className="flex cursor-pointer items-start justify-between gap-3">
          <div>
            <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
              <TicketPercent className="size-4 text-primary" aria-hidden />
              <span>Include Matched-Pair Discount / Coupon</span>
            </span>
            <span className="mt-0.5 block text-[11px] text-muted-foreground">
              Visitors who match in this pool unlock this coupon when ordering together.
            </span>
          </div>
          <input
            type="checkbox"
            checked={includeOffer}
            onChange={(e) => setIncludeOffer(e.target.checked)}
            className="mt-0.5 size-4 accent-primary"
          />
        </label>

        {includeOffer && (
          <div className="grid gap-3 pt-1 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="offer-discount" className="block text-[11px] font-semibold">
                Discount badge
              </label>
              <input
                id="offer-discount"
                value={discountLabel}
                maxLength={20}
                onChange={(e) => setDiscountLabel(e.target.value)}
                placeholder="20% OFF, 2-for-1, €2 OFF"
                className="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs outline-none focus-visible:border-ring"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="offer-code" className="block text-[11px] font-semibold">
                Coupon code
              </label>
              <div className="flex gap-1.5">
                <input
                  id="offer-code"
                  value={offerCode}
                  maxLength={18}
                  onChange={(e) => setOfferCode(e.target.value.toUpperCase())}
                  placeholder="LINDEN-PAIR"
                  className="min-h-10 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 font-mono text-xs uppercase outline-none focus-visible:border-ring"
                />
                <button
                  type="button"
                  onClick={() => setOfferCode(makeCouponCode(hostName || "PAIR"))}
                  className="min-h-10 shrink-0 rounded-xl border border-border bg-background px-2.5 text-[11px] font-medium hover:bg-secondary"
                >
                  Random
                </button>
              </div>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="offer-title" className="block text-[11px] font-semibold">
                Perk headline
              </label>
              <input
                id="offer-title"
                value={offerTitle}
                maxLength={70}
                onChange={(e) => setOfferTitle(e.target.value)}
                placeholder="e.g. 2-for-1 Drinks Together, Festival Pretzel + Cider Pair"
                className="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs outline-none focus-visible:border-ring"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="offer-terms" className="block text-[11px] font-semibold">
                Order-together rule
              </label>
              <input
                id="offer-terms"
                value={offerTerms}
                maxLength={120}
                onChange={(e) => setOfferTerms(e.target.value)}
                placeholder="Order together at the counter or stand & show your mutual match thread."
                className="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs outline-none focus-visible:border-ring"
              />
            </div>
          </div>
        )}
      </div>

      <button
        type="submit"
        className="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft"
      >
        <Plus className="size-4" aria-hidden />
        <span>Create Pool &amp; Generate Unique QR</span>
      </button>
    </form>
  );
}
