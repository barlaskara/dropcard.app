<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from "vue";
import { ArrowRight, HelpCircle, KeyRound, PenTool, QrCode, Upload, WifiOff } from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import DrawCodeScannerView from "~/components/drawcode/DrawCodeScannerView.vue";
import MarkerGuide from "~/components/drawcode/MarkerGuide.vue";
import ScanLocationGateCard from "~/components/drawcode/ScanLocationGateCard.vue";
import ScanMatchedCard from "~/components/drawcode/ScanMatchedCard.vue";
import ScanNoMatchCard from "~/components/drawcode/ScanNoMatchCard.vue";
import type { LocationGateInfo, MatchedCandidate } from "~/components/drawcode/scanTypes";
import { useCamera } from "~/composables/useCamera";
import { getCurrentCoords } from "~/composables/useGeolocation";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { useVisionWorker } from "~/composables/useVisionWorker";
import { useVisionLoop } from "~/composables/useVisionLoop";
import { useWakeLock } from "~/composables/useWakeLock";
import { apiPost } from "~/utils/api";
import { getAnonToken } from "~/utils/anon";
import {
  ApiClientError,
  isNetworkOfflineError,
  sanitizeErrorMessage,
} from "~/utils/sanitize-error";
import {
  decodeQrFromImageData,
  decodeQrFromVideo,
  parseScannedQrPayload,
  type ScannedQrTarget,
} from "~~/shared/qr/decodeQr";
import {
  bytesToHex,
  packBitmap,
  playMatchSound,
  triggerHaptic,
  HAPTIC_PATTERNS,
  type MarkerDetectionResult,
} from "~~/shared/drawcode";
import { loadImageFileAsImageData } from "~~/shared/drawcode/imageFile";

useSeoMeta({
  title: "Scan Slip or QR — Dropnote",
  description:
    "Scan a hand-drawn Paper Slip (4 corner markers ○ + 3 ●) or any Dropnote QR code in one viewfinder.",
});

type ScanStatus = "scanning" | "location_gate" | "matched" | "no_match";
type ScanMode = "qr" | "paper";

interface MatchDrawCodeResp {
  matched: boolean;
  status?: "unlocked" | "location_required" | "out_of_range";
  shortId?: string;
  title?: string;
  message?: string;
  score?: number;
  rotation?: number;
  radiusM?: number | null;
  distanceM?: number | null;
  locationLabel?: string | null;
}

const route = useRoute();
const scanMode = ref<ScanMode>(route.query.mode === "qr" ? "qr" : "paper");
const isOnline = useOnlineStatus();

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

const scanStatus = ref<ScanStatus>("scanning");
const detection = ref<MarkerDetectionResult | null>(null);
const isBurstActive = ref(false);
const showGuide = ref(false);
const fileScanError = ref<string | null>(null);
const matchedCandidate = ref<MatchedCandidate | null>(null);
const locationGate = ref<LocationGateInfo | null>(null);
const geoError = ref<string | null>(null);
const isVerifyingGeo = ref(false);
const claimingThread = ref(false);
const claimError = ref<string | null>(null);

let noMatchFrames = 0;
let isBurstInProgress = false;
let isRemoteChecking = false;
let lastRemoteCheckAt = 0;
let lastQrScanAt = 0;
let handledQr = false;
let userCoords: { lat: number; lng: number } | null = null;
let lastQueryHex: { hex: string; orientationUncertain: boolean } | null = null;
let wasLocked = false;
let burstCooldownTimer: ReturnType<typeof setTimeout> | null = null;
let mounted = true;

onMounted(() => {
  mounted = true;
  initWorker();
  if (scanStatus.value === "scanning") {
    handledQr = false;
    void startCamera();
    void requestLock();
  }
});

onUnmounted(() => {
  mounted = false;
  if (burstCooldownTimer !== null) {
    clearTimeout(burstCooldownTimer);
    burstCooldownTimer = null;
  }
  stopCamera();
  void releaseLock();
});

watch(scanStatus, (st) => {
  if (st === "scanning") {
    handledQr = false;
    void startCamera();
    void requestLock();
  } else {
    stopCamera();
    void releaseLock();
    wasLocked = false;
    isBurstActive.value = false;
  }
});

watch(
  () => route.query.mode,
  (mode) => {
    if (mode === "paper" || mode === "qr") {
      switchScanMode(mode);
    }
  },
);

function switchScanMode(next: ScanMode) {
  if (scanMode.value === next) return;
  scanMode.value = next;
  handleResetScan();
}

function routeToQrTarget(target: ScannedQrTarget) {
  if (handledQr) return;
  handledQr = true;
  try {
    triggerHaptic(HAPTIC_PATTERNS.MATCH_SUCCESS);
    playMatchSound();
  } catch {
    // ignore
  }
  stopCamera();
  void releaseLock();

  if (target.kind === "join") {
    toast.success("Space QR detected");
    void navigateTo({ path: `/join/${target.poolId}`, query: target.search });
  } else if (target.kind === "note") {
    toast.success("Dropnote QR detected");
    void navigateTo(`/n/${target.shortId}`);
  }
}

async function tryRemoteMatch(
  queryBitmap: Uint8Array,
  orientationUncertain: boolean,
  force = false,
): Promise<"matched" | "offline" | "miss"> {
  if (!isOnline.value) {
    fileScanError.value =
      "You are currently offline — connect to the internet to verify and open this Paper Slip.";
    return "offline";
  }

  const now = Date.now();
  if (isRemoteChecking) return "offline";
  if (!force && now - lastRemoteCheckAt < 700) return "offline";

  isRemoteChecking = true;
  lastRemoteCheckAt = now;

  try {
    const queryHex = bytesToHex(packBitmap(queryBitmap, 64));
    lastQueryHex = { hex: queryHex, orientationUncertain };

    const res = await apiPost<MatchDrawCodeResp>("/api/sparks/match", {
      queryHex,
      orientationUncertain,
      lat: userCoords?.lat ?? null,
      lng: userCoords?.lng ?? null,
      anonToken: getAnonToken(),
    });

    if (!mounted || scanStatus.value !== "scanning" || scanMode.value !== "paper") return "offline";
    if (!res.matched) return "miss";
    if (res.status === "unlocked" && !res.shortId) return "miss";

    fileScanError.value = null;

    try {
      triggerHaptic(HAPTIC_PATTERNS.MATCH_SUCCESS);
      playMatchSound();
    } catch {
      // ignore
    }
    stopCamera();

    if (res.status === "unlocked") {
      matchedCandidate.value = {
        codeId: res.shortId,
        title: res.title,
        message: res.message,
        score: res.score ?? 1,
        rotation: res.rotation ?? 0,
        bitmap: queryBitmap,
        location: res.radiusM
          ? {
              radiusM: res.radiusM,
              distanceM: res.distanceM ?? null,
              locationLabel: res.locationLabel ?? null,
            }
          : undefined,
      };
      scanStatus.value = "matched";
      return "matched";
    }

    const dist = res.distanceM ?? null;
    matchedCandidate.value = {
      title: res.title || "Location-Pinned Note",
      score: res.score ?? 1,
      rotation: res.rotation ?? 0,
      bitmap: queryBitmap,
      location: {
        radiusM: res.radiusM ?? 300,
        distanceM: dist,
        locationLabel: res.locationLabel ?? null,
      },
    };
    locationGate.value = {
      reason: res.status === "out_of_range" ? "out_of_range" : "location_required",
      radiusM: res.radiusM ?? 300,
      distanceM: dist,
      locationLabel: res.locationLabel ?? null,
    };
    scanStatus.value = "location_gate";
    return "matched";
  } catch (e) {
    if (!isOnline.value || isNetworkOfflineError(e) || (e instanceof ApiClientError && e.isOffline)) {
      fileScanError.value =
        "You are currently offline — connect to the internet to verify and open this Paper Slip.";
      return "offline";
    }
    return "miss";
  } finally {
    isRemoteChecking = false;
  }
}

async function evaluateQueryBitmap(
  queryBitmap: Uint8Array,
  orientationUncertain = false,
  isLuckyBurst = false,
  triggerRemoteIfMiss = true,
): Promise<"matched" | "offline" | "miss"> {
  if (triggerRemoteIfMiss) {
    const remoteResult = await tryRemoteMatch(queryBitmap, orientationUncertain, isLuckyBurst);
    if (remoteResult === "matched") return "matched";
    if (remoteResult === "offline") return "offline";
  }

  noMatchFrames++;
  if (noMatchFrames >= 14) {
    triggerHaptic(HAPTIC_PATTERNS.NO_MATCH);
    scanStatus.value = "no_match";
    stopCamera();
  }
  return "miss";
}

const visionEnabled = computed(() => isActive.value && scanStatus.value === "scanning");

const { videoDims } = useVisionLoop({
  enabled: visionEnabled,
  isVideoReady,
  isWorkerReady,
  videoRef,
  grabFrame,
  intervalMs: 1000 / 12,
  shouldSkipFrame: () => isBurstInProgress || handledQr,
  onFrame: async (frame, { dims, isStale }) => {
    if (scanMode.value === "qr") {
      const now = Date.now();
      if (videoRef.value && now - lastQrScanAt >= 180) {
        lastQrScanAt = now;
        const qrRaw = decodeQrFromVideo(videoRef.value);
        if (qrRaw) {
          const target = parseScannedQrPayload(qrRaw);
          if (target) {
            try {
              if ("close" in frame && typeof frame.close === "function") frame.close();
            } catch {
              // ignore
            }
            routeToQrTarget(target);
            return;
          }
        }
      }
      try {
        if ("close" in frame && typeof frame.close === "function") frame.close();
      } catch {
        // ignore
      }
      detection.value = null;
      return;
    }

    const res = await processFrame(frame, true, true, 64);
    if (isStale() || scanStatus.value !== "scanning" || scanMode.value !== "paper" || handledQr || !res) return;

    detection.value = res.detection;
    void adjustAutoZoom(res.detection?.corners || null, dims.width || 640, dims.height || 480);

    if (res.detection.found) {
      if (!wasLocked) {
        wasLocked = true;
        triggerHaptic(HAPTIC_PATTERNS.LOCK_ACQUIRED);
      }
    } else {
      wasLocked = false;
    }

    let matchedNow = false;
    if (res.detection.found && res.normalization?.success && res.normalization.bitmap) {
      const outcome = await evaluateQueryBitmap(
        res.normalization.bitmap,
        res.detection.orientationUncertain,
      );
      matchedNow = outcome === "matched" || outcome === "offline";
    }

    if (
      !matchedNow &&
      isOnline.value &&
      scanStatus.value === "scanning" &&
      !handledQr &&
      (res.detection.found || (res.detection.candidatesCount ?? 0) >= 3) &&
      !isBurstInProgress
    ) {
      isBurstInProgress = true;
      isBurstActive.value = true;
      triggerHaptic(HAPTIC_PATTERNS.BURST_CAPTURE);

      try {
        const burstBitmaps = await grabBurstFrames(3, 40);
        if (
          isStale() ||
          scanStatus.value !== "scanning" ||
          scanMode.value !== "paper" ||
          !mounted ||
          handledQr
        ) {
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
            scanStatus.value === "scanning" &&
            scanMode.value === "paper" &&
            mounted &&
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
        if (mounted) isBurstActive.value = false;
        if (burstCooldownTimer !== null) clearTimeout(burstCooldownTimer);
        burstCooldownTimer = setTimeout(() => {
          isBurstInProgress = false;
          burstCooldownTimer = null;
        }, 300);
      }
    }
  },
});

function handleResetScan() {
  handledQr = false;
  matchedCandidate.value = null;
  locationGate.value = null;
  geoError.value = null;
  claimError.value = null;
  fileScanError.value = null;
  detection.value = null;
  noMatchFrames = 0;
  wasLocked = false;
  isBurstInProgress = false;
  isRemoteChecking = false;
  isBurstActive.value = false;
  scanStatus.value = "scanning";
}

async function handleVerifyLocation() {
  if (!matchedCandidate.value || !lastQueryHex) return;

  isVerifyingGeo.value = true;
  geoError.value = null;

  try {
    const coords = await getCurrentCoords({ maximumAge: 15000 });
    userCoords = coords;

    const res = await apiPost<MatchDrawCodeResp>("/api/sparks/match", {
      queryHex: lastQueryHex.hex,
      orientationUncertain: lastQueryHex.orientationUncertain,
      lat: coords.lat,
      lng: coords.lng,
      anonToken: getAnonToken(),
    });
    if (!res.matched) {
      scanStatus.value = "no_match";
      return;
    }
    if (res.status === "unlocked" && res.shortId) {
      matchedCandidate.value = {
        ...matchedCandidate.value,
        codeId: res.shortId,
        title: res.title ?? matchedCandidate.value.title,
        message: res.message,
        location: res.radiusM
          ? {
              radiusM: res.radiusM,
              distanceM: res.distanceM ?? null,
              locationLabel: res.locationLabel ?? null,
            }
          : matchedCandidate.value.location,
      };
      locationGate.value = null;
      scanStatus.value = "matched";
      return;
    }
    locationGate.value = {
      reason: res.status === "out_of_range" ? "out_of_range" : "location_required",
      radiusM: res.radiusM ?? 300,
      distanceM: res.distanceM ?? null,
      locationLabel: res.locationLabel ?? null,
    };
  } catch (err: unknown) {
    geoError.value = sanitizeErrorMessage(err, "Could not verify GPS location.");
  } finally {
    isVerifyingGeo.value = false;
  }
}

async function handleUploadFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  fileScanError.value = null;
  try {
    const { imageData } = await loadImageFileAsImageData(file);

    if (scanMode.value === "qr") {
      const qrRaw = decodeQrFromImageData(imageData);
      if (qrRaw) {
        const target = parseScannedQrPayload(qrRaw);
        if (target) {
          routeToQrTarget(target);
          return;
        }
      }
      fileScanError.value =
        "No Dropnote QR code detected in this photo. Switch to Paper Slip if scanning a hand-drawn slip.";
      return;
    }

    const res = await processFrame(imageData, true, false, 64);
    if (res?.detection?.found && res.normalization?.success && res.normalization.bitmap) {
      detection.value = res.detection;
      const outcome = await evaluateQueryBitmap(
        res.normalization.bitmap,
        res.detection.orientationUncertain,
        true,
        true,
      );
      if (outcome === "miss") {
        scanStatus.value = "no_match";
      }
    } else {
      fileScanError.value =
        "No 4-corner paper slip markers (○ or ■ top-left + 3 solid dots ●) detected in this photo.";
    }
  } catch (err: unknown) {
    fileScanError.value = sanitizeErrorMessage(err, "Failed to process image file.");
  } finally {
    input.value = "";
  }
}

async function handleOpenAnonymousThread() {
  if (!matchedCandidate.value?.codeId || claimingThread.value) return;
  claimError.value = null;
  claimingThread.value = true;

  try {
    const res = await apiPost<{ chatId?: string }>("/api/sparks/claim", {
      shortId: matchedCandidate.value.codeId,
      anonToken: getAnonToken(),
      lat: userCoords?.lat ?? null,
      lng: userCoords?.lng ?? null,
    });
    if (res?.chatId) {
      void navigateTo(`/chat/${res.chatId}`);
      return;
    }
    void navigateTo("/chats");
  } catch (serverErr: unknown) {
    claimError.value = sanitizeErrorMessage(serverErr, "Could not claim this Note.");
  } finally {
    claimingThread.value = false;
  }
}

const showDirectCodeInput = ref(false);
const directCode = ref("");

async function handleClaimByCode(rawCode: string) {
  const code = rawCode.trim();
  if (!code) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to claim a slip code.");
    return;
  }
  claimingThread.value = true;
  claimError.value = null;

  try {
    const coords = userCoords ?? (await getCurrentCoords({ maximumAge: 30000 }).catch(() => null));
    userCoords = coords;

    const res = await apiPost<{
      chatId?: string;
      status?: "unlocked" | "location_required" | "out_of_range";
      role?: "a" | "b";
    }>("/api/sparks/claim", {
      shortId: code,
      anonToken: getAnonToken(),
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
    });

    if (res?.chatId) {
      try {
        triggerHaptic(HAPTIC_PATTERNS.MATCH_SUCCESS);
        playMatchSound();
      } catch {
        // ignore
      }
      stopCamera();
      toast.success("Note code verified! Opening chat…");
      await navigateTo(`/chat/${res.chatId}`);
      return;
    }
  } catch (err: unknown) {
    toast.error(sanitizeErrorMessage(err, "Could not claim this code."));
  } finally {
    claimingThread.value = false;
  }
}

const scannerStatusLabel = computed(() => {
  if (scanMode.value === "qr") {
    return "Point at any Dropnote QR code";
  }
  return isBurstActive.value
    ? "Capturing sharp burst…"
    : detection.value?.found
      ? "Matching against live Notes…"
      : "Point at 4-corner Paper Slip (○ + 3 ●)";
});
</script>

<template>
  <AppShell
    title="Scan"
    :subtitle="
      scanMode === 'qr'
        ? 'Scan Space, Contact, or Quick Note QR codes'
        : 'Scan hand-drawn 4-corner Paper Slips'
    "
  >
    <template #right>
      <button
        type="button"
        :class="[
          'theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium',
          showGuide
            ? 'border-primary/40 bg-primary/15 text-primary'
            : 'border-border bg-secondary text-secondary-foreground hover:bg-secondary/80',
        ]"
        title="Paper Slip Guide"
        @click="showGuide = !showGuide"
      >
        <HelpCircle class="size-3.5" aria-hidden="true" />
        <span>Guide</span>
      </button>
    </template>

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      <div class="space-y-3 lg:col-span-7">
        <div
          v-if="!isOnline"
          class="surface-card flex items-start gap-2.5 border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-foreground"
        >
          <WifiOff class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
          <p class="leading-relaxed">
            You&apos;re offline — camera detection for QR codes and Paper Slips works locally, and you can connect to unlock a matched Note.
          </p>
        </div>

        <!-- Paper Slip Scan / QR Scan Switch -->
        <div
          role="tablist"
          aria-label="Scan mode"
          class="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-secondary p-1"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="scanMode === 'paper'"
            :class="[
              'theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-semibold',
              scanMode === 'paper'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-foreground/80 hover:text-foreground',
            ]"
            @click="switchScanMode('paper')"
          >
            <PenTool class="size-4" aria-hidden="true" />
            <span>Paper Slip</span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="scanMode === 'qr'"
            :class="[
              'theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-semibold',
              scanMode === 'qr'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-foreground/80 hover:text-foreground',
            ]"
            @click="switchScanMode('qr')"
          >
            <QrCode class="size-4" aria-hidden="true" />
            <span>QR Scan</span>
          </button>
        </div>

        <template v-if="scanStatus === 'scanning'">
          <DrawCodeScannerView
            :attach-video-ref="attachVideoRef"
            :is-active="isActive"
            :is-loading="isCameraLoading"
            :is-video-ready="isVideoReady"
            :camera-error="Boolean(cameraError)"
            :camera-error-message="cameraErrorMessage"
            :detection="scanMode === 'paper' ? detection : null"
            :video-width="videoDims.width"
            :video-height="videoDims.height"
            :status-label="scannerStatusLabel"
            :has-multiple-cameras="hasMultipleCameras"
            :has-torch="hasTorch"
            :is-torch-on="isTorchOn"
            :has-zoom="hasZoom"
            :current-zoom="currentZoom"
            :is-auto-zoom-enabled="isAutoZoomEnabled"
            :show-guide-markers="scanMode === 'paper'"
            @retry-camera="startCamera()"
            @switch-camera="switchCamera()"
            @toggle-torch="toggleTorch()"
            @toggle-auto-zoom="setIsAutoZoomEnabled(!isAutoZoomEnabled)"
          >
            <template #upload-fallback>
              <label class="inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground">
                Upload Photo
                <input type="file" accept="image/*" hidden @change="handleUploadFile" />
              </label>
            </template>
          </DrawCodeScannerView>

          <label class="theme-motion flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-border bg-card text-xs font-semibold text-foreground hover:bg-secondary">
            <Upload class="size-4 text-primary" aria-hidden="true" />
            <span>
              {{ scanMode === "qr" ? "Upload Photo of QR Code" : "Upload Photo of Paper Slip" }}
            </span>
            <input type="file" accept="image/*" hidden @change="handleUploadFile" />
          </label>

          <!-- 6-digit code direct entry -->
          <div class="rounded-2xl border border-border bg-card p-3.5 space-y-2.5">
            <button
              type="button"
              class="flex w-full items-center justify-between text-xs font-semibold text-foreground"
              @click="showDirectCodeInput = !showDirectCodeInput"
            >
              <span class="flex items-center gap-2">
                <KeyRound class="size-4 text-primary" aria-hidden="true" />
                <span>Have a 6-digit slip code?</span>
              </span>
              <span class="text-xs font-bold text-primary">
                {{ showDirectCodeInput ? "Hide" : "Enter Code →" }}
              </span>
            </button>

            <form
              v-if="showDirectCodeInput"
              class="flex items-center gap-2 pt-1"
              @submit.prevent="handleClaimByCode(directCode)"
            >
              <input
                v-model="directCode"
                type="text"
                maxlength="16"
                placeholder="6-digit code e.g. 749201"
                class="min-h-10 flex-1 rounded-xl border border-border bg-background px-3 font-mono text-sm uppercase tracking-wider text-foreground outline-none focus:border-primary placeholder:text-muted-foreground/60"
              />
              <button
                type="submit"
                :disabled="!directCode.trim() || claimingThread"
                class="theme-motion flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-50"
              >
                <span>Open Chat</span>
                <ArrowRight class="size-3.5" aria-hidden="true" />
              </button>
            </form>
          </div>

          <div class="surface-card flex items-center justify-between gap-3 p-3.5 text-xs text-muted-foreground">
            <span>Reads paper slips, quick Notes, contact QRs, and venue posters.</span>
            <NuxtLink to="/" class="shrink-0 font-semibold text-primary hover:underline">
              Drop one →
            </NuxtLink>
          </div>

          <div
            v-if="fileScanError"
            class="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
          >
            {{ fileScanError }}
          </div>
        </template>

        <ScanLocationGateCard
          v-if="scanStatus === 'location_gate' && matchedCandidate && locationGate"
          :candidate="matchedCandidate"
          :gate="locationGate"
          :verifying="isVerifyingGeo"
          :geo-error="geoError"
          @verify-location="handleVerifyLocation"
          @reset="handleResetScan"
        />

        <ScanMatchedCard
          v-if="scanStatus === 'matched' && matchedCandidate"
          :candidate="matchedCandidate"
          :claiming="claimingThread"
          :claim-error="claimError"
          @open-thread="handleOpenAnonymousThread"
          @reset="handleResetScan"
        />

        <ScanNoMatchCard
          v-if="scanStatus === 'no_match'"
          :busy="claimingThread"
          @claim-code="handleClaimByCode"
          @reset="handleResetScan"
        />
      </div>

      <aside class="space-y-4 lg:col-span-5">
        <MarkerGuide v-if="showGuide" :default-expanded="true" />

        <div class="surface-card space-y-2.5 p-4">
          <div class="flex items-center gap-2 text-xs font-semibold text-foreground">
            <QrCode class="size-4 text-primary" aria-hidden="true" />
            <span>Joining a Café or Uni Space manually?</span>
          </div>
          <p class="text-xs leading-relaxed text-muted-foreground">
            Scan any venue table QR right above, or browse &amp; type a Space code in Spaces.
          </p>
          <NuxtLink
            to="/spaces"
            class="theme-motion inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          >
            Open Spaces &amp; Enter Code
          </NuxtLink>
        </div>
      </aside>
    </div>
  </AppShell>
</template>
