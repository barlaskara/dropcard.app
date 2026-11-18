import { createFileRoute } from "@tanstack/react-router";
import React, { useEffect, useRef, useState } from "react";
import {
  Bug,
  Camera,
  Flashlight,
  CheckCircle2,
  AlertTriangle,
  Pause,
  Play,
  Upload,
  FlipHorizontal,
} from "lucide-react";
import { useCamera } from "@/hooks/useCamera";
import { useVisionWorker } from "@/hooks/useVisionWorker";
import { useVisionLoop } from "@/hooks/useVisionLoop";
import { loadImageFileAsImageData } from "@/lib/drawcode/imageFile";
import { DetectionOverlay } from "@/components/drawcode/DetectionOverlay";
import { BitmapCanvas } from "@/components/drawcode/BitmapCanvas";
import type { MarkerDetectionResult, NormalizationResult, GridSize } from "@/lib/drawcode";

export const Route = createFileRoute("/debug")({
  head: () => ({
    meta: [
      { title: "Matchbox · DrawCode Vision Lab" },
      {
        name: "description",
        content:
          "Marker diagnostic lab, OpenCV pipeline telemetry, and multi-resolution skeleton inspector.",
      },
    ],
  }),
  component: DebugPage,
});

function DebugPage() {
  const {
    videoRef,
    attachVideoRef,
    isActive,
    isLoading: isCameraLoading,
    isVideoReady,
    hasMultipleCameras,
    switchCamera,
    hasTorch,
    isTorchOn,
    startCamera,
    stopCamera,
    toggleTorch,
    grabFrame,
  } = useCamera();

  const { isReady: isWorkerReady, initWorker, processFrame, workerLatency } = useVisionWorker();

  const [gridSize, setGridSize] = useState<GridSize>(64);
  const [detection, setDetection] = useState<MarkerDetectionResult | null>(null);
  const [normalization, setNormalization] = useState<NormalizationResult | null>(null);
  const [fps, setFps] = useState<number>(0);
  const [isPaused, setIsPaused] = useState(false);
  const [staticImageSrc, setStaticImageSrc] = useState<string | null>(null);
  const [isInspectingFile, setIsInspectingFile] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastFrameTime = useRef<number>(performance.now());
  const frameCount = useRef<number>(0);

  useEffect(() => {
    initWorker();
    return () => {
      stopCamera();
    };
  }, [initWorker, stopCamera]);

  const { videoDims, setVideoDims } = useVisionLoop({
    enabled: isActive && !isPaused,
    isVideoReady,
    isWorkerReady,
    videoRef,
    grabFrame,
    intervalMs: 60,
    onFrame: async (frame, { isStale }) => {
      const res = await processFrame(frame, true, true, gridSize);
      if (isStale() || !res) return;
      setDetection(res.detection);
      if (res.normalization) setNormalization(res.normalization);

      frameCount.current++;
      const now = performance.now();
      if (now - lastFrameTime.current >= 1000) {
        setFps(frameCount.current);
        frameCount.current = 0;
        lastFrameTime.current = now;
      }
    },
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsInspectingFile(true);
    try {
      const { imageData, dataUrl } = await loadImageFileAsImageData(file, true);
      if (isActive) stopCamera();
      if (dataUrl) setStaticImageSrc(dataUrl);
      setVideoDims({ width: imageData.width, height: imageData.height });

      const res = await processFrame(imageData, true, false, gridSize);
      if (res) {
        setDetection(res.detection);
        if (res.normalization) setNormalization(res.normalization);
      }
    } catch (err) {
      console.warn("File upload inspect error:", err);
    } finally {
      setIsInspectingFile(false);
      e.target.value = "";
    }
  };

  const handleToggleCamera = async () => {
    if (isActive) {
      stopCamera();
    } else {
      setStaticImageSrc(null);
      await startCamera();
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-5 pt-16 pb-24 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Bug className="size-5 text-emerald-400" />
            <h1 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight font-display">
              Vision Diagnostic Lab
            </h1>
          </div>
          <p className="text-xs text-ink-muted">
            OpenCV marker tracking, telemetry ({gridSize}×{gridSize}), and skeleton inspection
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-xl bg-white/5 p-1 ring-1 ring-white/10">
            <button
              type="button"
              onClick={() => setGridSize(64)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                gridSize === 64 ? "bg-flare text-night shadow" : "text-ink-muted hover:text-ink"
              }`}
            >
              64×64
            </button>
            <button
              type="button"
              onClick={() => setGridSize(128)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${
                gridSize === 128 ? "bg-flare text-night shadow" : "text-ink-muted hover:text-ink"
              }`}
            >
              <span>128×128</span>
              <span className="text-[9px] px-1 py-0.2 rounded font-mono bg-emerald-500 text-night font-bold">
                HD
              </span>
            </button>
          </div>

          {isActive && hasTorch && (
            <button
              onClick={() => void toggleTorch()}
              className={`p-2 rounded-xl ring-1 ring-white/10 transition-colors ${
                isTorchOn ? "bg-amber-400 text-night" : "bg-white/5 text-ink-muted"
              }`}
              title="Toggle Torch"
            >
              <Flashlight className="size-4" />
            </button>
          )}

          {isActive && hasMultipleCameras && (
            <button
              onClick={() => void switchCamera()}
              className="p-2 rounded-xl bg-white/5 ring-1 ring-white/10 text-ink-muted hover:text-ink transition-colors"
              title="Switch Camera"
            >
              <FlipHorizontal className="size-4" />
            </button>
          )}

          {isActive && (
            <button
              onClick={() => setIsPaused(!isPaused)}
              className="p-2 rounded-xl bg-white/5 ring-1 ring-white/10 text-ink-muted hover:text-ink"
              title={isPaused ? "Resume" : "Pause"}
            >
              {isPaused ? <Play className="size-4" /> : <Pause className="size-4" />}
            </button>
          )}

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept="image/*"
            className="hidden"
          />

          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isInspectingFile}
            className="p-2 rounded-xl bg-white/5 ring-1 ring-white/10 text-ink-muted hover:text-ink transition-colors"
            title="Upload photo to inspect"
          >
            <Upload className="size-4" />
          </button>

          <button
            onClick={handleToggleCamera}
            disabled={isCameraLoading}
            className={`px-3 py-2 rounded-xl text-xs font-bold font-display flex items-center gap-1.5 transition-all ${
              isActive
                ? "bg-red-500/20 text-red-300 border border-red-500/30"
                : "bg-flare text-night"
            }`}
          >
            <Camera className="size-3.5" />
            <span>{isActive ? "Stop" : "Start"}</span>
          </button>
        </div>
      </div>

      <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-black border border-white/20 shadow-2xl">
        {staticImageSrc ? (
          <img
            src={staticImageSrc}
            alt="Diagnostic input"
            className="w-full h-full object-contain"
          />
        ) : (
          <video
            ref={attachVideoRef}
            playsInline
            muted
            autoPlay
            className="w-full h-full object-cover"
          />
        )}

        <DetectionOverlay
          detection={detection}
          videoWidth={videoDims.width || 640}
          videoHeight={videoDims.height || 480}
          statusLabel={
            detection?.found
              ? "Markers locked (🍩 Donut TL + 3 Circles)"
              : "Align drawing in view with Donut Top-Left"
          }
        />

        <div className="absolute bottom-3 left-3 flex items-center gap-2 bg-black/70 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/10 text-[11px] font-mono text-ink-dim z-10">
          <span>
            FPS: <strong className="text-emerald-400">{fps}</strong>
          </span>
          <span>•</span>
          <span>
            Latency: <strong className="text-flare">{workerLatency}ms</strong>
          </span>
          <span>•</span>
          <span>
            Worker:{" "}
            <strong className={isWorkerReady ? "text-emerald-400" : "text-amber-400"}>
              {isWorkerReady ? "Ready" : "Loading"}
            </strong>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-embers ring-1 ring-white/10 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-muted">
            <span>Marker Geometry</span>
            {detection?.found ? (
              <span className="text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="size-3.5" /> Found
              </span>
            ) : (
              <span className="text-ink-dim flex items-center gap-1">
                <AlertTriangle className="size-3.5" /> Searching
              </span>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <dt className="text-ink-dim text-[10px]">Confidence:</dt>
              <dd className="font-mono font-bold text-ink">
                {detection ? `${Math.round(detection.confidence * 100)}%` : "N/A"}
              </dd>
            </div>
            <div>
              <dt className="text-ink-dim text-[10px]">Sharpness (Var):</dt>
              <dd className="font-mono font-bold text-ink">
                {detection ? Math.round(detection.sharpness) : "N/A"}
              </dd>
            </div>
            <div>
              <dt className="text-ink-dim text-[10px]">Brightness:</dt>
              <dd className="font-mono font-bold text-ink">
                {detection ? Math.round(detection.brightness) : "N/A"}
              </dd>
            </div>
            <div>
              <dt className="text-ink-dim text-[10px]">Orientation:</dt>
              <dd className="font-mono font-bold text-emerald-400">
                {detection?.orientationUncertain ? "Uncertain" : "Resolved (Donut TL)"}
              </dd>
            </div>
          </dl>

          {detection?.hints && detection.hints.length > 0 && (
            <div className="p-2 bg-amber-500/10 border border-amber-500/20 rounded-xl text-[11px] text-amber-300">
              {detection.hints.join(" • ")}
            </div>
          )}
        </div>

        <div className="bg-embers ring-1 ring-white/10 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-muted">
            <span>Normalized Skeleton</span>
            <span className="font-mono text-flare font-bold">
              {gridSize}×{gridSize}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="shrink-0 p-1 bg-white rounded-xl shadow">
              {normalization?.unpacked ? (
                <BitmapCanvas
                  bitmap={normalization.unpacked}
                  gridSize={gridSize}
                  size={96}
                  showBorder={false}
                />
              ) : (
                <div className="size-24 flex items-center justify-center text-[10px] text-stone-400 font-mono">
                  No Skeleton
                </div>
              )}
            </div>

            <dl className="text-xs space-y-1">
              <div>
                <dt className="text-ink-dim text-[10px]">Status:</dt>
                <dd className="font-mono font-bold text-ink">
                  {normalization?.success
                    ? "Normalized"
                    : normalization?.error || "Waiting for markers"}
                </dd>
              </div>
              <div>
                <dt className="text-ink-dim text-[10px]">Ink Ratio:</dt>
                <dd className="font-mono font-bold text-emerald-400">
                  {normalization?.inkRatio ? `${(normalization.inkRatio * 100).toFixed(1)}%` : "0%"}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
