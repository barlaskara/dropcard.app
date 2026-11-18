import { AlertTriangle, ArrowRight, CheckCircle2, X } from "lucide-react";
import { BitmapCanvas } from "./BitmapCanvas";
import { CONFIG } from "@/lib/drawcode";

interface DropConsensusStripProps {
  scannedVariants: Uint8Array[];
  averagedBitmap: Uint8Array | null;
  consensusScorePct: number | null;
  consistencyError: string | null;
  complexityError: string | null;
  duplicateError: string | null;
  error: string | null;
  isConsensusReady: boolean;
  onRemoveVariant: (index: number) => void;
  onApproveConsensus: () => void;
}

export function DropConsensusStrip({
  scannedVariants,
  averagedBitmap,
  consensusScorePct,
  consistencyError,
  complexityError,
  duplicateError,
  error,
  isConsensusReady,
  onRemoveVariant,
  onApproveConsensus,
}: DropConsensusStripProps) {
  const scanCount = scannedVariants.length;

  return (
    <div className="space-y-3">
      {scanCount > 0 && (
        <div className="surface-card space-y-2.5 p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground">
              Captured Detections ({scanCount} of {CONFIG.REGISTRATION_SCANS_MIN}–
              {CONFIG.REGISTRATION_SCANS_MAX})
            </span>
            {consensusScorePct !== null && (
              <span
                className={`font-mono text-[11px] font-bold tabular-nums ${
                  consensusScorePct >= CONFIG.CONSISTENCY_THRESHOLD * 100
                    ? "text-emerald-500 dark:text-emerald-400"
                    : "text-amber-500 dark:text-amber-400"
                }`}
              >
                {consensusScorePct}% agreement
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 overflow-x-auto py-1">
            {scannedVariants.map((variant, idx) => (
              <div key={idx} className="relative flex shrink-0 flex-col items-center gap-1">
                <div className="size-12 overflow-hidden rounded-xl border border-border bg-zinc-900 p-0.5">
                  <BitmapCanvas
                    bitmap={variant}
                    gridSize={64}
                    pixelColor="#f5f1ea"
                    bgColor="#171615"
                    showBorder={false}
                    className="h-full w-full"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveVariant(idx)}
                  className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full border border-border bg-card text-muted-foreground hover:text-foreground"
                  title={`Remove Scan #${idx + 1}`}
                  aria-label={`Remove Scan #${idx + 1}`}
                >
                  <X className="size-2.5" aria-hidden />
                </button>
                <span className="font-mono text-[10px] text-muted-foreground">#{idx + 1}</span>
              </div>
            ))}

            {averagedBitmap && (
              <div className="flex shrink-0 flex-col items-center gap-1 border-l border-border pl-2.5">
                <div className="size-12 overflow-hidden rounded-xl border-2 border-emerald-500 bg-zinc-900 p-0.5">
                  <BitmapCanvas
                    bitmap={averagedBitmap}
                    gridSize={64}
                    pixelColor="#10b981"
                    bgColor="#171615"
                    showBorder={false}
                    className="h-full w-full"
                  />
                </div>
                <span className="font-mono text-[10px] font-bold text-emerald-500 dark:text-emerald-400">
                  Consensus
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {consistencyError && (
        <div className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{consistencyError}</span>
        </div>
      )}

      {complexityError && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-600 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{complexityError}</span>
        </div>
      )}

      {duplicateError && (
        <div className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{duplicateError}</span>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive">
          {error}
        </div>
      )}

      {isConsensusReady && (
        <button
          type="button"
          onClick={onApproveConsensus}
          className="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 font-bold text-sm text-zinc-950 shadow-soft hover:bg-emerald-400"
        >
          <CheckCircle2 className="size-4" aria-hidden />
          <span>Approve Consensus ({scanCount} scans)</span>
          <ArrowRight className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
