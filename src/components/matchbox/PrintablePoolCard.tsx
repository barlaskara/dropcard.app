import { Link } from "@tanstack/react-router";
import { Check, Copy, ExternalLink, Printer, TicketPercent } from "lucide-react";
import { useCopyFeedback } from "@/hooks/useCopyFeedback";
import { QRCodeView } from "./QRCodeView";
import {
  POOL_CATEGORY_LABELS,
  buildPoolJoinUrl,
  type MatchPool,
} from "@/lib/matchbox/types";

/**
 * Printable table card / festival poster / campus flyer for Host Mode.
 * Displays the unique Pool QR plus any matched-pair order discount cleanly for print.
 */
export function PrintablePoolCard({ pool }: { pool: MatchPool }) {
  const { copied, copyText } = useCopyFeedback();

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const joinUrl = buildPoolJoinUrl(pool, origin);
  const categoryLabel = pool.category ? POOL_CATEGORY_LABELS[pool.category] : "Shared Space";
  const activeOffer = pool.offer?.active ? pool.offer : undefined;

  const copyLink = () => {
    void copyText(joinUrl, "Join link copied");
  };

  return (
    <div className="space-y-3">
      <div className="mx-auto rounded-2xl border border-border bg-card p-5 text-center text-card-foreground shadow-lift print:max-w-md print:border-2 print:border-zinc-900 print:bg-white print:text-black print:shadow-none">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary print:text-zinc-700">
            Matchbox · {categoryLabel}
          </p>
          <h3 className="font-display text-2xl font-bold tracking-tight">{pool.name}</h3>
          <p className="mx-auto max-w-xs text-xs text-muted-foreground print:text-zinc-600">
            {pool.blurb}
          </p>
        </div>

        {activeOffer && (
          <div className="mx-auto mt-4 max-w-xs rounded-xl border border-primary/40 bg-primary/10 px-3.5 py-2.5 text-left print:border-zinc-800 print:bg-zinc-100">
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary print:text-black">
              <TicketPercent className="size-3.5 shrink-0" aria-hidden />
              <span>Match &amp; Order Together · {activeOffer.discountLabel}</span>
            </p>
            <p className="mt-0.5 text-xs font-semibold text-foreground print:text-black">
              {activeOffer.title}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground print:text-zinc-700">
              Code:{" "}
              <code className="font-mono font-bold text-foreground print:text-black">
                {activeOffer.code}
              </code>
            </p>
          </div>
        )}

        <div className="my-5 flex justify-center">
          <QRCodeView value={joinUrl} size={196} />
        </div>

        <div className="mx-auto max-w-xs space-y-2 rounded-xl bg-secondary/80 p-3 text-left text-xs print:border print:border-zinc-300 print:bg-zinc-50">
          <p className="font-semibold text-foreground print:text-black">How to join this pool:</p>
          <ol className="list-inside list-decimal space-y-1 text-muted-foreground print:text-zinc-700">
            <li>Scan the QR with your phone camera</li>
            <li>Set how blurry or clear your avatar appears</li>
            <li>
              {activeOffer
                ? `Match with someone here & show code ${activeOffer.code} when ordering together`
                : "Send a quiet Hi — you vanish as soon as you leave"}
            </li>
          </ol>
        </div>

        <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-1.5 print:border-zinc-300 print:bg-white">
          <span className="text-[11px] text-muted-foreground print:text-zinc-600">Join code:</span>
          <code className="font-mono text-xs font-bold text-foreground print:text-black">
            {pool.id}
          </code>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          className="theme-motion inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
        >
          <Printer className="size-4" aria-hidden />
          <span>Print QR Poster</span>
        </button>

        <button
          type="button"
          onClick={copyLink}
          className="theme-motion inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          {copied ? <Check className="size-4 text-emerald-400" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          <span>{copied ? "Copied" : "Copy Link"}</span>
        </button>

        <Link
          to="/join/$poolId"
          params={{ poolId: pool.id }}
          search={{
            name: pool.name,
            cat: pool.category,
            ...(activeOffer
              ? {
                  offer: activeOffer.title,
                  disc: activeOffer.discountLabel,
                  code: activeOffer.code,
                }
              : {}),
          }}
          className="theme-motion inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:bg-secondary"
        >
          <ExternalLink className="size-3.5" aria-hidden />
          <span>Preview Visitor</span>
        </Link>
      </div>
    </div>
  );
}
