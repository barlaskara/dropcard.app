<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from "vue";
import {
  ArrowRight,
  Camera,
  HelpCircle,
  PenTool,
  QrCode,
  RotateCcw,
  ScanLine,
  Upload,
  WifiOff,
} from "lucide-vue-next";
import AppShell from "~/components/matchbox/AppShell.vue";
import LocationLockCard from "~/components/matchbox/LocationLockCard.vue";
import MarkerGuide from "~/components/drawcode/MarkerGuide.vue";
import DrawCodeScannerView from "~/components/drawcode/DrawCodeScannerView.vue";
import DropConsensusStrip from "~/components/drawcode/DropConsensusStrip.vue";
import DropVerifyForm from "~/components/drawcode/DropVerifyForm.vue";
import DropGuideBanner from "~/components/drawcode/DropGuideBanner.vue";
import DropConfirmedView from "~/components/drawcode/DropConfirmedView.vue";
import { apiGet, apiPost } from "~/utils/api";
import { getAnonToken } from "~/utils/anon";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { useCamera } from "~/composables/useCamera";
import { useGeolocation, type GeoCoords } from "~/composables/useGeolocation";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { useVisionWorker } from "~/composables/useVisionWorker";
import { useVisionLoop } from "~/composables/useVisionLoop";
import { useWakeLock } from "~/composables/useWakeLock";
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
} from "~~/shared/drawcode";
import { loadImageFileAsImageData } from "~~/shared/drawcode/imageFile";
import { cn } from "~~/shared/utils";

useSeoMeta({
  title: "Drop a Note — Dropnote",
  description:
    "Hand-draw a Paper Slip (default) or create a Quick QR Note to open an anonymous 48h chat with Swiss-grade privacy on dropnote.ch.",
});

type CreationMode = "paper" | "quick";
type Stage = "capture" | "verify" | "confirmed";

const isOnline = useOnlineStatus();
const creationMode = ref<CreationMode>("paper");
const stage = ref<Stage>("capture");
const message = ref("");
const claimLimit = ref(1);
const busy = ref(false);
const error = ref<string | null>(null);

const scannedVariants = ref<Uint8Array[]>([]);
const averagedBitmap = ref<Uint8Array | null>(null);
const consensusScorePct = ref<number | null>(null);
const doodleHex = ref("");
const doodleVariantsHex = ref<string[]>([]);
const inkRatioPct = ref(0);

const isCameraOpen = ref(false);
const showGuideBanner = ref(true);

const consistencyError = ref<string | null>(null);
const complexityError = ref<string | null>(null);
const duplicateError = ref<string | null>(null);

const pinLocation = ref(false);
const radiusM = ref(300);
const locationLabel = ref("");

const {
  status: geoStatus,
  coords: geoCoords,
  source: geoSource,
  error: geoError,
  requestLocation,
  setManualLocation,
  clearLocation,
} = useGeolocation();

const autoCaptureEnabled = ref(true);
const isFlashActive = ref(false);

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

const detection = ref<MarkerDetectionResult | null>(null);
const holdProgress = ref(0);
const isCapturingManual = ref(false);

let steadyFrames = 0;
let wasLocked = false;
let lastCentroid: { x: number; y: number } | null = null;
let lastCaptureTime = 0;
let isCapturing = false;
let isAutoCapturing = false;
let mounted = true;

const createdDrop = ref<{
  shortId: string;
  message: string;
  hex: string;
  chatId?: string | null;
} | null>(null);

onMounted(() => {
  mounted = true;
  initWorker();
  try {
    if (localStorage.getItem("matchbox.drop.guide.hidden") === "1") {
      showGuideBanner.value = false;
    }
  } catch {
    // ignore
  }
});

onUnmounted(() => {
  mounted = false;
  stopCamera();
  void releaseLock();
});

function handleHideGuideBanner() {
  showGuideBanner.value = false;
  try {
    localStorage.setItem("matchbox.drop.guide.hidden", "1");
  } catch {
    // ignore
  }
}

const markerGuideRef = ref<{ expand: () => void } | null>(null);

function handleShowGuideBanner() {
  showGuideBanner.value = true;
  try {
    localStorage.removeItem("matchbox.drop.guide.hidden");
  } catch {
    // ignore
  }
}

function handleOpenGuideline() {
  error.value = null;
  creationMode.value = "paper";
  handleShowGuideBanner();
  void nextTick(() => {
    markerGuideRef.value?.expand();
    document.getElementById("paper-slip-guide")?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  });
}

watch([creationMode, stage, isCameraOpen], ([mode, st, camOpen]) => {
  if (mode === "paper" && st === "capture" && camOpen) {
    void startCamera();
    void requestLock();
  } else {
    stopCamera();
    void releaseLock();
    holdProgress.value = 0;
    steadyFrames = 0;
    wasLocked = false;
    lastCentroid = null;
    detection.value = null;
  }
});

async function handleRequestGps() {
  const next = await requestLocation();
  if (!next || !mounted) return;
  error.value = null;
  try {
    const rev = await apiGet<{ label: string | null }>("/api/location/reverse", {
      lat: next.lat,
      lng: next.lng,
    });
    if (mounted && rev.label && !locationLabel.value.trim()) {
      locationLabel.value = rev.label;
    }
  } catch {
    // best-effort
  }
}

function handleSelectOsmLocation(coords: GeoCoords, label: string) {
  setManualLocation(coords);
  locationLabel.value = label;
  error.value = null;
}

function handleTogglePinLocation() {
  const next = !pinLocation.value;
  pinLocation.value = next;
  if (next && !geoCoords.value) {
    void handleRequestGps();
  }
}

function validateScans(variants: Uint8Array[]) {
  consistencyError.value = null;
  complexityError.value = null;
  duplicateError.value = null;
  error.value = null;

  // Build consensus: a pixel is kept only if it appears in >= 60% of scans.
  // Stricter than the previous 50% — eliminates isolated noise strokes that appear
  // in only one or two captures (lint, motion jitter, reflection artifacts).
  const averaged = averageBitmaps(variants, 0.50, 64);
  averagedBitmap.value = averaged;

  let minScore = 1;
  for (let i = 0; i < variants.length; i++) {
    const sim = computeSimilarity(variants[i]!, averaged, true);
    if (sim.score < minScore) {
      minScore = sim.score;
    }
    if (sim.score < CONFIG.CONSISTENCY_THRESHOLD) {
      consensusScorePct.value = Math.round(minScore * 100);
      consistencyError.value = `Scan #${i + 1} scored ${(sim.score * 100).toFixed(1)}% against consensus (minimum ${(
        CONFIG.CONSISTENCY_THRESHOLD * 100
      ).toFixed(0)}% required). Remove it or add another scan (up to ${CONFIG.REGISTRATION_SCANS_MAX}).`;
      return { valid: false, averaged, minScore, inkRatio: 0 };
    }
  }

  consensusScorePct.value = Math.round(minScore * 100);

  const comp = checkComplexity(averaged, 64);
  if (!comp.valid) {
    complexityError.value = comp.error || "Drawing has too little or too much ink.";
    return { valid: false, averaged, minScore, inkRatio: comp.inkRatio };
  }

  return { valid: true, averaged, minScore, inkRatio: comp.inkRatio };
}

function approveConsensus(variants: Uint8Array[], averaged: Uint8Array, inkRatio: number) {
  const packedConsensus = packBitmap(averaged, 64);
  const packedVariants = variants.map((v) => bytesToHex(packBitmap(v, 64)));

  doodleHex.value = bytesToHex(packedConsensus);
  doodleVariantsHex.value = packedVariants;
  inkRatioPct.value = Math.round(inkRatio * 100);

  try {
    playCaptureSound();
    triggerHaptic(HAPTIC_PATTERNS.REGISTRATION_COMPLETE);
  } catch {
    // ignore
  }

  isCameraOpen.value = false;
  stopCamera();
  stage.value = "verify";
}

function recordCapturedVariant(newBitmap: Uint8Array): boolean {
  const prev = scannedVariants.value;
  if (prev.length >= CONFIG.REGISTRATION_SCANS_MAX) return false;

  const nextVariants = [...prev, newBitmap];
  scannedVariants.value = nextVariants;

  isFlashActive.value = true;
  setTimeout(() => {
    if (mounted) isFlashActive.value = false;
  }, 180);

  try {
    playCaptureSound();
    triggerHaptic(HAPTIC_PATTERNS.CAPTURE_FRAME);
  } catch {
    // ignore
  }

  if (nextVariants.length >= CONFIG.REGISTRATION_SCANS_MIN) {
    const res = validateScans(nextVariants);
    if (res.valid) {
      approveConsensus(nextVariants, res.averaged, res.inkRatio);
      return true;
    }
  }
  return false;
}

function handleRetakeAll() {
  scannedVariants.value = [];
  averagedBitmap.value = null;
  consensusScorePct.value = null;
  doodleHex.value = "";
  doodleVariantsHex.value = [];
  consistencyError.value = null;
  complexityError.value = null;
  duplicateError.value = null;
  error.value = null;
  holdProgress.value = 0;
  steadyFrames = 0;
  lastCentroid = null;
}

function handleRemoveVariant(indexToRemove: number) {
  lastCaptureTime = Date.now();
  const next = scannedVariants.value.filter((_, idx) => idx !== indexToRemove);
  scannedVariants.value = next;

  if (next.length >= CONFIG.REGISTRATION_SCANS_MIN) {
    validateScans(next);
  } else {
    averagedBitmap.value = null;
    consensusScorePct.value = null;
    consistencyError.value = null;
    complexityError.value = null;
    duplicateError.value = null;
  }
}

function handleProceedConsensus() {
  const variants = scannedVariants.value;
  if (variants.length < CONFIG.REGISTRATION_SCANS_MIN) return;
  const res = validateScans(variants);
  if (res.valid) {
    approveConsensus(variants, res.averaged, res.inkRatio);
  }
}

async function captureSingleDetection(): Promise<boolean> {
  if (isCapturing || scannedVariants.value.length >= CONFIG.REGISTRATION_SCANS_MAX) {
    return false;
  }

  isCapturing = true;
  isCapturingManual.value = true;
  error.value = null;

  try {
    triggerHaptic(HAPTIC_PATTERNS.BURST_CAPTURE);
    const burstFrames = await grabBurstFrames(3, 35);
    if (!mounted || stage.value !== "capture") {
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
      if (!mounted || stage.value !== "capture") return false;

      if (burstRes.success && burstRes.bestResult?.bitmap) {
        return recordCapturedVariant(burstRes.bestResult.bitmap);
      }
    }

    const frame = await grabFrame();
    if (!frame || !mounted || stage.value !== "capture") {
      if (frame && "close" in frame) frame.close();
      error.value = "Camera frame not ready yet. Hold steady and try again.";
      return false;
    }

    const normRes = await processFrame(frame, true, true, 64);
    if (!mounted || stage.value !== "capture") return false;

    if (normRes?.detection?.found && normRes.normalization?.success && normRes.normalization.bitmap) {
      return recordCapturedVariant(normRes.normalization.bitmap);
    }

    error.value =
      normRes?.normalization?.error ||
      normRes?.detection?.overlay?.statusText ||
      "Could not lock onto the 4 corner markers (○ + 3 ●). Keep all 4 corners visible inside the viewfinder.";
    return false;
  } catch (err: unknown) {
    if (mounted) {
      error.value = sanitizeErrorMessage(err, "Capture failed. Hold camera steadier.");
    }
    return false;
  } finally {
    isCapturing = false;
    steadyFrames = 0;
    if (mounted) {
      isCapturingManual.value = false;
      holdProgress.value = 0;
    }
  }
}

const visionEnabled = computed(
  () => creationMode.value === "paper" && isActive.value && stage.value === "capture",
);

const { videoDims } = useVisionLoop({
  enabled: visionEnabled,
  isVideoReady,
  isWorkerReady,
  videoRef,
  grabFrame,
  intervalMs: 100,
  shouldSkipFrame: () => isCapturing || isAutoCapturing,
  onFrame: async (frame, { dims, isStale }) => {
    const res = await processFrame(frame, false, true, 64);
    if (isStale() || stage.value !== "capture" || !res) return;

    detection.value = res.detection;
    void adjustAutoZoom(res.detection?.corners || null, dims.width || 640, dims.height || 480);

    if (res.detection?.found && res.detection.corners) {
      if (!wasLocked) {
        wasLocked = true;
        triggerHaptic(HAPTIC_PATTERNS.LOCK_ACQUIRED);
      }

      const now = Date.now();
      if (
        autoCaptureEnabled.value &&
        !isCapturing &&
        !isAutoCapturing &&
        scannedVariants.value.length < CONFIG.REGISTRATION_SCANS_MIN
      ) {
        const corners = res.detection.corners;
        const cx = (corners[0].x + corners[1].x + corners[2].x + corners[3].x) / 4;
        const cy = (corners[0].y + corners[1].y + corners[2].y + corners[3].y) / 4;

        if (lastCentroid) {
          const delta = Math.hypot(cx - lastCentroid.x, cy - lastCentroid.y);
          steadyFrames = delta < 16 ? steadyFrames + 1 : Math.max(0, steadyFrames - 1);
        } else {
          steadyFrames = 1;
        }
        lastCentroid = { x: cx, y: cy };

        const STEADY_FRAMES_REQUIRED = 3;
        holdProgress.value = Math.min(
          100,
          Math.round((steadyFrames / STEADY_FRAMES_REQUIRED) * 100),
        );

        if (steadyFrames >= STEADY_FRAMES_REQUIRED && now - lastCaptureTime > 750) {
          isAutoCapturing = true;
          steadyFrames = 0;
          holdProgress.value = 0;
          lastCaptureTime = now;

          try {
            await captureSingleDetection();
          } finally {
            isAutoCapturing = false;
          }
        }
      } else {
        holdProgress.value = 0;
      }
    } else {
      wasLocked = false;
      steadyFrames = 0;
      lastCentroid = null;
      holdProgress.value = 0;
    }
  },
});

async function handleManualCapture() {
  if (
    !isActive.value ||
    !isVideoReady.value ||
    !isWorkerReady.value ||
    isCapturing ||
    isAutoCapturing ||
    scannedVariants.value.length >= CONFIG.REGISTRATION_SCANS_MAX
  ) {
    return;
  }
  lastCaptureTime = Date.now();
  await captureSingleDetection();
}

async function handleFileUpload(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  error.value = null;
  consistencyError.value = null;
  complexityError.value = null;
  duplicateError.value = null;

  try {
    const { imageData } = await loadImageFileAsImageData(file);
    const res = await processFrame(imageData, true, false, 64);

    if (res?.detection?.found && res.normalization?.success && res.normalization.bitmap) {
      const normBitmap = res.normalization.bitmap;
      const nextVariants = [...scannedVariants.value, normBitmap];
      const variants =
        nextVariants.length >= CONFIG.REGISTRATION_SCANS_MIN
          ? nextVariants.slice(0, CONFIG.REGISTRATION_SCANS_MAX)
          : [normBitmap, normBitmap, normBitmap];

      scannedVariants.value = variants;

      const check = validateScans(variants);
      if (check.valid) {
        approveConsensus(variants, check.averaged, check.inkRatio);
      }
    } else {
      error.value =
        res?.normalization?.error ||
        "Could not detect 4 corner markers (○ or ■ top-left + 3 solid dots ●) in this photo.";
    }
  } catch (err: unknown) {
    error.value = sanitizeErrorMessage(err, "Failed to process photo.");
  } finally {
    input.value = "";
  }
}

async function handleFinalDrop() {
  if (busy.value) return;
  const trimmed = message.value.trim();
  if (!trimmed) {
    error.value = "Write a short message before creating this Note.";
    return;
  }
  if (!isOnline.value) {
    error.value =
      "You are currently offline. Your draft stays ready on this screen — reconnect to create and share this Note.";
    return;
  }
  if (pinLocation.value && !geoCoords.value) {
    error.value =
      "Pin your GPS location or choose an address from OpenStreetMap, or turn off Location Lock.";
    return;
  }

  busy.value = true;
  error.value = null;

  const activeLat = pinLocation.value && geoCoords.value ? geoCoords.value.lat : undefined;
  const activeLng = pinLocation.value && geoCoords.value ? geoCoords.value.lng : undefined;
  const activeRadius = pinLocation.value && geoCoords.value ? radiusM.value : undefined;
  const activeLocLabel =
    pinLocation.value && locationLabel.value.trim() ? locationLabel.value.trim() : undefined;
  const activeHex = creationMode.value === "paper" ? doodleHex.value : "";
  if (creationMode.value === "paper" && !activeHex) {
    error.value = "Capture your hand-drawn slip first so its bitmap can be saved.";
    busy.value = false;
    return;
  }

  try {
    const token = getAnonToken();
    const row = await apiPost<{
      short_id?: string;
      chatId?: string | null;
      doodle_hex?: string | null;
    }>("/api/sparks/create", {
      message: trimmed,
      claimLimit: claimLimit.value,
      anonToken: token,
      ...(activeHex ? { doodleHex: activeHex } : {}),
      ...(creationMode.value === "paper" && doodleVariantsHex.value.length > 0
        ? { doodleVariantsHex: doodleVariantsHex.value }
        : {}),
      lat: activeLat ?? null,
      lng: activeLng ?? null,
      radiusM: activeRadius ?? null,
      locationLabel: activeLocLabel ?? null,
    });

    const createdShortId = row?.short_id;
    const createdChatId = typeof row?.chatId === "string" ? row.chatId : null;
    const storedHex = typeof row?.doodle_hex === "string" ? row.doodle_hex : activeHex;
    if (!createdShortId) {
      throw new Error("Could not register your Note in the database.");
    }

    createdDrop.value = {
      shortId: createdShortId,
      message: trimmed,
      hex: storedHex,
      chatId: createdChatId,
    };

    stage.value = "confirmed";
  } catch (e: unknown) {
    error.value = sanitizeErrorMessage(e, "Could not create your Note.", {
      offlineMessage:
        "You are currently offline. Your draft stays ready on this screen — reconnect to create and share this Note.",
    });
  } finally {
    busy.value = false;
  }
}

const scanCount = computed(() => scannedVariants.value.length);
const isConsensusReady = computed(
  () =>
    scanCount.value >= CONFIG.REGISTRATION_SCANS_MIN &&
    !consistencyError.value &&
    !complexityError.value &&
    !duplicateError.value,
);

const pageSubtitle = computed(() =>
  stage.value === "confirmed"
    ? "Pending chat opened — ready to scan"
    : stage.value === "verify"
      ? "Review consensus bitmap & attach your note"
      : creationMode.value === "paper"
        ? "Hand-draw a slip for an anonymous 48h chat"
        : "Share a quick QR or link for an anonymous 48h chat",
);

const scannerStatusLabel = computed(() =>
  scanCount.value >= CONFIG.REGISTRATION_SCANS_MIN
    ? `${scanCount.value}/${CONFIG.REGISTRATION_SCANS_MAX} scans captured`
    : holdProgress.value > 0
      ? `Capturing scan ${scanCount.value + 1}/${CONFIG.REGISTRATION_SCANS_MIN}… ${holdProgress.value}%`
      : detection.value?.found
        ? autoCaptureEnabled.value
          ? `Hold steady — scan ${scanCount.value + 1} of ${CONFIG.REGISTRATION_SCANS_MIN}`
          : "Markers locked — tap capture"
        : "Align 4 corner markers (○ + 3 ●)",
);

const progressPct = computed(() =>
  scanCount.value >= CONFIG.REGISTRATION_SCANS_MIN
    ? 100
    : Math.min(
        100,
        Math.round(
          ((scanCount.value + holdProgress.value / 100) / CONFIG.REGISTRATION_SCANS_MIN) * 100,
        ),
      ),
);
</script>

<template>
  <AppShell title="Drop a Note" :subtitle="pageSubtitle">
    <template
      v-if="creationMode === 'paper' && stage === 'capture' && !showGuideBanner"
      #right
    >
      <button
        type="button"
        class="theme-motion inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary px-2.5 text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
        @click="handleShowGuideBanner"
      >
        <HelpCircle class="size-3.5 text-primary" aria-hidden="true" />
        <span>Guide</span>
      </button>
    </template>

    <div
      v-if="isFlashActive"
      class="pointer-events-none fixed inset-0 z-50 bg-emerald-400/30 transition-opacity duration-150"
    />

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      <div class="space-y-4 lg:col-span-7">
        <div
          v-if="!isOnline && stage !== 'confirmed'"
          class="surface-card flex items-start gap-2.5 border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-foreground"
        >
          <WifiOff class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
          <p class="leading-relaxed">
            You&apos;re offline — camera Paper Slip capture works locally, and you can finish creating your Note once connected.
          </p>
        </div>

        <div v-if="stage === 'capture'" class="space-y-2.5">
          <div class="surface-card flex items-center justify-between gap-3 px-4 py-3">
            <div class="min-w-0">
              <p class="text-xs font-semibold text-foreground">Received a paper slip or QR?</p>
            </div>
            <NuxtLink
              to="/scan"
              class="theme-motion inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/12 px-3.5 text-xs font-bold text-primary hover:bg-primary/20"
            >
              <ScanLine class="size-4" aria-hidden="true" />
              <span>Scan Note</span>
            </NuxtLink>
          </div>

          <div class="flex items-center gap-3 px-1" aria-hidden="true">
            <div class="h-px flex-1 bg-border" />
            <span class="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              OR
            </span>
            <div class="h-px flex-1 bg-border" />
          </div>

          <p class="px-1 text-center text-xs text-muted-foreground">
            Draw and capture a doodle to drop a note — see
            <button
              type="button"
              class="font-semibold text-primary hover:underline"
              @click="handleOpenGuideline"
            >
              guideline
            </button>
            for help drawing.
          </p>
        </div>

        <div
          v-if="stage === 'capture'"
          role="tablist"
          aria-label="Note creation mode"
          class="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-secondary p-1"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="creationMode === 'paper'"
            :class="
              cn(
                'theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-semibold',
                creationMode === 'paper'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-foreground/80 hover:text-foreground',
              )
            "
            @click="
              error = null;
              creationMode = 'paper';
            "
          >
            <PenTool class="size-4" aria-hidden="true" />
            <span>Paper Slip (Default)</span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="creationMode === 'quick'"
            :class="
              cn(
                'theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-semibold',
                creationMode === 'quick'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-foreground/80 hover:text-foreground',
              )
            "
            @click="
              error = null;
              isCameraOpen = false;
              creationMode = 'quick';
            "
          >
            <QrCode class="size-4" aria-hidden="true" />
            <span>Quick QR / Link</span>
          </button>
        </div>

        <template v-if="stage === 'capture' && creationMode === 'paper'">
          <DropGuideBanner v-if="showGuideBanner" @hide="handleHideGuideBanner" />

          <div v-if="!isCameraOpen" class="surface-card space-y-4 p-6 text-center">
            <div class="mx-auto grid size-14 place-items-center rounded-2xl border border-primary/30 bg-primary/15 text-primary">
              <Camera class="size-7" aria-hidden="true" />
            </div>
            <div class="space-y-1">
              <h2 class="font-display text-lg font-bold text-foreground">
                Ready to capture your paper slip?
              </h2>
              <p class="mx-auto max-w-xs text-xs leading-relaxed text-muted-foreground">
                No printer needed — capture your hand-drawn doodle with 3–5 scans, attach a note,
                and hand over the paper.
              </p>
            </div>

            <div class="flex gap-2 pt-1">
              <button
                type="button"
                class="theme-motion flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft active:scale-[0.98]"
                @click="isCameraOpen = true"
              >
                <Camera class="size-4" aria-hidden="true" />
                <span>{{ scanCount > 0 ? `Open Camera (${scanCount}/3)` : "Open Camera" }}</span>
              </button>

              <button
                v-if="scanCount > 0"
                type="button"
                title="Reset captured scans"
                class="theme-motion flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-border bg-secondary px-3.5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 active:scale-[0.98]"
                @click="handleRetakeAll"
              >
                <RotateCcw class="size-4 text-muted-foreground" aria-hidden="true" />
                <span>Reset</span>
              </button>

              <label class="theme-motion flex min-h-12 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80">
                <Upload class="size-4 text-primary" aria-hidden="true" />
                <span>Photo</span>
                <input type="file" accept="image/*" hidden @change="handleFileUpload" />
              </label>
            </div>
          </div>

          <div v-else class="space-y-3">
            <DrawCodeScannerView
              :attach-video-ref="attachVideoRef"
              :is-active="isActive"
              :is-loading="isCameraLoading"
              :is-video-ready="isVideoReady"
              :camera-error="Boolean(cameraError)"
              :camera-error-message="cameraErrorMessage"
              :detection="detection"
              :video-width="videoDims.width"
              :video-height="videoDims.height"
              :status-label="scannerStatusLabel"
              :has-multiple-cameras="hasMultipleCameras"
              :has-torch="hasTorch"
              :is-torch-on="isTorchOn"
              :has-zoom="hasZoom"
              :current-zoom="currentZoom"
              :is-auto-zoom-enabled="isAutoZoomEnabled"
              :auto-capture-enabled="autoCaptureEnabled"
              :show-close-button="true"
              :show-auto-capture-toggle="true"
              :corner-badge="`${scanCount}/${CONFIG.REGISTRATION_SCANS_MIN} Scans`"
              @retry-camera="startCamera()"
              @close-camera="isCameraOpen = false"
              @switch-camera="switchCamera()"
              @toggle-torch="toggleTorch()"
              @toggle-auto-zoom="setIsAutoZoomEnabled(!isAutoZoomEnabled)"
              @toggle-auto-capture="autoCaptureEnabled = !autoCaptureEnabled"
            />

            <div
              v-if="holdProgress > 0 || scanCount > 0"
              class="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
            >
              <div
                class="h-full bg-emerald-500 transition-all duration-150"
                :style="{ width: `${progressPct}%` }"
              />
            </div>

            <div class="flex gap-2">
              <button
                type="button"
                :disabled="
                  !isActive ||
                  !isVideoReady ||
                  !isWorkerReady ||
                  isCapturingManual ||
                  scanCount >= CONFIG.REGISTRATION_SCANS_MAX
                "
                class="theme-motion flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-3 text-sm font-bold text-primary-foreground shadow-soft disabled:opacity-50 active:scale-[0.98]"
                @click="handleManualCapture"
              >
                <Camera class="size-4 shrink-0" aria-hidden="true" />
                <span class="truncate">
                  {{
                    isCapturingManual
                      ? "Capturing…"
                      : scanCount >= CONFIG.REGISTRATION_SCANS_MAX
                        ? `Max ${CONFIG.REGISTRATION_SCANS_MAX} Scans`
                        : `Capture (#${scanCount + 1})`
                  }}
                </span>
              </button>

              <button
                type="button"
                :disabled="scanCount === 0"
                title="Reset captured scans"
                class="theme-motion flex min-h-12 shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-border bg-secondary px-3.5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 disabled:opacity-40 active:scale-[0.98]"
                @click="handleRetakeAll"
              >
                <RotateCcw class="size-4 text-muted-foreground" aria-hidden="true" />
                <span>Reset</span>
              </button>

              <label class="theme-motion flex min-h-12 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-border bg-secondary px-3.5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80">
                <Upload class="size-4 text-primary" aria-hidden="true" />
                <span>Photo</span>
                <input type="file" accept="image/*" hidden @change="handleFileUpload" />
              </label>
            </div>
          </div>

          <DropConsensusStrip
            :scanned-variants="scannedVariants"
            :averaged-bitmap="averagedBitmap"
            :consensus-score-pct="consensusScorePct"
            :consistency-error="consistencyError"
            :complexity-error="complexityError"
            :duplicate-error="duplicateError"
            :error="error"
            :is-consensus-ready="isConsensusReady"
            @remove-variant="handleRemoveVariant"
            @approve-consensus="handleProceedConsensus"
          />
        </template>

        <div
          v-if="stage === 'capture' && creationMode === 'quick'"
          class="surface-card space-y-4 p-5"
        >
          <div class="space-y-1">
            <h2 class="font-display text-base font-bold text-foreground">Quick QR / Link Note</h2>
            <p class="text-xs text-muted-foreground">
              No pen or paper handy? Write a short opener to get a screen QR and shareable link
              backed by a 48h pending chat.
            </p>
          </div>

          <div class="space-y-1.5">
            <label for="quick-note-message" class="block text-xs font-bold text-foreground">
              Secret Note
            </label>
            <textarea
              id="quick-note-message"
              v-model="message"
              rows="3"
              maxlength="200"
              placeholder="You had the coolest jacket at the coffee bar — say hi if you want!"
              class="w-full resize-none rounded-2xl border border-border bg-background p-3 text-sm text-foreground outline-none focus:border-ring placeholder:text-muted-foreground/60"
            />
            <div class="flex justify-between text-[11px] text-muted-foreground tabular-nums">
              <span>Auto-burns after 48h</span>
              <span>{{ message.length }}/200</span>
            </div>
          </div>

          <div class="space-y-1.5">
            <span class="block text-xs font-semibold text-muted-foreground">Who can join</span>
            <div class="flex gap-2">
              <button
                v-for="lim in [1, 3, 10]"
                :key="lim"
                type="button"
                :class="
                  cn(
                    'theme-motion min-h-10 flex-1 rounded-xl border text-xs font-bold',
                    claimLimit === lim
                      ? 'border-primary bg-primary text-primary-foreground shadow-soft'
                      : 'border-border bg-secondary text-secondary-foreground hover:bg-secondary/80',
                  )
                "
                @click="claimLimit = lim"
              >
                {{ lim === 1 ? "1 person" : `${lim} people` }}
              </button>
            </div>
          </div>

          <LocationLockCard
            v-model:radius-m="radiusM"
            v-model:location-label="locationLabel"
            :pin-location="pinLocation"
            :geo-status="geoStatus"
            :geo-coords="geoCoords"
            :geo-source="geoSource"
            :geo-error="geoError"
            description="Require scanners to be physically nearby to unlock this Note."
            @toggle-pin-location="handleTogglePinLocation"
            @request-gps="handleRequestGps()"
            @select-osm-location="handleSelectOsmLocation"
          />

          <div
            v-if="error"
            class="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
          >
            {{ error }}
          </div>

          <button
            type="button"
            :disabled="busy || !message.trim() || (pinLocation && !geoCoords)"
            class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-lift disabled:opacity-50 active:scale-[0.98]"
            @click="handleFinalDrop"
          >
            <span>{{ busy ? "Creating Note…" : "Create QR Note" }}</span>
            <ArrowRight class="size-4" aria-hidden="true" />
          </button>
        </div>

        <DropVerifyForm
          v-if="stage === 'verify'"
          v-model:message="message"
          v-model:claim-limit="claimLimit"
          v-model:radius-m="radiusM"
          v-model:location-label="locationLabel"
          :scan-count="scanCount"
          :averaged-bitmap="averagedBitmap"
          :scanned-variants="scannedVariants"
          :consensus-score-pct="consensusScorePct"
          :ink-ratio-pct="inkRatioPct"
          :pin-location="pinLocation"
          :geo-status="geoStatus"
          :geo-coords="geoCoords"
          :geo-source="geoSource"
          :geo-error="geoError"
          :busy="busy"
          :error="error"
          @toggle-pin-location="handleTogglePinLocation"
          @refresh-geo="handleRequestGps()"
          @select-osm-location="handleSelectOsmLocation"
          @add-scan="
            error = null;
            isCameraOpen = true;
            stage = 'capture';
          "
          @retake="
            handleRetakeAll();
            isCameraOpen = true;
            stage = 'capture';
          "
          @submit="handleFinalDrop"
        />

        <DropConfirmedView
          v-if="stage === 'confirmed' && createdDrop"
          :short-id="createdDrop.shortId"
          :hex="createdDrop.hex"
          :message="createdDrop.message"
          :pin-location="pinLocation"
          :has-coords="Boolean(geoCoords)"
          :radius-m="radiusM"
          :location-label="locationLabel"
          :chat-id="createdDrop.chatId"
          :can-open-chat="true"
          @open-chat="
            createdDrop.chatId
              ? navigateTo(`/chat/${createdDrop.chatId}`)
              : navigateTo('/chats')
          "
          @test-scan="navigateTo(createdDrop.hex ? { path: '/scan', query: { mode: 'paper' } } : '/scan')"
          @reset-new="
            message = '';
            locationLabel = '';
            pinLocation = false;
            clearLocation();
            createdDrop = null;
            handleRetakeAll();
            isCameraOpen = false;
            stage = 'capture';
          "
        />
      </div>

      <aside class="space-y-4 lg:col-span-5">
        <MarkerGuide
          v-if="creationMode === 'paper'"
          id="paper-slip-guide"
          ref="markerGuideRef"
          :default-expanded="false"
        />

        <div class="surface-card space-y-2 p-4 text-xs text-muted-foreground">
          <p class="font-semibold text-foreground">All Notes live in Chats</p>
          <p class="leading-relaxed">
            Every Note you create opens a pending chat in
            <NuxtLink to="/chats" class="font-semibold text-primary hover:underline">
              Chats
            </NuxtLink>
            , or check into a venue in
            <NuxtLink to="/spaces" class="font-semibold text-primary hover:underline">
              Spaces
            </NuxtLink>
            and manage QR events in
            <NuxtLink to="/host" class="font-semibold text-primary hover:underline">
              Host Mode
            </NuxtLink>
            .
          </p>
        </div>
      </aside>
    </div>
  </AppShell>
</template>
