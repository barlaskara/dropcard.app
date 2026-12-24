<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from "vue";
import {
  ArrowRight,
  HelpCircle,
  KeyRound,
  Loader2,
  Lock,
  MessagesSquare,
  PenTool,
  QrCode,
  RotateCcw,
  Upload,
  WifiOff,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import BitmapCanvas from "~/components/drawcode/BitmapCanvas.vue";
import DrawCodeScannerView from "~/components/drawcode/DrawCodeScannerView.vue";
import MarkerGuide from "~/components/drawcode/MarkerGuide.vue";
import ScanContactCard from "~/components/drawcode/ScanContactCard.vue";
import ScanLocationGateCard from "~/components/drawcode/ScanLocationGateCard.vue";
import ScanMatchedCard from "~/components/drawcode/ScanMatchedCard.vue";
import ScanNoMatchCard from "~/components/drawcode/ScanNoMatchCard.vue";
import type {
  ClaimedNoteInfo,
  LocationGateInfo,
  MatchedCandidate,
  ScannedContactInfo,
} from "~/components/drawcode/scanTypes";
import { initDeviceIdentity, useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useAuthed } from "~/composables/useAuthed";
import { apiClient } from "~/adapters/web/apiClient";
import { useCameraVisionSession } from "~/features/scanner/useCameraVisionSession";
import { getCurrentCoords } from "~/composables/useGeolocation";
import { useNotifications } from "~/composables/useNotifications";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { useVisionLoop } from "~/composables/useVisionLoop";
import { getAnonToken } from "~/utils/anon";
import {
  ApiClientError,
  getErrorStatusCode,
  isNetworkOfflineError,
  sanitizeErrorMessage,
} from "~/utils/sanitize-error";
import {
  bytesToHex,
  hexToBytes,
  packBitmap,
  parseScannedQrPayload,
  unpackBitmap,
  type MarkerDetectionResult,
  type ScannedQrTarget,
} from "@dropnote/vision-core";
import {
  HAPTIC_PATTERNS,
  decodeQrFromImageData,
  loadImageFileAsImageData,
  playMatchSound,
  triggerHaptic,
} from "@dropnote/vision-web";
import { useQrWorker } from "~/composables/useQrWorker";
import { normalizeNoteLabel, type ContactResolveOutput } from "@dropnote/contracts";

useSeoMeta({
  title: "Scan DropCode or QR — DropNote",
  description:
    "Scan a hand-drawn DropCode (4 corner markers ○ + 3 ●) or any DropNote QR code in one viewfinder.",
});

type ScanStatus =
  | "scanning"
  | "resolving_qr"
  | "contact_scanned"
  | "location_gate"
  | "matched"
  | "already_claimed"
  | "no_match"
  | "qr_error";
type ScanMode = "qr" | "dropcode";

const route = useRoute();
const scanMode = ref<ScanMode>(route.query.mode === "qr" ? "qr" : "dropcode");
const isOnline = useOnlineStatus();
const { canAccessRadarSpaces } = useAuthed();
const { ready: deviceReady } = useDeviceIdentity();
const { syncChats, syncPendingRequests } = useNotifications();
const scanStatus = ref<ScanStatus>("scanning");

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
  isReady: isWorkerReady,
  waitUntilReady,
  processFrame,
  processBurstSnapshots,
  releaseLock,
} = useCameraVisionSession({
  active: () => scanStatus.value === "scanning",
  onActivate: () => {
    handledQr = false;
  },
  onDeactivate: () => {
    wasLocked = false;
    isBurstActive.value = false;
  },
});

const detection = ref<MarkerDetectionResult | null>(null);
const isBurstActive = ref(false);
const showGuide = ref(false);
const fileScanError = ref<string | null>(null);
const isUploadingFile = ref(false);
const matchedCandidate = ref<MatchedCandidate | null>(null);
const claimedNoteInfo = ref<ClaimedNoteInfo | null>(null);
const scannedContact = ref<ScannedContactInfo | null>(null);
const contactConnecting = ref(false);
const contactError = ref<string | null>(null);
const qrError = ref<string | null>(null);
const qrErrorOffline = ref(false);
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
let lastQrShortId: string | null = null;
let wasLocked = false;
let burstCooldownTimer: ReturnType<typeof setTimeout> | null = null;
let mounted = true;

onMounted(() => {
  mounted = true;
});

onUnmounted(() => {
  mounted = false;
  if (burstCooldownTimer !== null) {
    clearTimeout(burstCooldownTimer);
    burstCooldownTimer = null;
  }
});

watch(
  () => route.query.mode,
  (mode) => {
    if (mode === "dropcode" || mode === "paper") {
      switchScanMode("dropcode");
    } else if (mode === "qr") {
      switchScanMode("qr");
    }
  },
);

function switchScanMode(next: ScanMode) {
  if (scanMode.value === next) return;
  scanMode.value = next;
  handleResetScan();
}

async function resolveScannedQrNoteOrContact(rawShortId: string) {
  const cleanId = rawShortId.trim();
  if (!cleanId) {
    handleResetScan();
    return;
  }

  lastQrShortId = cleanId;
  lastQueryHex = null;
  fileScanError.value = null;
  qrError.value = null;
  qrErrorOffline.value = false;
  contactError.value = null;
  scannedContact.value = null;
  matchedCandidate.value = null;
  claimedNoteInfo.value = null;
  locationGate.value = null;
  scanStatus.value = "resolving_qr";

  if (!isOnline.value) {
    qrErrorOffline.value = true;
    qrError.value = "You are currently offline — connect to open this QR code.";
    scanStatus.value = "qr_error";
    return;
  }

  try {
    if (!deviceReady.value) {
      await initDeviceIdentity().catch(() => {});
    }

    const res: ContactResolveOutput = await apiClient.contacts.resolve({
      shortId: cleanId,
      anonToken: getAnonToken() || undefined,
    });

    if (!mounted || scanStatus.value !== "resolving_qr") return;

    const resolvedShortId = res.shortId || cleanId;
    lastQrShortId = resolvedShortId;

    if (res.kind === "contact") {
      scannedContact.value = {
        shortId: resolvedShortId,
        displayName: res.displayName,
        mine: res.mine,
        status: res.existingChatId
          ? "connected"
          : res.requestPending
            ? "pending"
            : "idle",
        chatId: res.existingChatId ?? null,
      };
      scanStatus.value = "contact_scanned";
      return;
    }

    if ((res.claimLimitReached || res.locked) && !res.existingChatId && !res.mine) {
      claimedNoteInfo.value = {
        source: "qr",
        reason: res.locked ? "locked" : "claim_limit",
        claimLimit: res.claimLimit ?? undefined,
        claimsUsed: res.claimsUsed ?? undefined,
        shortId: resolvedShortId,
      };
      scanStatus.value = "already_claimed";
      return;
    }

    let bitmap: Uint8Array | undefined;
    if (res.doodleHex) {
      try {
        bitmap = unpackBitmap(hexToBytes(res.doodleHex), 64);
      } catch {
        bitmap = undefined;
      }
    }

    const noteTitle =
      normalizeNoteLabel(res.label) || `Note · ${resolvedShortId.toUpperCase()}`;

    if (res.locationLocked) {
      matchedCandidate.value = {
        codeId: resolvedShortId,
        title: "Location-Pinned Note",
        score: 1,
        rotation: 0,
        bitmap,
        scanSource: "qr",
        mine: res.mine,
        claimLimitReached: Boolean(res.claimLimitReached),
        claimLimit: res.claimLimit ?? undefined,
        claimsUsed: res.claimsUsed ?? undefined,
        location: {
          radiusM: res.radiusM ?? 300,
          distanceM: null,
          locationLabel: res.locationLabel ?? null,
        },
      };
      locationGate.value = {
        reason: "location_required",
        radiusM: res.radiusM ?? 300,
        distanceM: null,
        locationLabel: res.locationLabel ?? null,
      };
      scanStatus.value = "location_gate";
      return;
    }

    matchedCandidate.value = {
      codeId: resolvedShortId,
      title: noteTitle,
      message:
        res.message?.trim() ||
        (res.existingChatId ? "Conversation ready — open the chat below." : undefined),
      score: 1,
      rotation: 0,
      bitmap,
      scanSource: "qr",
      chatId: res.existingChatId ?? undefined,
      alreadyInChat: Boolean(res.existingChatId),
      mine: res.mine,
      claimLimitReached: Boolean(res.claimLimitReached),
      claimLimit: res.claimLimit ?? undefined,
      claimsUsed: res.claimsUsed ?? undefined,
      location: res.radiusM
        ? {
            radiusM: res.radiusM,
            distanceM: null,
            locationLabel: res.locationLabel ?? null,
          }
        : undefined,
    };
    scanStatus.value = "matched";
  } catch (err: unknown) {
    if (!mounted || scanStatus.value !== "resolving_qr") return;
    const isOffline =
      !isOnline.value ||
      isNetworkOfflineError(err) ||
      (err instanceof ApiClientError && err.isOffline);
    qrErrorOffline.value = isOffline;
    qrError.value = isOffline
      ? "You are currently offline — connect to open this QR code."
      : sanitizeErrorMessage(err, "This QR code has expired or is no longer available.");
    scanStatus.value = "qr_error";
  }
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
    if (!canAccessRadarSpaces.value) {
      toast.info("Spaces are not enabled in this release yet.");
      handledQr = false;
      return;
    }
    toast.success("Space QR detected");
    void navigateTo({ path: `/join/${target.poolId}`, query: target.search });
  } else if (target.kind === "note") {
    void resolveScannedQrNoteOrContact(target.shortId);
  }
}

async function tryRemoteMatch(
  queryBitmap: Uint8Array,
  orientationUncertain: boolean,
  force = false,
): Promise<"matched" | "offline" | "miss"> {
  if (!isOnline.value) {
    fileScanError.value =
      "You are currently offline — connect to the internet to verify and open this DropCode.";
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

    const res = await apiClient.notes.match({
      queryHex,
      orientationUncertain,
      lat: userCoords?.lat ?? null,
      lng: userCoords?.lng ?? null,
      anonToken: getAnonToken() || undefined,
    });

    if (!mounted || scanStatus.value !== "scanning" || scanMode.value !== "dropcode") return "offline";
    if (!res.matched) return "miss";
    if (res.status === "unlocked" && !res.shortId) return "miss";

    fileScanError.value = null;

    if (res.status === "already_claimed") {
      try {
        triggerHaptic(HAPTIC_PATTERNS.NO_MATCH);
      } catch {
        // ignore
      }
      stopCamera();
      claimedNoteInfo.value = {
        source: "dropcode",
        reason: "claim_limit",
        claimLimit: res.claimLimit,
        claimsUsed: res.claimsUsed,
        bitmap: queryBitmap,
      };
      scanStatus.value = "already_claimed";
      return "matched";
    }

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
        message: res.message ?? undefined,
        score: res.score ?? 1,
        rotation: res.rotation ?? 0,
        bitmap: queryBitmap,
        chatId: res.existingChatId ?? undefined,
        alreadyInChat: Boolean(res.existingChatId),
        mine: Boolean(res.mine),
        claimLimitReached: Boolean(res.claimLimitReached),
        claimLimit: res.claimLimit,
        claimsUsed: res.claimsUsed,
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

    const dist = res.status === "out_of_range" ? res.distanceM : null;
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
        "You are currently offline — connect to the internet to verify and open this DropCode.";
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
const qrLoopReady = computed(() => scanMode.value === "qr" || isWorkerReady.value);
const { decodeQrFrame } = useQrWorker();

const { videoDims } = useVisionLoop({
  enabled: visionEnabled,
  isVideoReady,
  isWorkerReady: qrLoopReady,
  videoRef,
  grabFrame,
  intervalMs: 1000 / 12,
  shouldSkipFrame: () => isBurstInProgress || handledQr || isUploadingFile.value,
  onFrame: async (frame, { dims, isStale }) => {
    if (scanMode.value === "qr") {
      const now = Date.now();
      if (now - lastQrScanAt < 180) {
        if ("close" in frame && typeof frame.close === "function") {
          try {
            frame.close();
          } catch {
            // ignore
          }
        }
        detection.value = null;
        return;
      }
      lastQrScanAt = now;
      const qrRaw = await decodeQrFrame(frame);
      if (isStale() || scanStatus.value !== "scanning" || scanMode.value !== "qr" || handledQr) {
        return;
      }
      if (qrRaw) {
        const target = parseScannedQrPayload(qrRaw);
        if (target) {
          routeToQrTarget(target);
          return;
        }
      }
      detection.value = null;
      return;
    }

    const res = await processFrame(frame, true, true, 64);
    if (isStale() || scanStatus.value !== "scanning" || scanMode.value !== "dropcode" || handledQr || !res) return;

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
          scanMode.value !== "dropcode" ||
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
            scanMode.value === "dropcode" &&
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
  claimedNoteInfo.value = null;
  scannedContact.value = null;
  contactConnecting.value = false;
  contactError.value = null;
  qrError.value = null;
  qrErrorOffline.value = false;
  locationGate.value = null;
  geoError.value = null;
  claimError.value = null;
  fileScanError.value = null;
  detection.value = null;
  lastQueryHex = null;
  lastQrShortId = null;
  noMatchFrames = 0;
  wasLocked = false;
  isBurstInProgress = false;
  isRemoteChecking = false;
  isBurstActive.value = false;
  scanStatus.value = "scanning";
}

async function handleSendContactRequest() {
  if (!scannedContact.value || contactConnecting.value) return;
  if (!isOnline.value) {
    contactError.value = "You are currently offline. Connect to add this contact.";
    return;
  }

  contactConnecting.value = true;
  contactError.value = null;

  try {
    if (!deviceReady.value) {
      await initDeviceIdentity().catch(() => {});
    }

    const res = await apiClient.contacts.request({
      shortId: scannedContact.value.shortId,
      anonToken: getAnonToken() || undefined,
    });

    if (!mounted || !scannedContact.value) return;

    if (res.status === "connected" && res.chatId) {
      scannedContact.value = {
        ...scannedContact.value,
        status: "connected",
        chatId: res.chatId,
      };
      toast.success("Contact added! Open the chat anytime.");
      void syncChats();
      return;
    }

    scannedContact.value = {
      ...scannedContact.value,
      status: "pending",
      chatId: null,
    };
    toast.success("Contact request sent!");
    void syncPendingRequests();
  } catch (err: unknown) {
    contactError.value = sanitizeErrorMessage(err, "Could not send connect request.");
  } finally {
    contactConnecting.value = false;
  }
}

async function handleVerifyLocation() {
  if (!matchedCandidate.value || (!lastQueryHex && !lastQrShortId)) return;

  isVerifyingGeo.value = true;
  geoError.value = null;

  try {
    const coords = await getCurrentCoords({ maximumAge: 15000 });
    userCoords = coords;

    if (lastQrShortId && matchedCandidate.value.scanSource === "qr") {
      const claimRes = await apiClient.notes.claim({
        shortId: lastQrShortId,
        anonToken: getAnonToken() || undefined,
        lat: coords.lat,
        lng: coords.lng,
      });
      if (claimRes?.chatId) {
        matchedCandidate.value = {
          ...matchedCandidate.value,
          chatId: claimRes.chatId,
          location: matchedCandidate.value.location
            ? {
                ...matchedCandidate.value.location,
                distanceM: 0,
              }
            : undefined,
        };
        locationGate.value = null;
        scanStatus.value = "matched";
        void syncChats();
        return;
      }
    }

    if (!lastQueryHex) return;

    const res = await apiClient.notes.match({
      queryHex: lastQueryHex.hex,
      orientationUncertain: lastQueryHex.orientationUncertain,
      lat: coords.lat,
      lng: coords.lng,
      anonToken: getAnonToken() || undefined,
    });
    if (!res.matched) {
      scanStatus.value = "no_match";
      return;
    }
    if (res.status === "already_claimed") {
      claimedNoteInfo.value = {
        source: "dropcode",
        reason: "claim_limit",
        claimLimit: res.claimLimit,
        claimsUsed: res.claimsUsed,
        bitmap: matchedCandidate.value?.bitmap,
      };
      locationGate.value = null;
      scanStatus.value = "already_claimed";
      return;
    }
    if (res.status === "unlocked" && res.shortId) {
      matchedCandidate.value = {
        ...matchedCandidate.value,
        codeId: res.shortId,
        title: res.title ?? matchedCandidate.value.title,
        message: res.message ?? undefined,
        chatId: res.existingChatId ?? matchedCandidate.value.chatId,
        alreadyInChat: Boolean(res.existingChatId),
        mine: Boolean(res.mine),
        claimLimitReached: Boolean(res.claimLimitReached),
        claimLimit: res.claimLimit,
        claimsUsed: res.claimsUsed,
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
      distanceM: res.status === "out_of_range" ? res.distanceM : null,
      locationLabel: res.locationLabel ?? null,
    };
  } catch (err: unknown) {
    if (getErrorStatusCode(err) === 409) {
      claimedNoteInfo.value = {
        source: matchedCandidate.value?.scanSource === "qr" || lastQrShortId ? "qr" : "dropcode",
        reason: "claim_limit",
        bitmap: matchedCandidate.value?.bitmap,
        shortId: matchedCandidate.value?.codeId ?? lastQrShortId ?? undefined,
      };
      locationGate.value = null;
      scanStatus.value = "already_claimed";
      return;
    }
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
  isUploadingFile.value = true;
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
        "No QR code detected in this photo. Switch to DropCode if scanning a hand-drawn DropCode.";
      return;
    }

    const workerReady = await waitUntilReady(6000);
    if (!workerReady) {
      fileScanError.value =
        "Camera vision engine is still loading — please try again in a moment.";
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
        "No 4-corner DropCode markers (○ or ■ top-left + 3 solid dots ●) detected in this photo.";
    }
  } catch (err: unknown) {
    fileScanError.value = sanitizeErrorMessage(err, "Failed to process image file.");
  } finally {
    isUploadingFile.value = false;
    input.value = "";
  }
}

async function handleOpenAnonymousThread() {
  if (!matchedCandidate.value?.codeId || claimingThread.value) return;
  if (matchedCandidate.value.chatId) {
    void navigateTo(`/chat/${matchedCandidate.value.chatId}`);
    return;
  }
  claimError.value = null;
  claimingThread.value = true;

  try {
    const res = await apiClient.notes.claim({
      shortId: matchedCandidate.value.codeId,
      anonToken: getAnonToken() || undefined,
      lat: userCoords?.lat ?? null,
      lng: userCoords?.lng ?? null,
    });
    if (res?.chatId) {
      void syncChats();
      void navigateTo(`/chat/${res.chatId}`);
      return;
    }
    void navigateTo("/chats");
  } catch (serverErr: unknown) {
    if (getErrorStatusCode(serverErr) === 409) {
      claimedNoteInfo.value = {
        source: matchedCandidate.value?.scanSource === "qr" ? "qr" : "dropcode",
        reason: "claim_limit",
        claimLimit: matchedCandidate.value?.claimLimit,
        claimsUsed: matchedCandidate.value?.claimsUsed,
        bitmap: matchedCandidate.value?.bitmap,
        shortId: matchedCandidate.value?.codeId,
      };
      scanStatus.value = "already_claimed";
      return;
    }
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
    toast.error("You are currently offline. Connect to claim a DropCode.");
    return;
  }
  claimingThread.value = true;
  claimError.value = null;

  try {
    const coords = userCoords ?? (await getCurrentCoords({ maximumAge: 30000 }).catch(() => null));
    userCoords = coords;

    const res = await apiClient.notes.claim({
      shortId: code,
      anonToken: getAnonToken() || undefined,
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
    if (getErrorStatusCode(err) === 409) {
      stopCamera();
      claimedNoteInfo.value = {
        source: "code",
        reason: "claim_limit",
        shortId: code,
      };
      scanStatus.value = "already_claimed";
      return;
    }
    toast.error(sanitizeErrorMessage(err, "Could not claim this code."));
  } finally {
    claimingThread.value = false;
  }
}

const scannerStatusLabel = computed(() => {
  if (scanMode.value === "qr") {
    return "Point at any DropNote QR code";
  }
  return isBurstActive.value
    ? "Capturing sharp burst…"
    : detection.value?.found
      ? "Matching against live DropCodes…"
      : "Point at 4-corner DropCode (○ + 3 ●)";
});
</script>

<template>
  <AppShell
    title="Scan"
    :subtitle="
      scanMode === 'qr'
        ? 'Scan Space, Contact, or Quick Note QR codes'
        : 'Scan hand-drawn 4-corner DropCodes'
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
        title="DropCode Guide"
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
            You&apos;re offline — camera detection for QR codes and DropCodes works locally, and you can connect to unlock a matched Note.
          </p>
        </div>

        <!-- DropCode Scan / QR Scan Switch -->
        <div
          role="tablist"
          aria-label="Scan mode"
          class="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-secondary p-1"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="scanMode === 'dropcode'"
            :class="[
              'theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-semibold',
              scanMode === 'dropcode'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-foreground/80 hover:text-foreground',
            ]"
            @click="switchScanMode('dropcode')"
          >
            <PenTool class="size-4" aria-hidden="true" />
            <span>DropCode</span>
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
            :detection="scanMode === 'dropcode' ? detection : null"
            :video-width="videoDims.width"
            :video-height="videoDims.height"
            :status-label="scannerStatusLabel"
            :has-multiple-cameras="hasMultipleCameras"
            :has-torch="hasTorch"
            :is-torch-on="isTorchOn"
            :has-zoom="hasZoom"
            :current-zoom="currentZoom"
            :is-auto-zoom-enabled="isAutoZoomEnabled"
            :show-guide-markers="scanMode === 'dropcode'"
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
              {{ scanMode === "qr" ? "Upload Photo of QR Code" : "Upload Photo of DropCode" }}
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
                <span>Have a 6-digit DropCode?</span>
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
            <span>Reads DropCodes, quick Notes, contact QRs, and venue posters.</span>
            <NuxtLink to="/drop/dropcode" class="shrink-0 font-semibold text-primary hover:underline">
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

        <div
          v-if="scanStatus === 'resolving_qr'"
          class="surface-card space-y-4 p-8 text-center"
        >
          <Loader2 class="mx-auto size-8 animate-spin text-primary" aria-hidden="true" />
          <div class="space-y-1">
            <h2 class="font-display text-lg font-bold text-foreground">Opening DropNote QR…</h2>
            <p class="text-xs text-muted-foreground">
              Checking Note or Profile details for this code.
            </p>
          </div>
          <button
            type="button"
            class="theme-motion inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
            @click="handleResetScan"
          >
            <RotateCcw class="size-3.5" aria-hidden="true" />
            <span>Cancel</span>
          </button>
        </div>

        <ScanContactCard
          v-if="scanStatus === 'contact_scanned' && scannedContact"
          :contact="scannedContact"
          :busy="contactConnecting"
          :error="contactError"
          @connect="handleSendContactRequest"
          @reset="handleResetScan"
        />

        <div
          v-if="scanStatus === 'qr_error'"
          class="surface-card space-y-4 border-2 border-border p-6 text-center"
        >
          <div class="space-y-1.5">
            <p class="text-xs font-bold uppercase tracking-wider text-primary">
              {{ qrErrorOffline ? "Offline" : "QR unavailable" }}
            </p>
            <h2 class="font-display text-lg font-bold text-foreground">
              {{ qrError || "Could not open this QR code." }}
            </h2>
          </div>

          <div class="space-y-2">
            <button
              v-if="qrErrorOffline && lastQrShortId"
              type="button"
              class="theme-motion flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-soft"
              @click="resolveScannedQrNoteOrContact(lastQrShortId)"
            >
              <span>Try Again</span>
            </button>
            <NuxtLink
              to="/chats"
              class="theme-motion flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
            >
              <MessagesSquare class="size-3.5" aria-hidden="true" />
              <span>Go to Chats</span>
            </NuxtLink>
            <button
              type="button"
              class="theme-motion flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
              @click="handleResetScan"
            >
              <RotateCcw class="size-3.5" aria-hidden="true" />
              <span>Scan Another QR</span>
            </button>
          </div>
        </div>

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

        <div
          v-if="scanStatus === 'already_claimed' && claimedNoteInfo"
          class="surface-card space-y-4 border-2 border-amber-500/45 p-6 text-center"
        >
          <div class="mx-auto grid size-14 place-items-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-500">
            <Lock class="size-7" aria-hidden="true" />
          </div>

          <div
            v-if="claimedNoteInfo.bitmap"
            class="mx-auto size-16 overflow-hidden rounded-2xl border border-amber-500/35 bg-zinc-900 p-1"
          >
            <BitmapCanvas
              :bitmap="claimedNoteInfo.bitmap"
              :grid-size="64"
              pixel-color="#f59e0b"
              bg-color="#171615"
              :show-border="false"
              fluid
              class="h-full w-full"
            />
          </div>

          <div class="space-y-1.5">
            <p class="text-xs font-bold uppercase tracking-wider text-amber-500">
              {{ claimedNoteInfo.reason === "locked" ? "Note Locked" : "Already Claimed" }}
            </p>
            <h2 class="font-display text-lg font-bold text-foreground">
              {{
                claimedNoteInfo.reason === "locked"
                  ? "This Note is locked"
                  : "This card has already been claimed"
              }}
            </h2>
            <p class="mx-auto max-w-sm text-xs leading-relaxed text-muted-foreground">
              <template v-if="claimedNoteInfo.reason === 'locked'">
                The creator locked this
                {{ claimedNoteInfo.source === "qr" ? "QR Note" : "DropCode" }}, so it can no longer
                accept new chats.
              </template>
              <template v-else>
                This
                {{
                  claimedNoteInfo.source === "qr"
                    ? "QR Note"
                    : claimedNoteInfo.source === "code"
                      ? "DropCode"
                      : "hand-drawn DropCode"
                }}
                has already reached its claim limit
                <template v-if="claimedNoteInfo.claimLimit != null">
                  ({{ claimedNoteInfo.claimsUsed ?? claimedNoteInfo.claimLimit }}/{{
                    claimedNoteInfo.claimLimit
                  }}
                  {{ claimedNoteInfo.claimLimit === 1 ? "slot" : "slots" }})
                </template>
                and cannot open a new chat. If you already opened this chat on this device, check
                your Chats tab.
              </template>
            </p>
          </div>

          <div class="space-y-2">
            <NuxtLink
              to="/chats"
              class="theme-motion flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-soft hover:opacity-95"
            >
              <MessagesSquare class="size-3.5" aria-hidden="true" />
              <span>Go to Chats</span>
            </NuxtLink>
            <button
              type="button"
              class="theme-motion flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
              @click="handleResetScan"
            >
              <RotateCcw class="size-3.5" aria-hidden="true" />
              <span>{{
                claimedNoteInfo.source === "qr" ? "Scan Another QR" : "Scan Another DropCode"
              }}</span>
            </button>
          </div>
        </div>

        <ScanNoMatchCard
          v-if="scanStatus === 'no_match'"
          :busy="claimingThread"
          @claim-code="handleClaimByCode"
          @reset="handleResetScan"
        />
      </div>

      <aside class="space-y-4 lg:col-span-5">
        <MarkerGuide v-if="showGuide" :default-expanded="true" />

        <div
          v-if="showGuide"
          class="surface-card space-y-1.5 border-primary/25 bg-primary/5 p-4 text-xs text-muted-foreground"
        >
          <p class="font-semibold text-foreground">On-screen QR &amp; safety</p>
          <p class="leading-relaxed">
            Chat and contact QRs on DropNote are designed for
            <strong class="text-foreground">on-screen</strong> scanning so you know the link was
            generated by <strong class="text-foreground">dropnote.ch</strong> (not recommended for
            printed handouts, since unknown printed QRs risk phishing). Anonymous does not mean
            unaccountable — accounts use private email and on-device Passkey verification (hidden
            from peers).
          </p>
        </div>

        <div v-if="canAccessRadarSpaces" class="surface-card space-y-2.5 p-4">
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
