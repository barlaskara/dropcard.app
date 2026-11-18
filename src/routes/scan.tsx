import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { HelpCircle, QrCode, Upload } from "lucide-react";
import { toast } from "sonner";
import { useCamera } from "@/hooks/useCamera";
import { getCurrentCoords } from "@/hooks/useGeolocation";
import { useVisionWorker } from "@/hooks/useVisionWorker";
import { useVisionLoop } from "@/hooks/useVisionLoop";
import { useWakeLock } from "@/hooks/useWakeLock";
import { matchDrawCode, claimQrNote } from "@/lib/sparks.functions";
import { getAnonToken } from "@/lib/anon";
import { decodeQrFromImageData, decodeQrFromVideo, parseScannedQrPayload, type ScannedQrTarget } from "@/lib/qr/decodeQr";
import { AppShell } from "@/components/matchbox/AppShell";
import { DrawCodeScannerView } from "@/components/drawcode/DrawCodeScannerView";
import { MarkerGuide } from "@/components/drawcode/MarkerGuide";
import {
  ScanLocationGateCard,
  ScanMatchedCard,
  ScanNoMatchCard,
  type LocationGateInfo,
  type MatchedCandidate,
} from "@/components/drawcode/ScanResultCards";
import {
  bytesToHex,
  packBitmap,
  playMatchSound,
  triggerHaptic,
  HAPTIC_PATTERNS,
  type MarkerDetectionResult,
} from "@/lib/drawcode";
import { loadImageFileAsImageData } from "@/lib/drawcode/imageFile";

export const Route = createFileRoute("/scan")({
  head: () => ({
    meta: [
      { title: "Scan Slip or QR — Matchbox" },
      {
        name: "description",
        content:
          "Scan a hand-drawn Paper Slip (4 corner markers ○ + 3 ●) or any Matchbox QR code in one viewfinder.",
      },
      { property: "og:title", content: "Scan Slip or QR — Matchbox" },
      {
        property: "og:description",
        content: "Scan paper doodles, venue QRs, or contact codes — anonymously and instantly.",
      },
    ],
  }),
  component: ScanPage,
});

type ScanStatus = "scanning" | "location_gate" | "matched" | "no_match";

function ScanPage() {
  const navigate = useNavigate();
  const matchRemote = useServerFn(matchDrawCode);
  const claimRemote = useServerFn(claimQrNote);

  const {
    videoRef,
    attachVideoRef,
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

  const [scanStatus, setScanStatus] = useState<ScanStatus>("scanning");
  const [detection, setDetection] = useState<MarkerDetectionResult | null>(null);
  const [isBurstActive, setIsBurstActive] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [fileScanError, setFileScanError] = useState<string | null>(null);
  const [matchedCandidate, setMatchedCandidate] = useState<MatchedCandidate | null>(null);
  const [locationGate, setLocationGate] = useState<LocationGateInfo | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [isVerifyingGeo, setIsVerifyingGeo] = useState(false);
  const [claimingThread, setClaimingThread] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  const noMatchFramesRef = useRef<number>(0);
  const isBurstInProgressRef = useRef<boolean>(false);
  const isRemoteCheckingRef = useRef<boolean>(false);
  const lastRemoteCheckAtRef = useRef<number>(0);
  const lastQrScanAtRef = useRef<number>(0);
  const handledQrRef = useRef<boolean>(false);
  const userCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastQueryHexRef = useRef<{ hex: string; orientationUncertain: boolean } | null>(null);
  const wasLockedRef = useRef<boolean>(false);
  const burstCooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    initWorker();
    return () => {
      mountedRef.current = false;
      if (burstCooldownTimerRef.current !== null) {
        clearTimeout(burstCooldownTimerRef.current);
        burstCooldownTimerRef.current = null;
      }
    };
  }, [initWorker]);

  useEffect(() => {
    if (scanStatus === "scanning") {
      handledQrRef.current = false;
      void startCamera();
      void requestLock();
    } else {
      stopCamera();
      void releaseLock();
      wasLockedRef.current = false;
      setIsBurstActive(false);
    }
    return () => {
      stopCamera();
      void releaseLock();
    };
  }, [scanStatus, startCamera, stopCamera, requestLock, releaseLock]);

  const routeToQrTarget = useCallback(
    (target: ScannedQrTarget) => {
      if (handledQrRef.current) return;
      handledQrRef.current = true;
      try {
        triggerHaptic(HAPTIC_PATTERNS.MATCH_SUCCESS);
        playMatchSound();
      } catch {
        // ignore audio/haptic errors
      }
      stopCamera();
      void releaseLock();

      if (target.kind === "join") {
        toast.success("Space QR detected");
        void navigate({
          to: "/join/$poolId",
          params: { poolId: target.poolId },
          search: target.search,
        });
      } else if (target.kind === "note") {
        toast.success("Matchbox QR detected");
        void navigate({ to: "/n/$shortId", params: { shortId: target.shortId } });
      } else if (target.kind === "pair") {
        toast.success("Device pairing QR detected");
        void navigate({ to: "/pair/$code", params: { code: target.code } });
      }
    },
    [navigate, releaseLock, stopCamera],
  );

  const tryRemoteMatch = useCallback(
    async (
      queryBitmap: Uint8Array,
      orientationUncertain: boolean,
      force = false,
    ): Promise<boolean> => {
      const now = Date.now();
      if (isRemoteCheckingRef.current) return false;
      if (!force && now - lastRemoteCheckAtRef.current < 700) return false;

      isRemoteCheckingRef.current = true;
      lastRemoteCheckAtRef.current = now;

      try {
        const queryHex = bytesToHex(packBitmap(queryBitmap, 64));
        lastQueryHexRef.current = { hex: queryHex, orientationUncertain };

        const coords = userCoordsRef.current;
        const res = await matchRemote({
          data: {
            queryHex,
            orientationUncertain,
            lat: coords?.lat ?? null,
            lng: coords?.lng ?? null,
            anonToken: getAnonToken(),
          },
        });

        if (!mountedRef.current || scanStatus !== "scanning") return false;
        if (!res.matched) return false;

        try {
          triggerHaptic(HAPTIC_PATTERNS.MATCH_SUCCESS);
          playMatchSound();
        } catch {
          // ignore
        }
        stopCamera();

        if (res.status === "unlocked") {
          setMatchedCandidate({
            codeId: res.shortId,
            title: res.title,
            message: res.message,
            score: res.score,
            rotation: res.rotation,
            bitmap: queryBitmap,
            location: res.radiusM
              ? {
                  radiusM: res.radiusM,
                  distanceM: res.distanceM ?? null,
                  locationLabel: res.locationLabel ?? null,
                }
              : undefined,
          });
          setScanStatus("matched");
          return true;
        }

        const dist = "distanceM" in res ? res.distanceM : null;
        setMatchedCandidate({
          codeId: res.shortId,
          title: res.title,
          score: res.score,
          rotation: res.rotation,
          bitmap: queryBitmap,
          location: {
            radiusM: res.radiusM,
            distanceM: dist,
            locationLabel: res.locationLabel ?? null,
          },
        });
        setLocationGate({
          reason: res.status,
          radiusM: res.radiusM,
          distanceM: dist,
          locationLabel: res.locationLabel ?? null,
        });
        setScanStatus("location_gate");
        return true;
      } catch {
        return false;
      } finally {
        isRemoteCheckingRef.current = false;
      }
    },
    [matchRemote, scanStatus, stopCamera],
  );

  const evaluateQueryBitmap = useCallback(
    async (
      queryBitmap: Uint8Array,
      orientationUncertain = false,
      isLuckyBurst = false,
      triggerRemoteIfMiss = true,
    ): Promise<boolean> => {
      if (triggerRemoteIfMiss) {
        const remoteMatched = await tryRemoteMatch(
          queryBitmap,
          orientationUncertain,
          isLuckyBurst,
        );
        if (remoteMatched) return true;
      }

      noMatchFramesRef.current++;
      if (noMatchFramesRef.current >= 14) {
        triggerHaptic(HAPTIC_PATTERNS.NO_MATCH);
        setScanStatus("no_match");
        stopCamera();
      }
      return false;
    },
    [stopCamera, tryRemoteMatch],
  );

  const { videoDims } = useVisionLoop({
    enabled: isActive && scanStatus === "scanning",
    isVideoReady,
    isWorkerReady,
    videoRef,
    grabFrame,
    intervalMs: 1000 / 12,
    shouldSkipFrame: () => isBurstInProgressRef.current || handledQrRef.current,
    onFrame: async (frame, { dims, isStale }) => {
      // 1) Fast dual-mode check: check live video for standard Matchbox QR codes (~4fps)
      const now = Date.now();
      if (videoRef.current && now - lastQrScanAtRef.current >= 240) {
        lastQrScanAtRef.current = now;
        const qrRaw = decodeQrFromVideo(videoRef.current);
        if (qrRaw) {
          const target = parseScannedQrPayload(qrRaw);
          if (target) {
            try {
              if ("close" in frame && typeof frame.close === "function") {
                frame.close();
              }
            } catch {
              // ignore
            }
            routeToQrTarget(target);
            return;
          }
        }
      }

      // 2) Hand-drawn 4-marker Paper DrawCode detection
      const res = await processFrame(frame, true, true, 64);
      if (isStale() || scanStatus !== "scanning" || handledQrRef.current || !res) return;

      setDetection(res.detection);
      void adjustAutoZoom(
        res.detection?.corners || null,
        dims.width || 640,
        dims.height || 480,
      );

      if (res.detection.found) {
        if (!wasLockedRef.current) {
          wasLockedRef.current = true;
          triggerHaptic(HAPTIC_PATTERNS.LOCK_ACQUIRED);
        }
      } else {
        wasLockedRef.current = false;
      }

      let matchedNow = false;
      if (res.detection.found && res.normalization?.success && res.normalization.bitmap) {
        matchedNow = await evaluateQueryBitmap(
          res.normalization.bitmap,
          res.detection.orientationUncertain,
        );
      }

      if (
        !matchedNow &&
        scanStatus === "scanning" &&
        !handledQrRef.current &&
        (res.detection.found || (res.detection.candidatesCount ?? 0) >= 3) &&
        !isBurstInProgressRef.current
      ) {
        isBurstInProgressRef.current = true;
        setIsBurstActive(true);
        triggerHaptic(HAPTIC_PATTERNS.BURST_CAPTURE);

        try {
          const burstBitmaps = await grabBurstFrames(3, 40);
          if (isStale() || scanStatus !== "scanning" || !mountedRef.current || handledQrRef.current) {
            for (const b of burstBitmaps) {
              try {
                b.close();
              } catch {
                // ignore
              }
            }
            return;
          }

          if (burstBitmaps.length > 0) {
            const burstRes = await processBurstSnapshots(burstBitmaps, true, 64);
            if (
              !isStale() &&
              scanStatus === "scanning" &&
              mountedRef.current &&
              burstRes.success &&
              burstRes.bestResult?.bitmap
            ) {
              await evaluateQueryBitmap(
                burstRes.bestResult.bitmap,
                Boolean(burstRes.orientationUncertain || res.detection.orientationUncertain),
                true,
              );
            }
          }
        } catch (burstErr) {
          console.warn("Burst scan error:", burstErr);
        } finally {
          if (mountedRef.current) {
            setIsBurstActive(false);
          }
          if (burstCooldownTimerRef.current !== null) {
            clearTimeout(burstCooldownTimerRef.current);
          }
          burstCooldownTimerRef.current = setTimeout(() => {
            isBurstInProgressRef.current = false;
            burstCooldownTimerRef.current = null;
          }, 300);
        }
      }
    },
  });

  const handleResetScan = () => {
    handledQrRef.current = false;
    setMatchedCandidate(null);
    setLocationGate(null);
    setGeoError(null);
    setClaimError(null);
    setFileScanError(null);
    setDetection(null);
    noMatchFramesRef.current = 0;
    wasLockedRef.current = false;
    isBurstInProgressRef.current = false;
    isRemoteCheckingRef.current = false;
    setIsBurstActive(false);
    setScanStatus("scanning");
  };

  const handleVerifyLocation = async () => {
    if (!matchedCandidate || !lastQueryHexRef.current) return;

    setIsVerifyingGeo(true);
    setGeoError(null);

    try {
      const coords = await getCurrentCoords({ maximumAge: 15000 });
      userCoordsRef.current = coords;

      const res = await matchRemote({
        data: {
          queryHex: lastQueryHexRef.current.hex,
          orientationUncertain: lastQueryHexRef.current.orientationUncertain,
          lat: coords.lat,
          lng: coords.lng,
          anonToken: getAnonToken(),
        },
      });
      if (!res.matched) {
        setScanStatus("no_match");
        return;
      }
      if (res.status === "unlocked") {
        setMatchedCandidate({
          ...matchedCandidate,
          message: res.message,
          location: res.radiusM
            ? {
                radiusM: res.radiusM,
                distanceM: res.distanceM ?? null,
                locationLabel: res.locationLabel ?? null,
              }
            : matchedCandidate.location,
        });
        setLocationGate(null);
        setScanStatus("matched");
        return;
      }
      const dist = "distanceM" in res ? res.distanceM : null;
      setLocationGate({
        reason: res.status,
        radiusM: res.radiusM,
        distanceM: dist,
        locationLabel: res.locationLabel ?? null,
      });
    } catch (err: unknown) {
      setGeoError(err instanceof Error ? err.message : "Could not verify GPS location.");
    } finally {
      setIsVerifyingGeo(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileScanError(null);
    try {
      const { imageData } = await loadImageFileAsImageData(file);

      // 1) Try standard QR code first on uploaded image
      const qrRaw = decodeQrFromImageData(imageData);
      if (qrRaw) {
        const target = parseScannedQrPayload(qrRaw);
        if (target) {
          routeToQrTarget(target);
          return;
        }
      }

      // 2) Fall back to Paper DrawCode markers
      const res = await processFrame(imageData, true, false, 64);
      if (res?.detection?.found && res.normalization?.success && res.normalization.bitmap) {
        setDetection(res.detection);
        const matched = await evaluateQueryBitmap(
          res.normalization.bitmap,
          res.detection.orientationUncertain,
          true,
          true,
        );
        if (!matched) {
          setScanStatus("no_match");
        }
      } else {
        setFileScanError(
          "No Matchbox QR or 4-corner paper slip markers (○ or ■ top-left + 3 solid dots ●) detected in this image.",
        );
      }
    } catch (err: unknown) {
      setFileScanError(err instanceof Error ? err.message : "Failed to process image file");
    } finally {
      e.target.value = "";
    }
  };

  const handleOpenAnonymousThread = async () => {
    if (!matchedCandidate || claimingThread) return;
    setClaimError(null);
    setClaimingThread(true);

    try {
      const coords = userCoordsRef.current;
      const res = await claimRemote({
        data: {
          shortId: matchedCandidate.codeId,
          anonToken: getAnonToken(),
          lat: coords?.lat ?? null,
          lng: coords?.lng ?? null,
        },
      });
      if (res?.chatId) {
        void navigate({ to: "/chat/$chatId", params: { chatId: res.chatId } });
        return;
      }
      void navigate({ to: "/chats" });
    } catch (serverErr: unknown) {
      setClaimError(
        serverErr instanceof Error ? serverErr.message : "Could not claim this spark.",
      );
    } finally {
      setClaimingThread(false);
    }
  };

  return (
    <AppShell
      title="Scan Slip or QR"
      subtitle="Point at a Paper Slip or any Matchbox QR code"
      right={
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className={`theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium ${
            showGuide
              ? "border-primary/40 bg-primary/15 text-primary"
              : "border-border bg-secondary text-secondary-foreground hover:bg-secondary/80"
          }`}
          title="Paper Slip Guide"
        >
          <HelpCircle className="size-3.5" aria-hidden />
          <span>Guide</span>
        </button>
      }
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        <div className="space-y-3 lg:col-span-7">
          {scanStatus === "scanning" && (
            <>
              <DrawCodeScannerView
                attachVideoRef={attachVideoRef}
                isActive={isActive}
                isLoading={isCameraLoading}
                isVideoReady={isVideoReady}
                cameraError={Boolean(cameraError)}
                cameraErrorMessage={cameraErrorMessage}
                onRetryCamera={() => void startCamera()}
                detection={detection}
                videoWidth={videoDims.width}
                videoHeight={videoDims.height}
                statusLabel={
                  isBurstActive
                    ? "Capturing sharp burst…"
                    : detection?.found
                      ? "Matching against live Sparks…"
                      : "Point at Paper Slip or Matchbox QR"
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
                uploadFallback={
                  <label className="inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground">
                    Upload Photo
                    <input type="file" accept="image/*" hidden onChange={handleUploadFile} />
                  </label>
                }
              />

              <label className="theme-motion flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-border bg-card text-xs font-semibold text-foreground hover:bg-secondary">
                <Upload className="size-4 text-primary" aria-hidden />
                <span>Upload Photo of Slip or QR</span>
                <input type="file" accept="image/*" hidden onChange={handleUploadFile} />
              </label>

              <div className="surface-card flex items-center justify-between gap-3 p-3.5 text-xs text-muted-foreground">
                <span>Reads paper slips, quick Sparks, contact QRs, and venue posters.</span>
                <Link to="/" className="shrink-0 font-semibold text-primary hover:underline">
                  Drop one →
                </Link>
              </div>

              {fileScanError && (
                <div className="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive">
                  {fileScanError}
                </div>
              )}
            </>
          )}

          {scanStatus === "location_gate" && matchedCandidate && locationGate && (
            <ScanLocationGateCard
              candidate={matchedCandidate}
              gate={locationGate}
              verifying={isVerifyingGeo}
              geoError={geoError}
              onVerifyLocation={handleVerifyLocation}
              onReset={handleResetScan}
            />
          )}

          {scanStatus === "matched" && matchedCandidate && (
            <ScanMatchedCard
              candidate={matchedCandidate}
              claiming={claimingThread}
              claimError={claimError}
              onOpenThread={handleOpenAnonymousThread}
              onReset={handleResetScan}
            />
          )}

          {scanStatus === "no_match" && <ScanNoMatchCard onReset={handleResetScan} />}
        </div>

        <aside className="space-y-4 lg:col-span-5">
          {showGuide && <MarkerGuide defaultExpanded={true} />}

          <div className="surface-card space-y-2.5 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <QrCode className="size-4 text-primary" aria-hidden />
              <span>Joining a Café or Uni pool manually?</span>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Scan any venue table QR right above, or browse &amp; type a space code in Spaces.
            </p>
            <Link
              to="/spaces"
              className="theme-motion inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
            >
              Open Spaces &amp; Enter Code
            </Link>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
