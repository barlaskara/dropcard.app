<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from "vue";
import { Camera, HelpCircle, RotateCcw, Upload, WifiOff, X } from "lucide-vue-next";
import BaseModal from "~/components/BaseModal.vue";
import AppShell from "~/components/matchbox/AppShell.vue";
import LocationLockCard from "~/components/matchbox/LocationLockCard.vue";
import MarkerGuide from "~/components/drawcode/MarkerGuide.vue";
import DrawCodeScannerView from "~/components/drawcode/DrawCodeScannerView.vue";
import DropConsensusStrip from "~/components/drawcode/DropConsensusStrip.vue";
import DropVerifyForm from "~/components/drawcode/DropVerifyForm.vue";
import DropConfirmedView from "~/components/drawcode/DropConfirmedView.vue";
import { apiGet, apiPost } from "~/utils/api";
import { getAnonToken } from "~/utils/anon";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { useAuthed } from "~/composables/useAuthed";
import { useCamera } from "~/composables/useCamera";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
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
  title: "DropCode Capture — DropNote",
  description:
    "Capture your hand-drawn 4-corner DropCode in a fixed camera studio with optional GPS or OpenStreetMap Location Lock on dropnote.ch.",
});

type Stage = "capture" | "verify" | "confirmed";

const isOnline = useOnlineStatus();
const stage = ref<Stage>("capture");
const guideOpen = ref(false);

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

const {
  isReady: isWorkerReady,
  initWorker,
  waitUntilReady,
  processFrame,
  processBurstSnapshots,
} = useVisionWorker();
const { requestLock, releaseLock } = useWakeLock();

const detection = ref<MarkerDetectionResult | null>(null);
const holdProgress = ref(0);
const isCapturingManual = ref(false);
const isUploadingFile = ref(false);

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

const { authed, ready: authReady } = useAuthed();
const { anonSupported, ready: deviceReady } = useDeviceIdentity();
const canUseStudio = computed(
  () => deviceReady.value && (anonSupported.value || (authReady.value && authed.value)),
);

function startCaptureHardware() {
  if (!canUseStudio.value || stage.value !== "capture") return;
  initWorker();
  void startCamera();
  void requestLock();
}

onMounted(() => {
  mounted = true;
  if (canUseStudio.value && stage.value === "capture") {
    startCaptureHardware();
  }
});

onUnmounted(() => {
  mounted = false;
  stopCamera();
  void releaseLock();
});

watch(canUseStudio, (allowed) => {
  if (allowed && stage.value === "capture") {
    startCaptureHardware();
  } else if (!allowed) {
    stopCamera();
    void releaseLock();
  }
});

watch(stage, (st) => {
  if (st === "capture") {
    startCaptureHardware();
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

const visionEnabled = computed(() => isActive.value && stage.value === "capture");

const { videoDims } = useVisionLoop({
  enabled: visionEnabled,
  isVideoReady,
  isWorkerReady,
  videoRef,
  grabFrame,
  intervalMs: 100,
  shouldSkipFrame: () => isCapturing || isAutoCapturing || isUploadingFile.value,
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
  isUploadingFile.value = true;

  try {
    const { imageData } = await loadImageFileAsImageData(file);
    const workerReady = await waitUntilReady(6000);
    if (!workerReady) {
      error.value = "Camera vision engine is still loading — please try again in a moment.";
      return;
    }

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
    isUploadingFile.value = false;
    input.value = "";
  }
}

async function handleFinalDrop() {
  if (busy.value) return;
  const trimmed = message.value.trim();
  if (!trimmed) {
    error.value = "Write a short message before creating this DropCode.";
    return;
  }
  if (!isOnline.value) {
    error.value =
      "You are currently offline. Your DropCode draft stays ready on this screen — reconnect to publish it.";
    return;
  }
  if (pinLocation.value && !geoCoords.value) {
    error.value =
      "Pin your GPS location or choose an address from OpenStreetMap, or turn off Location Lock.";
    return;
  }
  if (!doodleHex.value) {
    error.value = "Capture your hand-drawn DropCode first so its bitmap can be saved.";
    return;
  }

  busy.value = true;
  error.value = null;

  const activeLat = pinLocation.value && geoCoords.value ? geoCoords.value.lat : undefined;
  const activeLng = pinLocation.value && geoCoords.value ? geoCoords.value.lng : undefined;
  const activeRadius = pinLocation.value && geoCoords.value ? radiusM.value : undefined;
  const activeLocLabel =
    pinLocation.value && locationLabel.value.trim() ? locationLabel.value.trim() : undefined;

  try {
    const token = getAnonToken();
    const row = await apiPost<{
      short_id?: string;
      chatId?: string | null;
      doodle_hex?: string | null;
    }>("/api/sparks/create", {
      message: trimmed,
      claimLimit: claimLimit.value,
      anonToken: token || undefined,
      doodleHex: doodleHex.value,
      ...(doodleVariantsHex.value.length > 0
        ? { doodleVariantsHex: doodleVariantsHex.value }
        : {}),
      lat: activeLat ?? null,
      lng: activeLng ?? null,
      radiusM: activeRadius ?? null,
      locationLabel: activeLocLabel ?? null,
    });

    const createdShortId = row?.short_id;
    const createdChatId = typeof row?.chatId === "string" ? row.chatId : null;
    const storedHex = typeof row?.doodle_hex === "string" ? row.doodle_hex : doodleHex.value;
    if (!createdShortId) {
      throw new Error("Could not register your DropCode in the database.");
    }

    createdDrop.value = {
      shortId: createdShortId,
      message: trimmed,
      hex: storedHex,
      chatId: createdChatId,
    };

    stage.value = "confirmed";
  } catch (e: unknown) {
    error.value = sanitizeErrorMessage(e, "Could not create your DropCode.", {
      offlineMessage:
        "You are currently offline. Your DropCode draft stays ready on this screen — reconnect to publish it.",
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
    ? "Step 3 of 3 · Pending chat ready to share"
    : stage.value === "verify"
      ? "Step 2 of 3 · Review DropCode & write note"
      : "Step 1 of 3 · Capture 3–5 scans in the fixed frame",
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

const activeStepIndex = computed(() =>
  stage.value === "confirmed" ? 3 : stage.value === "verify" ? 2 : 1,
);
</script>

<template>
  <AppShell title="DropCode Studio" :subtitle="pageSubtitle" :back="{ to: '/', label: 'Drop' }">
    <template #right>
      <button
        type="button"
        class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="guideOpen = true"
      >
        <HelpCircle class="size-4 text-primary" aria-hidden="true" />
        <span>Guide</span>
      </button>
    </template>

    <div
      v-if="isFlashActive"
      class="pointer-events-none fixed inset-0 z-50 bg-emerald-400/30 transition-opacity duration-150"
    />

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      <div class="space-y-4 lg:col-span-7">
        <!-- Clear Step Progress Indicator -->
        <ol
          aria-label="DropCode creation steps"
          class="grid grid-cols-3 gap-2 rounded-2xl border border-border bg-card p-1.5 text-center text-[11px] font-semibold"
        >
          <li
            :class="
              cn(
                'rounded-xl px-2 py-2 tabular-nums transition-colors',
                activeStepIndex === 1
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-emerald-600 dark:text-emerald-400',
              )
            "
          >
            1. Capture ({{ scanCount }}/{{ CONFIG.REGISTRATION_SCANS_MIN }})
          </li>
          <li
            :class="
              cn(
                'rounded-xl px-2 py-2 transition-colors',
                activeStepIndex === 2
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : activeStepIndex > 2
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-muted-foreground',
              )
            "
          >
            2. Write Note
          </li>
          <li
            :class="
              cn(
                'rounded-xl px-2 py-2 transition-colors',
                activeStepIndex === 3
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground',
              )
            "
          >
            3. Ready
          </li>
        </ol>

        <div
          v-if="!isOnline && stage !== 'confirmed'"
          class="surface-card flex items-start gap-2.5 border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-foreground"
        >
          <WifiOff class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
          <p class="leading-relaxed">
            You&apos;re offline — local DropCode camera capture still works, and you can publish
            your Note once connected.
          </p>
        </div>

        <template v-if="stage === 'capture'">
          <!-- Fixed Camera Workspace -->
          <div class="space-y-3">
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
              :show-close-button="false"
              :show-auto-capture-toggle="true"
              :corner-badge="`${scanCount}/${CONFIG.REGISTRATION_SCANS_MIN} Scans`"
              @retry-camera="startCamera()"
              @switch-camera="switchCamera()"
              @toggle-torch="toggleTorch()"
              @toggle-auto-zoom="setIsAutoZoomEnabled(!isAutoZoomEnabled)"
              @toggle-auto-capture="autoCaptureEnabled = !autoCaptureEnabled"
            >
              <template #upload-fallback>
                <label class="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground">
                  <Upload class="size-3.5 text-primary" aria-hidden="true" />
                  <span>Upload Photo</span>
                  <input type="file" accept="image/*" hidden @change="handleFileUpload" />
                </label>
              </template>
            </DrawCodeScannerView>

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

          <!-- Optional GPS / OpenStreetMap Location Lock available right in Capture Studio -->
          <LocationLockCard
            v-model:radius-m="radiusM"
            v-model:location-label="locationLabel"
            :pin-location="pinLocation"
            :geo-status="geoStatus"
            :geo-coords="geoCoords"
            :geo-source="geoSource"
            :geo-error="geoError"
            description="Require scanners to be physically nearby via GPS or OpenStreetMap to unlock this DropCode."
            @toggle-pin-location="handleTogglePinLocation"
            @request-gps="handleRequestGps()"
            @select-osm-location="handleSelectOsmLocation"
          />
        </template>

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
            stage = 'capture';
          "
          @retake="
            handleRetakeAll();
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
          @test-scan="navigateTo({ path: '/scan', query: { mode: 'dropcode' } })"
          @reset-new="
            message = '';
            locationLabel = '';
            pinLocation = false;
            clearLocation();
            createdDrop = null;
            handleRetakeAll();
            stage = 'capture';
          "
        />
      </div>

      <!-- Desktop Reference Guide -->
      <aside class="hidden space-y-4 lg:col-span-5 lg:block">
        <MarkerGuide :default-expanded="true" />
      </aside>
    </div>

    <!-- Mobile / On-Demand DropCode Guide Sheet -->
    <BaseModal
      :open="guideOpen"
      label="DropCode Drawing Guide"
      variant="sheet"
      panel-class="max-h-[85dvh] max-w-lg space-y-4 overflow-y-auto p-5 sm:p-6"
      @close="guideOpen = false"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="space-y-1">
          <h2 class="font-display text-lg font-bold text-foreground">DropCode Drawing Guide</h2>
          <p class="text-xs text-muted-foreground">
            Keep the 4 corner markers inside the fixed camera frame to auto-capture 3–5 angles.
          </p>
        </div>
        <button
          type="button"
          aria-label="Close guide"
          class="theme-motion grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
          @click="guideOpen = false"
        >
          <X class="size-4" aria-hidden="true" />
        </button>
      </div>

      <MarkerGuide :default-expanded="true" />

      <button
        type="button"
        class="theme-motion min-h-11 w-full rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-soft"
        @click="guideOpen = false"
      >
        Back to Capture
      </button>
    </BaseModal>
  </AppShell>
</template>
