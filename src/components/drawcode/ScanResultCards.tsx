import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CheckCircle2,
  FileQuestion,
  Loader2,
  Lock,
  MapPin,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { BitmapCanvas } from "./BitmapCanvas";

export interface LocationGateInfo {
  reason: "location_required" | "out_of_range";
  radiusM: number;
  distanceM?: number | null;
  locationLabel?: string | null;
}

export interface MatchedCandidate {
  codeId: string;
  title?: string;
  message?: string;
  score: number;
  rotation: number;
  bitmap?: Uint8Array;
  location?: {
    lat?: number;
    lng?: number;
    radiusM?: number;
    distanceM?: number | null;
    locationLabel?: string | null;
  };
}

export function ScanMatchedCard({
  candidate,
  claiming = false,
  claimError = null,
  onOpenThread,
  onReset,
}: {
  candidate: MatchedCandidate;
  claiming?: boolean;
  claimError?: string | null;
  onOpenThread: () => void;
  onReset: () => void;
}) {
  return (
    <div className="surface-card relative space-y-4 overflow-hidden border-2 border-emerald-500/50 p-6">
      <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
        <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-500 dark:text-emerald-400">
          <CheckCircle2 className="size-4" aria-hidden />
          <span>Matched ({Math.round(candidate.score * 100)}%)</span>
        </span>
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
          Angle {candidate.rotation}° · 48h ephemeral
        </span>
      </div>

      <div className="flex items-center gap-4">
        {candidate.bitmap ? (
          <div className="size-16 shrink-0 overflow-hidden rounded-2xl border-2 border-emerald-500/40 bg-zinc-900 p-1">
            <BitmapCanvas
              bitmap={candidate.bitmap}
              gridSize={64}
              pixelColor="#10b981"
              bgColor="#171615"
              showBorder={false}
              className="h-full w-full"
            />
          </div>
        ) : (
          <div className="flex size-16 shrink-0 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500">
            <Sparkles className="size-8" aria-hidden />
          </div>
        )}

        <div className="min-w-0">
          <h2 className="truncate font-display text-lg font-bold text-foreground">
            {candidate.title}
          </h2>
          <p className="font-mono text-xs text-muted-foreground">{candidate.codeId}</p>
          {candidate.location?.radiusM && (
            <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500 dark:text-emerald-400">
              <MapPin className="size-3" aria-hidden />
              <span>
                Location verified
                {candidate.location.locationLabel ? ` · ${candidate.location.locationLabel}` : ""}
              </span>
            </p>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-secondary/70 p-4">
        <div className="mb-1 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
          <Lock className="size-3 text-primary" aria-hidden />
          <span>Secret Note</span>
        </div>
        <p className="text-sm font-medium italic leading-relaxed text-foreground">
          “{candidate.message}”
        </p>
      </div>

      {claimError && (
        <div className="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive">
          {claimError}
        </div>
      )}

      <div className="space-y-2">
        <button
          type="button"
          onClick={onOpenThread}
          disabled={claiming}
          className="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft disabled:opacity-60 active:scale-[0.98]"
        >
          {claiming ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden />
              <span>Opening anonymous thread…</span>
            </>
          ) : (
            <>
              <span>Open Anonymous Thread (48h)</span>
              <ArrowRight className="size-4" aria-hidden />
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onReset}
          className="theme-motion flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          <RotateCcw className="size-3.5" aria-hidden />
          <span>Scan Another Slip</span>
        </button>
      </div>
    </div>
  );
}

export function ScanLocationGateCard({
  candidate,
  gate,
  verifying,
  geoError,
  onVerifyLocation,
  onReset,
}: {
  candidate: MatchedCandidate;
  gate: LocationGateInfo;
  verifying: boolean;
  geoError: string | null;
  onVerifyLocation: () => void;
  onReset: () => void;
}) {
  const spotName = gate.locationLabel ? ` of ${gate.locationLabel}` : "";
  const distText =
    gate.distanceM != null
      ? gate.distanceM >= 1000
        ? `${(gate.distanceM / 1000).toFixed(1)} km`
        : `${Math.round(gate.distanceM)} m`
      : null;

  return (
    <div className="surface-card space-y-4 border-2 border-amber-500/40 p-6">
      <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
        <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-500 dark:text-amber-400">
          <MapPin className="size-4" aria-hidden />
          <span>Location Lock ({Math.round(candidate.score * 100)}% Shape Match)</span>
        </span>
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
          Within {gate.radiusM >= 1000 ? `${gate.radiusM / 1000} km` : `${gate.radiusM} m`}
        </span>
      </div>

      <div className="space-y-1.5">
        <h2 className="font-display text-lg font-bold text-foreground">
          {candidate.title || `Spark #${candidate.codeId}`}
        </h2>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {gate.reason === "out_of_range" && distText
            ? `This drawing matched, but you are about ${distText} away. Move within ${gate.radiusM} m${spotName} to reveal its secret note.`
            : `Drawing matched! Verify your GPS location within ${gate.radiusM} m${spotName} to unlock this Spark's secret note.`}
        </p>
      </div>

      {geoError && (
        <div className="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive">
          {geoError}
        </div>
      )}

      <div className="space-y-2">
        <button
          type="button"
          onClick={onVerifyLocation}
          disabled={verifying}
          className="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft disabled:opacity-60"
        >
          {verifying ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden />
              <span>Checking GPS…</span>
            </>
          ) : (
            <>
              <MapPin className="size-4" aria-hidden />
              <span>
                {gate.reason === "out_of_range" ? "Re-check GPS Location" : "Verify GPS Location"}
              </span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onReset}
          className="theme-motion flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          <RotateCcw className="size-3.5" aria-hidden />
          <span>Scan Another Slip</span>
        </button>
      </div>
    </div>
  );
}

export function ScanNoMatchCard({ onReset }: { onReset: () => void }) {
  return (
    <div className="surface-card space-y-4 p-6 text-center">
      <div className="mx-auto flex size-14 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-500 dark:text-amber-400">
        <FileQuestion className="size-7" aria-hidden />
      </div>

      <div>
        <h2 className="font-display text-lg font-bold text-foreground">
          No Matching Spark Found
        </h2>
        <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
          Markers were locked, but this drawing did not match an active Spark in the pool.
        </p>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onReset}
          className="theme-motion flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary text-xs font-bold text-primary-foreground"
        >
          <RotateCcw className="size-3.5" aria-hidden />
          <span>Scan Again</span>
        </button>
        <Link
          to="/"
          className="theme-motion flex min-h-11 items-center justify-center rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          Drop a Spark
        </Link>
      </div>
    </div>
  );
}
