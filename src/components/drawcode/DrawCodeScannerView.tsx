import {
  CameraOff,
  Flashlight,
  FlipHorizontal,
  Loader2,
  X,
  Zap,
  ZoomIn,
} from "lucide-react";
import { DetectionOverlay } from "./DetectionOverlay";
import type { MarkerDetectionResult } from "@/lib/drawcode";

interface DrawCodeScannerViewProps {
  attachVideoRef: (el: HTMLVideoElement | null) => void;
  isActive: boolean;
  isLoading: boolean;
  isVideoReady: boolean;
  cameraError: boolean;
  cameraErrorMessage: string | null;
  onRetryCamera: () => void;
  onCloseCamera?: () => void;
  detection: MarkerDetectionResult | null;
  videoWidth: number;
  videoHeight: number;
  statusLabel: string;
  hasMultipleCameras: boolean;
  onSwitchCamera: () => void;
  hasTorch: boolean;
  isTorchOn: boolean;
  onToggleTorch: () => void;
  hasZoom: boolean;
  currentZoom: number;
  isAutoZoomEnabled: boolean;
  onToggleAutoZoom: () => void;
  autoCaptureEnabled?: boolean;
  onToggleAutoCapture?: () => void;
  cornerBadge?: string;
  uploadFallback?: React.ReactNode;
}

/**
 * Shared 4:3 hardware camera viewfinder + DetectionOverlay + hardware-gated HUD
 * used by both Drop Capture (/) and Scan Slip (/scan).
 */
export function DrawCodeScannerView({
  attachVideoRef,
  isActive,
  isLoading,
  isVideoReady,
  cameraError,
  cameraErrorMessage,
  onRetryCamera,
  onCloseCamera,
  detection,
  videoWidth,
  videoHeight,
  statusLabel,
  hasMultipleCameras,
  onSwitchCamera,
  hasTorch,
  isTorchOn,
  onToggleTorch,
  hasZoom,
  currentZoom,
  isAutoZoomEnabled,
  onToggleAutoZoom,
  autoCaptureEnabled,
  onToggleAutoCapture,
  cornerBadge,
  uploadFallback,
}: DrawCodeScannerViewProps) {
  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl border border-border bg-black shadow-lift">
      <video
        ref={attachVideoRef}
        playsInline
        muted
        autoPlay
        className="h-full w-full object-cover"
      />

      {cameraError ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center space-y-3 bg-background/95 p-6 text-center">
          <CameraOff className="size-8 text-destructive" aria-hidden />
          <p className="max-w-xs text-xs text-muted-foreground">
            {cameraErrorMessage ?? "Camera permission unavailable."}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={onRetryCamera}
              className="min-h-10 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
            >
              Retry Camera
            </button>
            {onCloseCamera && (
              <button
                type="button"
                onClick={onCloseCamera}
                className="min-h-10 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground"
              >
                Close
              </button>
            )}
            {uploadFallback}
          </div>
        </div>
      ) : isLoading || !isVideoReady ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/80 text-white">
          <Loader2 className="size-6 animate-spin text-amber-400" aria-hidden />
          <span className="text-xs text-zinc-300">Starting camera…</span>
        </div>
      ) : (
        <DetectionOverlay
          detection={detection}
          videoWidth={videoWidth || 640}
          videoHeight={videoHeight || 480}
          statusLabel={statusLabel}
        />
      )}

      {isActive && !cameraError && (
        <>
          {onCloseCamera && (
            <div className="absolute top-3 left-3 z-10">
              <button
                type="button"
                onClick={onCloseCamera}
                className="flex items-center gap-1 rounded-xl bg-black/70 px-2.5 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/85"
                title="Close Camera"
              >
                <X className="size-3.5" aria-hidden />
                <span>Close</span>
              </button>
            </div>
          )}

          <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
            {onToggleAutoCapture !== undefined && (
              <button
                type="button"
                onClick={onToggleAutoCapture}
                className={`flex items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-bold backdrop-blur-md transition-colors ${
                  autoCaptureEnabled
                    ? "bg-emerald-500 text-zinc-950"
                    : "bg-black/65 text-white/85 hover:bg-black/85"
                }`}
                title={autoCaptureEnabled ? "Auto-capture enabled" : "Manual capture mode"}
              >
                <Zap className="size-3" aria-hidden />
                <span>{autoCaptureEnabled ? "Auto" : "Manual"}</span>
              </button>
            )}
            {hasTorch && (
              <button
                type="button"
                onClick={onToggleTorch}
                className={`rounded-xl p-2 backdrop-blur-md transition-colors ${
                  isTorchOn
                    ? "bg-amber-400 text-zinc-950"
                    : "bg-black/65 text-white hover:bg-black/85"
                }`}
                title="Toggle Torch"
                aria-label="Toggle flashlight"
              >
                <Flashlight className="size-4" aria-hidden />
              </button>
            )}
            {hasMultipleCameras && (
              <button
                type="button"
                onClick={onSwitchCamera}
                className="rounded-xl bg-black/65 p-2 text-white backdrop-blur-md transition-colors hover:bg-black/85"
                title="Switch Camera"
                aria-label="Switch camera"
              >
                <FlipHorizontal className="size-4" aria-hidden />
              </button>
            )}
          </div>

          {hasZoom && (
            <div className="absolute bottom-3 left-3 z-10">
              <button
                type="button"
                onClick={onToggleAutoZoom}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-bold backdrop-blur-md ${
                  isAutoZoomEnabled ? "bg-amber-400 text-zinc-950" : "bg-black/65 text-white"
                }`}
              >
                <ZoomIn className="size-3" aria-hidden />
                <span>
                  {currentZoom.toFixed(1)}x {isAutoZoomEnabled ? "Auto" : "Manual"}
                </span>
              </button>
            </div>
          )}

          {cornerBadge && (
            <div className="absolute right-3 bottom-3 z-10 rounded-lg border border-white/15 bg-black/75 px-2.5 py-1 font-mono text-[10px] font-bold text-emerald-400 backdrop-blur-md tabular-nums">
              {cornerBadge}
            </div>
          )}
        </>
      )}
    </div>
  );
}
