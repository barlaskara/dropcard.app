import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Copy, ExternalLink, PenTool, QrCode, Share2, X } from "lucide-react";
import { QRCodeView } from "@/components/matchbox/QRCodeView";
import { useCopyFeedback } from "@/hooks/useCopyFeedback";
import { PrintableDropCard } from "./PrintableDropCard";

export interface SparkCodeDisplayProps {
  shortId: string;
  doodleHex?: string | null;
  title?: string | null;
  message?: string | null;
}

/**
 * Displays a dropped Spark's Paper DrawCode (default when `doodleHex` is present)
 * with an instant switcher to its fallback QR Code & shareable link.
 */
export function SparkCodeDisplay({
  shortId,
  doodleHex,
  title,
  message,
}: SparkCodeDisplayProps) {
  const hasDrawCode = Boolean(doodleHex);
  const [mode, setMode] = useState<"paper" | "qr">(hasDrawCode ? "paper" : "qr");
  const { copied, copyText } = useCopyFeedback(1500);

  const shareUrl =
    typeof window === "undefined" ? `/n/${shortId}` : `${window.location.origin}/n/${shortId}`;

  const handleShare = async () => {
    if (!navigator.share) {
      void copyText(shareUrl, "Link copied");
      return;
    }
    try {
      await navigator.share({ title: "Matchbox Spark", text: "Scan to join our 48h chat", url: shareUrl });
    } catch {
      /* dismissed */
    }
  };

  return (
    <div className="space-y-4">
      {hasDrawCode && (
        <div
          role="tablist"
          aria-label="Spark display mode"
          className="grid grid-cols-2 rounded-xl border border-border bg-secondary/70 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "paper"}
            onClick={() => setMode("paper")}
            className={`theme-motion flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold ${
              mode === "paper"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <PenTool className="size-3.5 text-primary" aria-hidden />
            <span>Paper DrawCode</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "qr"}
            onClick={() => setMode("qr")}
            className={`theme-motion flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold ${
              mode === "qr"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <QrCode className="size-3.5 text-primary" aria-hidden />
            <span>QR Code</span>
          </button>
        </div>
      )}

      {mode === "paper" && doodleHex ? (
        <PrintableDropCard
          shortId={shortId}
          bitmapHex={doodleHex}
          title={title || "Hand-Drawn Spark"}
          message={message || "Scan this Paper DrawCode to open our 48h chat."}
        />
      ) : (
        <div className="surface-card flex flex-col items-center gap-4 p-5 text-center">
          <div className="space-y-1">
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-primary">
              Spark · {shortId.toUpperCase()}
            </p>
            {message && <p className="text-sm italic text-muted-foreground">“{message}”</p>}
          </div>

          <QRCodeView value={shareUrl} size={220} label="Scan with camera or Matchbox Scan" />

          <div className="flex w-full gap-2">
            <button
              type="button"
              onClick={() => void copyText(shareUrl, "Spark link copied")}
              className="theme-motion flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
            >
              {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
              <span>{copied ? "Copied" : "Copy link"}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              className="theme-motion flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
            >
              <Share2 className="size-3.5" />
              <span>Share</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function SparkCodeModal({
  open,
  onClose,
  shortId,
  doodleHex,
  title,
  message,
}: SparkCodeDisplayProps & {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        className="surface-card max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-display text-base font-bold text-foreground">
              {doodleHex ? "Paper DrawCode & QR" : "Spark QR Code"}
            </p>
            <p className="text-xs text-muted-foreground">
              Show this slip or QR so someone nearby can scan and join.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close slip preview"
            className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <SparkCodeDisplay
          shortId={shortId}
          doodleHex={doodleHex}
          title={title}
          message={message}
        />

        <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
          <Link
            to="/n/$shortId"
            params={{ shortId }}
            onClick={onClose}
            className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            <span>Open full slip page</span>
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="font-semibold text-muted-foreground hover:text-foreground"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
