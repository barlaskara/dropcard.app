import { ArrowRight, CheckCircle2, Plus, RotateCcw } from "lucide-react";
import { BitmapCanvas } from "./BitmapCanvas";
import { LocationLockCard } from "@/components/matchbox/LocationLockCard";
import type { GeoCoords, GeoSource, GeoStatus } from "@/hooks/useGeolocation";
import { CONFIG } from "@/lib/drawcode";

interface DropVerifyFormProps {
  scanCount: number;
  averagedBitmap: Uint8Array | null;
  scannedVariants: Uint8Array[];
  consensusScorePct: number | null;
  inkRatioPct: number;
  message: string;
  onMessageChange: (value: string) => void;
  claimLimit: number;
  onClaimLimitChange: (limit: number) => void;
  pinLocation: boolean;
  onTogglePinLocation: () => void;
  radiusM: number;
  onRadiusChange: (radius: number) => void;
  locationLabel: string;
  onLocationLabelChange: (label: string) => void;
  geoStatus: GeoStatus;
  geoCoords: GeoCoords | null;
  geoSource: GeoSource;
  geoError: string | null;
  onRefreshGeo: () => void;
  onSelectOsmLocation: (coords: GeoCoords, label: string) => void;
  busy: boolean;
  error: string | null;
  onAddScan: () => void;
  onRetake: () => void;
  onSubmit: () => void;
}

export function DropVerifyForm({
  scanCount,
  averagedBitmap,
  scannedVariants,
  consensusScorePct,
  inkRatioPct,
  message,
  onMessageChange,
  claimLimit,
  onClaimLimitChange,
  pinLocation,
  onTogglePinLocation,
  radiusM,
  onRadiusChange,
  locationLabel,
  onLocationLabelChange,
  geoStatus,
  geoCoords,
  geoSource,
  geoError,
  onRefreshGeo,
  onSelectOsmLocation,
  busy,
  error,
  onAddScan,
  onRetake,
  onSubmit,
}: DropVerifyFormProps) {
  return (
    <div className="surface-card space-y-4 p-5">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-500 dark:text-emerald-400">
          <CheckCircle2 className="size-4" aria-hidden />
          <span>Consensus Verified ({scanCount} Scans)</span>
        </span>
        <div className="flex items-center gap-3">
          {scanCount < CONFIG.REGISTRATION_SCANS_MAX && (
            <button
              type="button"
              onClick={onAddScan}
              className="flex items-center gap-1 text-xs font-semibold text-primary hover:opacity-80"
            >
              <Plus className="size-3.5" aria-hidden />
              <span>
                Add Scan ({scanCount}/{CONFIG.REGISTRATION_SCANS_MAX})
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onRetake}
            className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3" aria-hidden />
            <span>Retake</span>
          </button>
        </div>
      </div>

      {/* Consensus Bitmap + Variant Thumbnails */}
      <div className="space-y-3 rounded-2xl border border-border bg-secondary/70 p-3.5">
        <div className="flex items-center gap-4">
          {averagedBitmap && (
            <div className="size-16 shrink-0 overflow-hidden rounded-xl border border-emerald-500/40 bg-zinc-900 p-1">
              <BitmapCanvas
                bitmap={averagedBitmap}
                gridSize={64}
                pixelColor="#10b981"
                bgColor="#171615"
                showBorder={false}
                className="h-full w-full"
              />
            </div>
          )}
          <div className="space-y-0.5 text-xs">
            <p className="font-bold text-foreground">Ready for hand-off</p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {consensusScorePct !== null ? `${consensusScorePct}% consensus · ` : ""}
              {scanCount} scans · {inkRatioPct}% ink
            </p>
          </div>
        </div>

        {scannedVariants.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto border-t border-border pt-2">
            {scannedVariants.map((v, i) => (
              <div key={i} className="flex shrink-0 flex-col items-center gap-0.5">
                <div className="size-9 overflow-hidden rounded-lg border border-border bg-zinc-900 p-0.5">
                  <BitmapCanvas
                    bitmap={v}
                    gridSize={64}
                    pixelColor="#e5e0d5"
                    bgColor="#171615"
                    showBorder={false}
                    className="h-full w-full"
                  />
                </div>
                <span className="font-mono text-[9px] text-muted-foreground">#{i + 1}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Note Input */}
      <div className="space-y-1.5">
        <label htmlFor="spark-message" className="block text-xs font-bold text-foreground">
          Secret Note
        </label>
        <textarea
          id="spark-message"
          rows={3}
          maxLength={200}
          value={message}
          onChange={(e) => onMessageChange(e.target.value)}
          placeholder="Write something short for whoever scans this slip…"
          className="w-full resize-none rounded-2xl border border-border bg-background p-3 text-sm text-foreground outline-none focus:border-ring placeholder:text-muted-foreground/60"
        />
        <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
          <span>Auto-burns after 48h</span>
          <span>{message.length}/200</span>
        </div>
      </div>

      {/* Claim Limit */}
      <div className="space-y-1.5">
        <span className="block text-xs font-semibold text-muted-foreground">
          Who can claim this note
        </span>
        <div className="flex gap-2">
          {[1, 3, 10].map((lim) => (
            <button
              key={lim}
              type="button"
              onClick={() => onClaimLimitChange(lim)}
              className={`theme-motion min-h-10 flex-1 rounded-xl border text-xs font-bold ${
                claimLimit === lim
                  ? "border-primary bg-primary text-primary-foreground shadow-soft"
                  : "border-border bg-secondary text-secondary-foreground hover:bg-secondary/80"
              }`}
            >
              {lim === 1 ? "1 person" : `${lim} people`}
            </button>
          ))}
        </div>
      </div>

      {/* Optional Location Lock (Device GPS + OpenStreetMap Autocomplete) */}
      <LocationLockCard
        pinLocation={pinLocation}
        onTogglePinLocation={onTogglePinLocation}
        radiusM={radiusM}
        onRadiusChange={onRadiusChange}
        locationLabel={locationLabel}
        onLocationLabelChange={onLocationLabelChange}
        geoStatus={geoStatus}
        geoCoords={geoCoords}
        geoSource={geoSource}
        geoError={geoError}
        onRequestGps={onRefreshGeo}
        onSelectOsmLocation={onSelectOsmLocation}
        description="Require scanners to be physically nearby to unlock this slip."
      />

      {error && (
        <div className="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive">
          {error}
        </div>
      )}

      <button
        type="button"
        onClick={onSubmit}
        disabled={busy || !message.trim() || (pinLocation && !geoCoords)}
        className="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-lift disabled:opacity-50 active:scale-[0.98]"
      >
        <span>{busy ? "Dropping…" : "Drop Spark"}</span>
        <ArrowRight className="size-4" aria-hidden />
      </button>
    </div>
  );
}
