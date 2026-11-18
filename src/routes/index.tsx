import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useRef, useCallback } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  HelpCircle,
  Loader2,
  MapPin,
  PenTool,
  QrCode,
  RotateCcw,
  Upload,
} from "lucide-react";
import { createQrNote } from "@/lib/sparks.functions";
import { getAnonToken } from "@/lib/anon";
import { AppShell } from "@/components/matchbox/AppShell";
import { MarkerGuide } from "@/components/drawcode/MarkerGuide";
import { DrawCodeScannerView } from "@/components/drawcode/DrawCodeScannerView";
import { DropConsensusStrip } from "@/components/drawcode/DropConsensusStrip";
import { DropVerifyForm } from "@/components/drawcode/DropVerifyForm";
import { DropGuideBanner } from "@/components/drawcode/DropGuideBanner";
import { DropConfirmedView } from "@/components/drawcode/DropConfirmedView";
import {
  CONFIG,
  averageBitmaps,
  computeSimilarity,
  checkComplexity,
  packBitmap,
  bytesToHex,
  playCaptureSound,
  triggerHaptic,
  HAPTIC_PATTERNS,
  type MarkerDetectionResult,
} from "@/lib/drawcode";
import { loadImageFileAsImageData } from "@/lib/drawcode/imageFile";
import { useCamera } from "@/hooks/useCamera";
import { useGeolocation } from "@/hooks/useGeolocation";
import { useVisionWorker } from "@/hooks/useVisionWorker";
import { useVisionLoop } from "@/hooks/useVisionLoop";
import { useWakeLock } from "@/hooks/useWakeLock";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Drop a Spark — Matchbox" },
      {
        name: "description",
        content:
          "Hand-draw a Paper Slip (default) or create a Quick QR Spark to open an anonymous 48h chat request.",
      },
      { property: "og:title", content: "Drop a Spark — Matchbox" },
      {
        property: "og:description",
        content:
          "Capture your hand-drawn paper slip or share a quick QR to spark an anonymous 48h chat.",
      },
    ],
  }),
  component: DropPage,
});

type CreationMode = "paper" | "quick";
type Stage = "capture" | "verify" | "confirmed";

function DropPage() {
  const navigate = useNavigate();
  const create = useServerFn(createQrNote);

  // Paper DrawCode MUST remain the default mode (no printer needed)
  const [creationMode, setCreationMode] = useState<CreationMode>("paper");
  const [stage, setStage] = useState<Stage>("capture");
  const [message, setMessage] = useState("");
  const [claimLimit, setClaimLimit] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Multi-scan consensus state (3–5 detections)
  const [scannedVariants, setScannedVariants] = useState<Uint8Array[]>([]);
  const [averagedBitmap, setAveragedBitmap] = useState<Uint8Array | null>(null);
  const [consensusScorePct, setConsensusScorePct] = useState<number | null>(null);
  const [doodleHex, setDoodleHex] = useState<string>("");
  const [doodleVariantsHex, setDoodleVariantsHex] = useState<string[]>([]);
  const [inkRatioPct, setInkRatioPct] = useState<number>(0);

  // Explicit camera toggle (never auto-open camera on page load)
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [showGuideBanner, setShowGuideBanner] = useState(true);

  // Validation error states
  const [consistencyError, setConsistencyError] = useState<string | null>(null);
  const [complexityError, setComplexityError] = useState<string | null>(null);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);

  // Optional GPS location lock state
  const [pinLocation, setPinLocation] = useState(false);
  const [radiusM, setRadiusM] = useState(300);
  const [locationLabel, setLocationLabel] = useState("");
  const { status: geoStatus, coords: geoCoords, error: geoError, requestLocation } =
    useGeolocation();

  // Auto-capture & steady holding state
  const [autoCaptureEnabled, setAutoCaptureEnabled] = useState(true);
  const [isFlashActive, setIsFlashActive] = useState(false);

  const {
    attachVideoRef,
    videoRef,
    isActive,
    isLoading: isCameraLoading,
    isVideoReady,
    error: cameraError,
    errorMessage: cameraErrorMessage,
    hasMultipleCameras,
    switchCamera,
    hasTorch,
    isTorchOn,
    toggleTorch,
    hasZoom,
    currentZoom,
    isAutoZoomEnabled,
    setIsAutoZoomEnabled,
    adjustAutoZoom,
    startCamera,
    stopCamera,
    grabFrame,
    grabBurstFrames,
  } = useCamera();

  const { isReady: isWorkerReady, initWorker, processFrame, processBurstSnapshots } =
    useVisionWorker();
  const { requestLock, releaseLock } = useWakeLock();

  const [detection, setDetection] = useState<MarkerDetectionResult | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);
  const [isCapturingManual, setIsCapturingManual] = useState(false);

  const steadyFramesRef = useRef(0);
  const wasLockedRef = useRef(false);
  const lastCentroidRef = useRef<{ x: number; y: number } | null>(null);
  const lastCaptureTimeRef = useRef(0);
  const isCapturingRef = useRef(false);
  const isAutoCapturingRef = useRef(false);
  const scannedVariantsRef = useRef<Uint8Array[]>([]);
  const mountedRef = useRef(true);

  const [createdDrop, setCreatedDrop] = useState<{
    shortId: string;
    message: string;
    hex: string;
    chatId?: string | null;
  } | null>(null);

  useEffect(() => {
    scannedVariantsRef.current = scannedVariants;
  }, [scannedVariants]);

  useEffect(() => {
    mountedRef.current = true;
    initWorker();
    try {
      if (localStorage.getItem("matchbox.drop.guide.hidden") === "1") {
        setShowGuideBanner(false);
      }
    } catch {
      // ignore storage issues
    }
    return () => {
      mountedRef.current = false;
    };
  }, [initWorker]);

  const handleHideGuideBanner = useCallback(() => {
    setShowGuideBanner(false);
    try {
      localStorage.setItem("matchbox.drop.guide.hidden", "1");
    } catch {
      // ignore
    }
  }, []);

  const handleShowGuideBanner = useCallback(() => {
    setShowGuideBanner(true);
    try {
      localStorage.removeItem("matchbox.drop.guide.hidden");
    } catch {
      // ignore
    }
  }, []);

  // Manage camera & wake lock strictly by Paper Capture mode AND explicit isCameraOpen toggle
  useEffect(() => {
    if (creationMode === "paper" && stage === "capture" && isCameraOpen) {
      void startCamera();
      void requestLock();
    } else {
      stopCamera();
      void releaseLock();
      setHoldProgress(0);
      steadyFramesRef.current = 0;
      wasLockedRef.current = false;
      lastCentroidRef.current = null;
      setDetection(null);
    }
    return () => {
      stopCamera();
      void releaseLock();
    };
  }, [creationMode, stage, isCameraOpen, startCamera, stopCamera, requestLock, releaseLock]);

  const handleTogglePinLocation = useCallback(() => {
    setPinLocation((prev) => {
      const next = !prev;
      if (next && !geoCoords) {
        void requestLocation();
      }
      return next;
    });
  }, [geoCoords, requestLocation]);

  const validateScans = useCallback(
    (
      variants: Uint8Array[],
    ): { valid: boolean; averaged: Uint8Array; minScore: number; inkRatio: number } => {
      setConsistencyError(null);
      setComplexityError(null);
      setDuplicateError(null);
      setError(null);

      const averaged = averageBitmaps(variants, 0.5, 64);
      setAveragedBitmap(averaged);

      let minScore = 1;
      for (let i = 0; i < variants.length; i++) {
        const sim = computeSimilarity(variants[i], averaged, true);
        if (sim.score < minScore) {
          minScore = sim.score;
        }
        if (sim.score < CONFIG.CONSISTENCY_THRESHOLD) {
          setConsensusScorePct(Math.round(minScore * 100));
          setConsistencyError(
            `Scan #${i + 1} scored ${(sim.score * 100).toFixed(1)}% against consensus (minimum ${(
              CONFIG.CONSISTENCY_THRESHOLD * 100
            ).toFixed(0)}% required). Remove it or add another scan (up to ${CONFIG.REGISTRATION_SCANS_MAX}).`,
          );
          return { valid: false, averaged, minScore, inkRatio: 0 };
        }
      }

      setConsensusScorePct(Math.round(minScore * 100));

      const comp = checkComplexity(averaged, 64);
      if (!comp.valid) {
        setComplexityError(comp.error || "Drawing has too little or too much ink.");
        return { valid: false, averaged, minScore, inkRatio: comp.inkRatio };
      }

      return { valid: true, averaged, minScore, inkRatio: comp.inkRatio };
    },
    [],
  );

  const approveConsensus = useCallback(
    (variants: Uint8Array[], averaged: Uint8Array, inkRatio: number) => {
      const packedConsensus = packBitmap(averaged, 64);
      const packedVariants = variants.map((v) => bytesToHex(packBitmap(v, 64)));

      setDoodleHex(bytesToHex(packedConsensus));
      setDoodleVariantsHex(packedVariants);
      setInkRatioPct(Math.round(inkRatio * 100));

      try {
        playCaptureSound();
        triggerHaptic(HAPTIC_PATTERNS.REGISTRATION_COMPLETE);
      } catch {
        // ignore audio/haptic errors
      }

      setIsCameraOpen(false);
      stopCamera();
      setStage("verify");
    },
    [stopCamera],
  );

  const recordCapturedVariant = useCallback(
    (newBitmap: Uint8Array) => {
      const prev = scannedVariantsRef.current;
      if (prev.length >= CONFIG.REGISTRATION_SCANS_MAX) {
        return false;
      }

      const nextVariants = [...prev, newBitmap];
      scannedVariantsRef.current = nextVariants;
      setScannedVariants(nextVariants);

      setIsFlashActive(true);
      setTimeout(() => {
        if (mountedRef.current) setIsFlashActive(false);
      }, 180);

      try {
        playCaptureSound();
        triggerHaptic(HAPTIC_PATTERNS.CAPTURE_FRAME);
      } catch {
        // ignore audio/haptic errors
      }

      if (nextVariants.length >= CONFIG.REGISTRATION_SCANS_MIN) {
        const res = validateScans(nextVariants);
        if (res.valid) {
          approveConsensus(nextVariants, res.averaged, res.inkRatio);
          return true;
        }
      }
      return false;
    },
    [validateScans, approveConsensus],
  );

  const handleRetakeAll = useCallback(() => {
    setScannedVariants([]);
    scannedVariantsRef.current = [];
    setAveragedBitmap(null);
    setConsensusScorePct(null);
    setDoodleHex("");
    setDoodleVariantsHex([]);
    setConsistencyError(null);
    setComplexityError(null);
    setDuplicateError(null);
    setError(null);
    setHoldProgress(0);
    steadyFramesRef.current = 0;
    lastCentroidRef.current = null;
  }, []);

  const handleRemoveVariant = useCallback(
    (indexToRemove: number) => {
      lastCaptureTimeRef.current = Date.now();
      const next = scannedVariantsRef.current.filter((_, idx) => idx !== indexToRemove);
      scannedVariantsRef.current = next;
      setScannedVariants(next);

      if (next.length >= CONFIG.REGISTRATION_SCANS_MIN) {
        validateScans(next);
      } else {
        setAveragedBitmap(null);
        setConsensusScorePct(null);
        setConsistencyError(null);
        setComplexityError(null);
        setDuplicateError(null);
      }
    },
    [validateScans],
  );

  const handleProceedConsensus = useCallback(() => {
    const variants = scannedVariantsRef.current;
    if (variants.length < CONFIG.REGISTRATION_SCANS_MIN) return;
    const res = validateScans(variants);
    if (res.valid) {
      approveConsensus(variants, res.averaged, res.inkRatio);
    }
  }, [validateScans, approveConsensus]);

  const captureSingleDetection = useCallback(async (): Promise<boolean> => {
    if (
      isCapturingRef.current ||
      scannedVariantsRef.current.length >= CONFIG.REGISTRATION_SCANS_MAX
    ) {
      return false;
    }

    isCapturingRef.current = true;
    setIsCapturingManual(true);
    setError(null);

    try {
      triggerHaptic(HAPTIC_PATTERNS.BURST_CAPTURE);
      const burstFrames = await grabBurstFrames(3, 35);
      if (!mountedRef.current || stage !== "capture") {
        for (const f of burstFrames) {
          try {
            f.close();
          } catch {
            // ignore
          }
        }
        return false;
      }

      if (burstFrames.length > 0) {
        const burstRes = await processBurstSnapshots(burstFrames, true, 64);
        if (!mountedRef.current || stage !== "capture") return false;

        if (burstRes.success && burstRes.bestResult?.bitmap) {
          return recordCapturedVariant(burstRes.bestResult.bitmap);
        }
      }

      const frame = await grabFrame();
      if (!frame || !mountedRef.current || stage !== "capture") {
        if (frame && "close" in frame) frame.close();
        setError("Camera frame not ready yet. Hold steady and try again.");
        return false;
      }

      const normRes = await processFrame(frame, true, true, 64);
      if (!mountedRef.current || stage !== "capture") return false;

      if (normRes?.detection?.found && normRes.normalization?.success && normRes.normalization.bitmap) {
        return recordCapturedVariant(normRes.normalization.bitmap);
      }

      const msg =
        normRes?.normalization?.error ||
        normRes?.detection?.overlay?.statusText ||
        "Could not lock onto the drawn box border (□ + ◤ TL mark). Keep the full box inside the viewfinder.";
      setError(msg);
      return false;
    } catch (err: unknown) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : "Capture failed. Hold camera steadier.");
      }
      return false;
    } finally {
      isCapturingRef.current = false;
      steadyFramesRef.current = 0;
      if (mountedRef.current) {
        setIsCapturingManual(false);
        setHoldProgress(0);
      }
    }
  }, [grabBurstFrames, processBurstSnapshots, grabFrame, processFrame, recordCapturedVariant, stage]);

  const { videoDims } = useVisionLoop({
    enabled: creationMode === "paper" && isActive && stage === "capture",
    isVideoReady,
    isWorkerReady,
    videoRef,
    grabFrame,
    intervalMs: 100,
    shouldSkipFrame: () => isCapturingRef.current || isAutoCapturingRef.current,
    onFrame: async (frame, { dims, isStale }) => {
      const res = await processFrame(frame, false, true, 64);
      if (isStale() || stage !== "capture" || !res) return;

      setDetection(res.detection);
      void adjustAutoZoom(
        res.detection?.corners || null,
        dims.width || 640,
        dims.height || 480,
      );

      if (res.detection?.found && res.detection.corners) {
        if (!wasLockedRef.current) {
          wasLockedRef.current = true;
          triggerHaptic(HAPTIC_PATTERNS.LOCK_ACQUIRED);
        }

        const now = Date.now();
        if (
          autoCaptureEnabled &&
          !isCapturingRef.current &&
          !isAutoCapturingRef.current &&
          scannedVariantsRef.current.length < CONFIG.REGISTRATION_SCANS_MIN
        ) {
          const corners = res.detection.corners;
          const cx = (corners[0].x + corners[1].x + corners[2].x + corners[3].x) / 4;
          const cy = (corners[0].y + corners[1].y + corners[2].y + corners[3].y) / 4;

          if (lastCentroidRef.current) {
            const delta = Math.hypot(
              cx - lastCentroidRef.current.x,
              cy - lastCentroidRef.current.y,
            );
            steadyFramesRef.current =
              delta < 16 ? steadyFramesRef.current + 1 : Math.max(0, steadyFramesRef.current - 1);
          } else {
            steadyFramesRef.current = 1;
          }
          lastCentroidRef.current = { x: cx, y: cy };

          const STEADY_FRAMES_REQUIRED = 3;
          setHoldProgress(
            Math.min(100, Math.round((steadyFramesRef.current / STEADY_FRAMES_REQUIRED) * 100)),
          );

          if (
            steadyFramesRef.current >= STEADY_FRAMES_REQUIRED &&
            now - lastCaptureTimeRef.current > 750
          ) {
            isAutoCapturingRef.current = true;
            steadyFramesRef.current = 0;
            setHoldProgress(0);
            lastCaptureTimeRef.current = now;

            try {
              await captureSingleDetection();
            } finally {
              isAutoCapturingRef.current = false;
            }
          }
        } else {
          setHoldProgress(0);
        }
      } else {
        wasLockedRef.current = false;
        steadyFramesRef.current = 0;
        lastCentroidRef.current = null;
        setHoldProgress(0);
      }
    },
  });

  const handleManualCapture = async () => {
    if (
      !isActive ||
      !isVideoReady ||
      !isWorkerReady ||
      isCapturingRef.current ||
      isAutoCapturingRef.current ||
      scannedVariantsRef.current.length >= CONFIG.REGISTRATION_SCANS_MAX
    ) {
      return;
    }
    lastCaptureTimeRef.current = Date.now();
    await captureSingleDetection();
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setConsistencyError(null);
    setComplexityError(null);
    setDuplicateError(null);

    try {
      const { imageData } = await loadImageFileAsImageData(file);
      const res = await processFrame(imageData, true, false, 64);

      if (res?.detection?.found && res.normalization?.success && res.normalization.bitmap) {
        const normBitmap = res.normalization.bitmap;
        const nextVariants = [...scannedVariantsRef.current, normBitmap];
        const variants =
          nextVariants.length >= CONFIG.REGISTRATION_SCANS_MIN
            ? nextVariants.slice(0, CONFIG.REGISTRATION_SCANS_MAX)
            : [normBitmap, normBitmap, normBitmap];

        scannedVariantsRef.current = variants;
        setScannedVariants(variants);

        const check = validateScans(variants);
        if (check.valid) {
          approveConsensus(variants, check.averaged, check.inkRatio);
        }
      } else {
        setError(
          res?.normalization?.error ||
            "Could not detect a drawn box border (□ + ◤ TL mark) in this photo. Make sure the box is closed and the top-left corner is shaded.",
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to process photo");
    } finally {
      e.target.value = "";
    }
  };

  async function handleFinalDrop() {
    if (busy) return;
    const trimmed = message.trim();
    if (!trimmed) {
      setError("Write a short note before creating this spark.");
      return;
    }
    if (pinLocation && !geoCoords) {
      setError("Wait for GPS coordinates or turn off Location Lock.");
      return;
    }

    setBusy(true);
    setError(null);

    const activeLat = pinLocation && geoCoords ? geoCoords.lat : undefined;
    const activeLng = pinLocation && geoCoords ? geoCoords.lng : undefined;
    const activeRadius = pinLocation && geoCoords ? radiusM : undefined;
    const activeLocLabel = pinLocation && locationLabel.trim() ? locationLabel.trim() : undefined;
    const activeHex = creationMode === "paper" ? doodleHex : "";
    if (creationMode === "paper" && !activeHex) {
      setError("Capture your hand-drawn slip first so its bitmap can be saved.");
      setBusy(false);
      return;
    }

    try {
      const token = getAnonToken();
      const row = await create({
        data: {
          message: trimmed,
          claimLimit,
          anonToken: token,
          ...(activeHex ? { doodleHex: activeHex } : {}),
          ...(creationMode === "paper" && doodleVariantsHex.length > 0
            ? { doodleVariantsHex }
            : {}),
          lat: activeLat ?? null,
          lng: activeLng ?? null,
          radiusM: activeRadius ?? null,
          locationLabel: activeLocLabel ?? null,
        },
      });

      const createdShortId = row?.short_id;
      const createdChatId = "chatId" in row && typeof row.chatId === "string" ? row.chatId : null;
      const storedHex =
        "doodle_hex" in row && typeof row.doodle_hex === "string" ? row.doodle_hex : activeHex;
      if (!createdShortId) {
        throw new Error("Could not register your spark in the database.");
      }

      setCreatedDrop({
        shortId: createdShortId,
        message: trimmed,
        hex: storedHex,
        chatId: createdChatId,
      });

      setStage("confirmed");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not create your spark.");
    } finally {
      setBusy(false);
    }
  }

  const scanCount = scannedVariants.length;
  const isConsensusReady =
    scanCount >= CONFIG.REGISTRATION_SCANS_MIN &&
    !consistencyError &&
    !complexityError &&
    !duplicateError;

  const headerActions = (
    <div className="flex items-center gap-1.5">
      {creationMode === "paper" && stage === "capture" && !showGuideBanner && (
        <button
          type="button"
          onClick={handleShowGuideBanner}
          className="theme-motion inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary px-2.5 text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
        >
          <HelpCircle className="size-3.5 text-primary" aria-hidden />
          <span>Guide</span>
        </button>
      )}
      {creationMode === "paper" && stage === "capture" && scanCount > 0 && (
        <button
          type="button"
          onClick={handleRetakeAll}
          className="theme-motion inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <RotateCcw className="size-3.5" aria-hidden />
          <span>Reset</span>
        </button>
      )}
    </div>
  );

  return (
    <AppShell
      title="Drop a Spark"
      subtitle={
        stage === "confirmed"
          ? "Pending chat opened — ready to scan"
          : stage === "verify"
            ? "Review consensus bitmap & attach your note"
            : creationMode === "paper"
              ? "Hand-draw a slip for an anonymous 48h chat"
              : "Share a quick QR or link for an anonymous 48h chat"
      }
      right={headerActions}
    >
      {isFlashActive && (
        <div className="pointer-events-none fixed inset-0 z-50 bg-emerald-400/30 transition-opacity duration-150" />
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        <div className="space-y-4 lg:col-span-7">
          {stage === "capture" && (
            <div
              role="tablist"
              aria-label="Spark creation mode"
              className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-secondary p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={creationMode === "paper"}
                onClick={() => {
                  setError(null);
                  setCreationMode("paper");
                }}
                className={cn(
                  "theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-semibold",
                  creationMode === "paper"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-foreground/80 hover:text-foreground",
                )}
              >
                <PenTool className="size-4" aria-hidden />
                <span>Paper Slip (Default)</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={creationMode === "quick"}
                onClick={() => {
                  setError(null);
                  setIsCameraOpen(false);
                  setCreationMode("quick");
                }}
                className={cn(
                  "theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-semibold",
                  creationMode === "quick"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-foreground/80 hover:text-foreground",
                )}
              >
                <QrCode className="size-4" aria-hidden />
                <span>Quick QR / Link</span>
              </button>
            </div>
          )}

          {stage === "capture" && creationMode === "paper" && (
            <>
              {showGuideBanner && (
                <DropGuideBanner onHide={handleHideGuideBanner} />
              )}

              {!isCameraOpen ? (
                <div className="surface-card space-y-4 p-6 text-center">
                  <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-primary/30 bg-primary/15 text-primary">
                    <Camera className="size-7" aria-hidden />
                  </div>
                  <div className="space-y-1">
                    <h2 className="font-display text-lg font-bold text-foreground">
                      Ready to capture your paper slip?
                    </h2>
                    <p className="mx-auto max-w-xs text-xs leading-relaxed text-muted-foreground">
                      No printer needed — capture your hand-drawn doodle with 3–5 scans, attach a
                      note, and hand over the paper.
                    </p>
                  </div>

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setIsCameraOpen(true)}
                      className="theme-motion flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft active:scale-[0.98]"
                    >
                      <Camera className="size-4" aria-hidden />
                      <span>
                        {scanCount > 0 ? `Open Camera (${scanCount}/3)` : "Open Camera"}
                      </span>
                    </button>

                    <label className="theme-motion flex min-h-12 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80">
                      <Upload className="size-4 text-primary" aria-hidden />
                      <span>Photo</span>
                      <input type="file" accept="image/*" hidden onChange={handleFileUpload} />
                    </label>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <DrawCodeScannerView
                    attachVideoRef={attachVideoRef}
                    isActive={isActive}
                    isLoading={isCameraLoading}
                    isVideoReady={isVideoReady}
                    cameraError={Boolean(cameraError)}
                    cameraErrorMessage={cameraErrorMessage}
                    onRetryCamera={() => void startCamera()}
                    onCloseCamera={() => setIsCameraOpen(false)}
                    detection={detection}
                    videoWidth={videoDims.width}
                    videoHeight={videoDims.height}
                    statusLabel={
                      scanCount >= CONFIG.REGISTRATION_SCANS_MIN
                        ? `${scanCount}/${CONFIG.REGISTRATION_SCANS_MAX} scans captured`
                        : holdProgress > 0
                          ? `Capturing scan ${scanCount + 1}/${CONFIG.REGISTRATION_SCANS_MIN}… ${holdProgress}%`
                          : detection?.found
                            ? autoCaptureEnabled
                              ? `Hold steady — scan ${scanCount + 1} of ${CONFIG.REGISTRATION_SCANS_MIN}`
                              : "Markers locked — tap capture"
                            : "Align drawn box (□ + ◤ TL)"
                    }
                    hasMultipleCameras={hasMultipleCameras}
                    onSwitchCamera={() => void switchCamera()}
                    hasTorch={hasTorch}
                    isTorchOn={isTorchOn}
                    onToggleTorch={() => void toggleTorch()}
                    hasZoom={hasZoom}
                    currentZoom={currentZoom}
                    isAutoZoomEnabled={isAutoZoomEnabled}
                    onToggleAutoZoom={() => setIsAutoZoomEnabled(!isAutoZoomEnabled)}
                    autoCaptureEnabled={autoCaptureEnabled}
                    onToggleAutoCapture={() => setAutoCaptureEnabled((v) => !v)}
                    cornerBadge={`${scanCount}/${CONFIG.REGISTRATION_SCANS_MIN} Scans`}
                  />

                  {(holdProgress > 0 || scanCount > 0) && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-150"
                        style={{
                          width: `${
                            scanCount >= CONFIG.REGISTRATION_SCANS_MIN
                              ? 100
                              : Math.min(
                                  100,
                                  Math.round(
                                    ((scanCount + holdProgress / 100) /
                                      CONFIG.REGISTRATION_SCANS_MIN) *
                                      100,
                                  ),
                                )
                          }%`,
                        }}
                      />
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleManualCapture}
                      disabled={
                        !isActive ||
                        !isVideoReady ||
                        !isWorkerReady ||
                        isCapturingManual ||
                        scanCount >= CONFIG.REGISTRATION_SCANS_MAX
                      }
                      className="theme-motion flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft disabled:opacity-50 active:scale-[0.98]"
                    >
                      <Camera className="size-4" aria-hidden />
                      <span>
                        {isCapturingManual
                          ? "Capturing…"
                          : scanCount >= CONFIG.REGISTRATION_SCANS_MAX
                            ? `Max ${CONFIG.REGISTRATION_SCANS_MAX} Scans`
                            : `Capture Scan (#${scanCount + 1})`}
                      </span>
                    </button>

                    <label className="theme-motion flex min-h-12 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80">
                      <Upload className="size-4 text-primary" aria-hidden />
                      <span>Photo</span>
                      <input type="file" accept="image/*" hidden onChange={handleFileUpload} />
                    </label>
                  </div>
                </div>
              )}

              <DropConsensusStrip
                scannedVariants={scannedVariants}
                averagedBitmap={averagedBitmap}
                consensusScorePct={consensusScorePct}
                consistencyError={consistencyError}
                complexityError={complexityError}
                duplicateError={duplicateError}
                error={error}
                isConsensusReady={isConsensusReady}
                onRemoveVariant={handleRemoveVariant}
                onApproveConsensus={handleProceedConsensus}
              />
            </>
          )}

          {stage === "capture" && creationMode === "quick" && (
            <div className="surface-card space-y-4 p-5">
              <div className="space-y-1">
                <h2 className="font-display text-base font-bold text-foreground">
                  Quick QR / Link Spark
                </h2>
                <p className="text-xs text-muted-foreground">
                  No pen or paper handy? Write a short opener to get a screen QR and shareable link
                  backed by a 48h pending chat.
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="quick-spark-message" className="block text-xs font-bold text-foreground">
                  Secret Note
                </label>
                <textarea
                  id="quick-spark-message"
                  rows={3}
                  maxLength={200}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="You had the coolest jacket at the coffee bar — say hi if you want!"
                  className="w-full resize-none rounded-2xl border border-border bg-background p-3 text-sm text-foreground outline-none focus:border-ring placeholder:text-muted-foreground/60"
                />
                <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>Auto-burns after 48h</span>
                  <span>{message.length}/200</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-muted-foreground">
                  Who can join
                </span>
                <div className="flex gap-2">
                  {[1, 3, 10].map((lim) => (
                    <button
                      key={lim}
                      type="button"
                      onClick={() => setClaimLimit(lim)}
                      className={cn(
                        "theme-motion min-h-10 flex-1 rounded-xl border text-xs font-bold",
                        claimLimit === lim
                          ? "border-primary bg-primary text-primary-foreground shadow-soft"
                          : "border-border bg-secondary text-secondary-foreground hover:bg-secondary/80",
                      )}
                    >
                      {lim === 1 ? "1 person" : `${lim} people`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border border-border bg-secondary/40 p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <div>
                      <p className="text-xs font-bold text-foreground">Location Lock (Optional)</p>
                      <p className="text-[11px] leading-snug text-muted-foreground">
                        Require scanners to be physically nearby to unlock this Spark.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleTogglePinLocation}
                    role="switch"
                    aria-checked={pinLocation}
                    className={cn(
                      "theme-motion min-h-8 shrink-0 rounded-xl border px-3 text-xs font-bold",
                      pinLocation
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {pinLocation ? "On" : "Off"}
                  </button>
                </div>

                {pinLocation && (
                  <div className="space-y-2.5 border-t border-border/80 pt-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      {geoStatus === "locating" && (
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                          <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden />
                          <span>Pinning current GPS spot…</span>
                        </span>
                      )}
                      {geoStatus === "ready" && geoCoords && (
                        <span className="inline-flex items-center gap-1.5 font-mono text-emerald-500 dark:text-emerald-400">
                          <CheckCircle2 className="size-3.5" aria-hidden />
                          <span>
                            Pinned ({geoCoords.lat.toFixed(4)}, {geoCoords.lng.toFixed(4)})
                          </span>
                        </span>
                      )}
                      {geoStatus === "error" && (
                        <span className="text-destructive">{geoError || "GPS unavailable."}</span>
                      )}
                      <button
                        type="button"
                        onClick={() => void requestLocation()}
                        disabled={geoStatus === "locating"}
                        className="shrink-0 font-semibold text-primary hover:underline disabled:opacity-50"
                      >
                        Refresh GPS
                      </button>
                    </div>

                    <div className="flex gap-1.5">
                      {[100, 300, 1000].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRadiusM(r)}
                          className={cn(
                            "theme-motion min-h-8 flex-1 rounded-xl border text-[11px] font-semibold",
                            radiusM === r
                              ? "border-primary/60 bg-primary/15 text-primary"
                              : "border-border bg-card text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {r >= 1000 ? `${r / 1000} km` : `${r} m`}
                        </button>
                      ))}
                    </div>

                    <input
                      type="text"
                      maxLength={60}
                      value={locationLabel}
                      onChange={(e) => setLocationLabel(e.target.value)}
                      placeholder="Spot hint (optional, e.g. patio)"
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-ring placeholder:text-muted-foreground/60"
                    />
                  </div>
                )}
              </div>

              {error && (
                <div className="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive">
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={handleFinalDrop}
                disabled={busy || !message.trim() || (pinLocation && !geoCoords)}
                className="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-lift disabled:opacity-50 active:scale-[0.98]"
              >
                <span>{busy ? "Creating Spark…" : "Create QR Spark"}</span>
                <ArrowRight className="size-4" aria-hidden />
              </button>
            </div>
          )}

          {stage === "verify" && (
            <DropVerifyForm
              scanCount={scanCount}
              averagedBitmap={averagedBitmap}
              scannedVariants={scannedVariants}
              consensusScorePct={consensusScorePct}
              inkRatioPct={inkRatioPct}
              message={message}
              onMessageChange={setMessage}
              claimLimit={claimLimit}
              onClaimLimitChange={setClaimLimit}
              pinLocation={pinLocation}
              onTogglePinLocation={handleTogglePinLocation}
              radiusM={radiusM}
              onRadiusChange={setRadiusM}
              locationLabel={locationLabel}
              onLocationLabelChange={setLocationLabel}
              geoStatus={geoStatus}
              geoCoords={geoCoords}
              geoError={geoError}
              onRefreshGeo={() => void requestLocation()}
              busy={busy}
              error={error}
              onAddScan={() => {
                setError(null);
                setIsCameraOpen(true);
                setStage("capture");
              }}
              onRetake={() => {
                handleRetakeAll();
                setIsCameraOpen(true);
                setStage("capture");
              }}
              onSubmit={handleFinalDrop}
            />
          )}

          {stage === "confirmed" && createdDrop && (
            <DropConfirmedView
              shortId={createdDrop.shortId}
              hex={createdDrop.hex}
              message={createdDrop.message}
              pinLocation={pinLocation}
              hasCoords={Boolean(geoCoords)}
              radiusM={radiusM}
              locationLabel={locationLabel}
              chatId={createdDrop.chatId}
              onOpenChat={() =>
                createdDrop.chatId
                  ? navigate({ to: "/chat/$chatId", params: { chatId: createdDrop.chatId } })
                  : navigate({ to: "/chats" })
              }
              onTestScan={() => navigate({ to: "/scan" })}
              onResetNew={() => {
                setMessage("");
                setLocationLabel("");
                setPinLocation(false);
                setCreatedDrop(null);
                handleRetakeAll();
                setIsCameraOpen(false);
                setStage("capture");
              }}
            />
          )}
        </div>

        <aside className="space-y-4 lg:col-span-5">
          {creationMode === "paper" && <MarkerGuide defaultExpanded={false} />}

          <div className="surface-card space-y-2 p-4 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">All Sparks live in Chats</p>
            <p className="leading-relaxed">
              Every Spark you create opens a pending chat in{" "}
              <Link to="/chats" className="font-semibold text-primary hover:underline">
                Chats
              </Link>
              , or check into a venue lounge via{" "}
              <Link
                to="/spaces"
                className="font-semibold text-primary hover:underline"
              >
                Spaces &amp; Host Mode
              </Link>
              .
            </p>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
