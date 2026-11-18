import { ArrowRight, Check, Copy, MapPin, MessageCircle, RotateCcw, Share2 } from "lucide-react";
import { QRCodeView } from "@/components/matchbox/QRCodeView";
import { useCopyFeedback } from "@/hooks/useCopyFeedback";
import { PrintableDropCard } from "./PrintableDropCard";

export function DropConfirmedView({
  shortId,
  hex,
  message,
  pinLocation,
  hasCoords,
  radiusM,
  locationLabel,
  chatId,
  onOpenChat,
  onTestScan,
  onResetNew,
}: {
  shortId: string;
  hex: string;
  message: string;
  pinLocation: boolean;
  hasCoords: boolean;
  radiusM: number;
  locationLabel: string;
  chatId?: string | null;
  onOpenChat?: () => void;
  onTestScan: () => void;
  onResetNew: () => void;
}) {
  const { copied, copyText } = useCopyFeedback(1500);
  const shareUrl =
    typeof window === "undefined" ? `/n/${shortId}` : `${window.location.origin}/n/${shortId}`;

  const handleShare = async () => {
    if (!navigator.share) {
      void copyText(shareUrl, "Link copied");
      return;
    }
    try {
      await navigator.share({ title: "Matchbox Spark", text: "Scan to open our 48h chat", url: shareUrl });
    } catch {
      /* dismissed */
    }
  };

  return (
    <div className="space-y-4">
      {pinLocation && hasCoords && (
        <div className="surface-card flex items-center gap-2.5 border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-600 dark:text-emerald-400">
          <MapPin className="size-4 shrink-0" aria-hidden />
          <span>
            Location lock active: scanners must be within{" "}
            <strong>{radiusM >= 1000 ? `${radiusM / 1000} km` : `${radiusM} m`}</strong>
            {locationLabel.trim() ? ` of ${locationLabel.trim()}` : ""}.
          </span>
        </div>
      )}

      <div className="surface-card flex items-center justify-between gap-3 border-primary/30 bg-primary/5 px-4 py-3 text-xs">
        <div className="flex items-center gap-2 text-foreground">
          <MessageCircle className="size-4 shrink-0 text-primary" aria-hidden />
          <span>
            <strong>Pending chat opened.</strong> Waiting for someone to scan this{" "}
            {hex ? "slip" : "QR"} and join.
          </span>
        </div>
        {onOpenChat && (
          <button
            type="button"
            onClick={onOpenChat}
            className="shrink-0 font-bold text-primary hover:underline"
          >
            {chatId ? "Open Chat →" : "Chats →"}
          </button>
        )}
      </div>

      {hex ? (
        <PrintableDropCard
          shortId={shortId}
          bitmapHex={hex}
          title="Hand-Drawn Spark"
          message={message}
        />
      ) : (
        <div className="surface-card flex flex-col items-center gap-4 p-6 text-center">
          <div className="space-y-1">
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-primary">
              Spark · {shortId.toUpperCase()}
            </p>
            <p className="text-sm text-muted-foreground">“{message}”</p>
          </div>

          <QRCodeView value={shareUrl} size={216} label="Scan with camera or Matchbox Scan" />

          <div className="flex w-full gap-2">
            <button
              type="button"
              onClick={() => void copyText(shareUrl, "Spark link copied")}
              className="theme-motion flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
            >
              {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
              <span>{copied ? "Copied" : "Copy link"}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              className="theme-motion flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
            >
              <Share2 className="size-3.5" />
              <span>Share</span>
            </button>
          </div>
        </div>
      )}

      <div className="flex gap-2">
        {onOpenChat && (
          <button
            type="button"
            onClick={onOpenChat}
            className="theme-motion flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft"
          >
            <MessageCircle className="size-4" aria-hidden />
            <span>Open Pending Chat</span>
          </button>
        )}

        {hex && (
          <button
            type="button"
            onClick={onTestScan}
            className="theme-motion flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-secondary text-sm font-bold text-secondary-foreground hover:bg-secondary/80"
          >
            <span>Test Scan</span>
            <ArrowRight className="size-4" aria-hidden />
          </button>
        )}

        <button
          type="button"
          onClick={onResetNew}
          className="theme-motion flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          <RotateCcw className="size-3.5" aria-hidden />
          <span>New</span>
        </button>
      </div>
    </div>
  );
}
