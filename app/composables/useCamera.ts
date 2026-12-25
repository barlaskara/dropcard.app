import { onMounted, onUnmounted, ref, watch } from "vue";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { getSquaredDetectionBox, polygonArea, type Point } from "@dropnote/vision-core";

export type CameraErrorType = "denied" | "no_camera" | "unsupported" | "error" | null;

function stopMediaStream(stream: MediaStream | null, turnOffTorch = false) {
  if (!stream) return;
  stream.getTracks().forEach((track) => {
    try {
      if (turnOffTorch && track.kind === "video") {
        const cap =
          typeof track.getCapabilities === "function" ? (track.getCapabilities() as any) : null;
        if (cap && "torch" in cap) {
          void (track as any).applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
        }
      }
      track.stop();
    } catch {
      // ignore
    }
  });
}

export function useCamera() {
  const videoRef = ref<HTMLVideoElement | null>(null);
  let streamRef: MediaStream | null = null;
  let captureCanvasRef: HTMLCanvasElement | null = null;

  let mounted = true;
  let sessionIdRef = 0;
  let wantActiveRef = false;
  let pausedByVisibilityRef = false;

  const isActive = ref(false);
  const isLoading = ref(false);
  const isVideoReady = ref(false);
  const error = ref<CameraErrorType>(null);
  const errorMessage = ref<string | null>(null);

  const facingMode = ref<"environment" | "user">("environment");
  const hasMultipleCameras = ref(false);

  const hasTorch = ref(false);
  const isTorchOn = ref(false);

  const hasZoom = ref(false);
  const zoomCapabilities = ref<{ min: number; max: number; step: number } | null>(null);
  const currentZoom = ref(1);
  const isAutoZoomEnabled = ref(false); // off by default; user opts in via camera overlay toggle

  let lastZoomAdjustmentTime = 0;
  let lastQuadSeenTime = Date.now();

  function clearVideoElement(video: HTMLVideoElement | null) {
    if (!video) return;
    video.onloadedmetadata = null;
    video.oncanplay = null;
    video.onloadeddata = null;
    try {
      video.pause();
    } catch {
      // ignore
    }
    if (video.srcObject) {
      video.srcObject = null;
    }
  }

  function playVideoElement(video: HTMLVideoElement) {
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "true");
    video.setAttribute("webkit-playsinline", "true");
    video.setAttribute("muted", "true");
    video.setAttribute("autoplay", "true");

    const tryPlay = () => {
      if (!video.srcObject || !mounted) return;
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            if (mounted && video.srcObject) {
              isVideoReady.value = true;
            }
          })
          .catch(() => {});
      }
    };

    video.onloadedmetadata = () => {
      if (mounted && video.srcObject) {
        isVideoReady.value = true;
        tryPlay();
      }
    };
    video.oncanplay = () => {
      if (mounted && video.srcObject) {
        isVideoReady.value = true;
        tryPlay();
      }
    };
    video.onloadeddata = () => {
      if (mounted && video.srcObject) {
        isVideoReady.value = true;
        tryPlay();
      }
    };

    tryPlay();
  }

  function attachVideoRef(el: unknown) {
    const videoEl = el instanceof HTMLVideoElement ? el : null;
    if (videoRef.value && videoRef.value !== videoEl) {
      clearVideoElement(videoRef.value);
    }
    videoRef.value = videoEl;
    if (videoEl && streamRef) {
      if (videoEl.srcObject !== streamRef) {
        videoEl.srcObject = streamRef;
      }
      playVideoElement(videoEl);
    }
  }

  function releaseHardware() {
    sessionIdRef++;
    if (streamRef) {
      stopMediaStream(streamRef, isTorchOn.value);
      streamRef = null;
    }
    clearVideoElement(videoRef.value);
    if (!mounted) return;
    isActive.value = false;
    isLoading.value = false;
    isVideoReady.value = false;
    isTorchOn.value = false;
    hasTorch.value = false;
    hasZoom.value = false;
    zoomCapabilities.value = null;
    currentZoom.value = 1;
  }

  function stopCamera() {
    wantActiveRef = false;
    pausedByVisibilityRef = false;
    releaseHardware();
  }

  async function startCamera(targetFacingMode?: "environment" | "user") {
    const currentFacing = targetFacingMode || facingMode.value;
    if (targetFacingMode) {
      facingMode.value = targetFacingMode;
    }

    wantActiveRef = true;
    pausedByVisibilityRef = false;
    const sessionId = ++sessionIdRef;

    isLoading.value = true;
    isVideoReady.value = false;
    error.value = null;
    errorMessage.value = null;

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      if (mounted && sessionIdRef === sessionId) {
        error.value = "unsupported";
        errorMessage.value = "Camera access is not supported in this browser.";
        isLoading.value = false;
      }
      return;
    }

    if (streamRef) {
      stopMediaStream(streamRef, isTorchOn.value);
      streamRef = null;
    }
    isTorchOn.value = false;

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: currentFacing },
            width: { ideal: 1280, max: 1920 },
            height: { ideal: 720, max: 1080 },
            frameRate: { ideal: 30, max: 30 },
          },
          audio: false,
        });
      } catch {
        if (!mounted || sessionIdRef !== sessionId) return;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: currentFacing } },
            audio: false,
          });
        } catch {
          if (!mounted || sessionIdRef !== sessionId) return;
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      }

      if (!mounted || sessionIdRef !== sessionId) {
        stopMediaStream(stream, false);
        return;
      }

      streamRef = stream;

      if (videoRef.value) {
        videoRef.value.srcObject = stream;
        playVideoElement(videoRef.value);
      }

      if (navigator.mediaDevices.enumerateDevices) {
        navigator.mediaDevices
          .enumerateDevices()
          .then((devices) => {
            if (!mounted || sessionIdRef !== sessionId) return;
            hasMultipleCameras.value = devices.filter((d) => d.kind === "videoinput").length > 1;
          })
          .catch(() => {});
      }

      const track = stream.getVideoTracks()[0];
      if (track) {
        try {
          const capabilities: any =
            typeof track.getCapabilities === "function" ? track.getCapabilities() : {};

          if (
            capabilities &&
            Array.isArray(capabilities.focusMode) &&
            capabilities.focusMode.includes("continuous")
          ) {
            void (track as any)
              .applyConstraints({ advanced: [{ focusMode: "continuous" }] })
              .catch(() => {});
          }

          hasTorch.value = Boolean(capabilities && "torch" in capabilities);

          if (capabilities && "zoom" in capabilities && capabilities.zoom) {
            const zMin = typeof capabilities.zoom.min === "number" ? capabilities.zoom.min : 1;
            const zMax = typeof capabilities.zoom.max === "number" ? capabilities.zoom.max : 1;
            const zStep = typeof capabilities.zoom.step === "number" ? capabilities.zoom.step : 0.1;
            if (zMax > 1.05) {
              hasZoom.value = true;
              zoomCapabilities.value = { min: zMin, max: zMax, step: zStep };
              const settings: any =
                typeof track.getSettings === "function" ? track.getSettings() : {};
              currentZoom.value = settings && typeof settings.zoom === "number" ? settings.zoom : zMin;
            } else {
              hasZoom.value = false;
              zoomCapabilities.value = null;
              currentZoom.value = 1;
            }
          } else {
            hasZoom.value = false;
            zoomCapabilities.value = null;
            currentZoom.value = 1;
          }
        } catch {
          hasTorch.value = false;
          hasZoom.value = false;
          zoomCapabilities.value = null;
          currentZoom.value = 1;
        }
      }

      isActive.value = true;
      isLoading.value = false;
    } catch (err: any) {
      if (!mounted || sessionIdRef !== sessionId) return;
      isActive.value = false;
      isLoading.value = false;
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        error.value = "denied";
        errorMessage.value = "Camera permission denied. Allow camera access in your browser settings.";
      } else if (err?.name === "NotFoundError" || err?.name === "DevicesNotFoundError") {
        error.value = "no_camera";
        errorMessage.value = "No camera detected on this device.";
      } else {
        error.value = "error";
        errorMessage.value = sanitizeErrorMessage(err, "Unable to start camera.");
      }
    }
  }

  async function switchCamera() {
    const nextFacing = facingMode.value === "environment" ? "user" : "environment";
    facingMode.value = nextFacing;
    if (wantActiveRef) {
      await startCamera(nextFacing);
    }
  }

  watch(isActive, (active) => {
    if (active && videoRef.value && streamRef) {
      if (videoRef.value.srcObject !== streamRef) {
        videoRef.value.srcObject = streamRef;
      }
      playVideoElement(videoRef.value);
    }
  });

  async function toggleTorch() {
    if (!streamRef || !hasTorch.value) return;
    const track = streamRef.getVideoTracks()[0];
    if (!track) return;
    try {
      const nextState = !isTorchOn.value;
      await (track as any).applyConstraints({ advanced: [{ torch: nextState }] });
      isTorchOn.value = nextState;
    } catch {
      // ignore
    }
  }

  async function setZoom(targetZoom: number) {
    if (!streamRef) return;
    const track = streamRef.getVideoTracks()[0];
    if (!track) return;
    const caps = zoomCapabilities.value;
    try {
      const clamped = Math.max(caps?.min ?? 1, Math.min(caps?.max ?? 1, targetZoom));
      await (track as any).applyConstraints({ advanced: [{ zoom: clamped }] });
      currentZoom.value = clamped;
    } catch {
      // ignore
    }
  }

  async function adjustAutoZoom(corners: Point[] | null, videoWidth: number, videoHeight: number) {
    const caps = zoomCapabilities.value;
    if (!hasZoom.value || !isAutoZoomEnabled.value || !caps || caps.max <= 1.05) return;

    const now = Date.now();
    const zoomNow = currentZoom.value;

    if (!corners || corners.length !== 4) {
      if (now - lastQuadSeenTime > 3500 && zoomNow > caps.min + 0.1) {
        if (now - lastZoomAdjustmentTime > 1000) {
          lastZoomAdjustmentTime = now;
          await setZoom(caps.min);
        }
      }
      return;
    }

    lastQuadSeenTime = now;
    if (now - lastZoomAdjustmentTime < 700) return;

    const { width: boxSize } = getSquaredDetectionBox(videoWidth, videoHeight);
    const boxArea = boxSize * boxSize;
    if (boxArea <= 0) return;

    const quadArea = polygonArea(corners);
    const areaRatio = quadArea / boxArea;

    if (areaRatio < 0.11 && areaRatio > 0.005) {
      const targetRatio = 0.28;
      const scaleFactor = Math.min(1.8, Math.sqrt(targetRatio / areaRatio));
      const maxSafeZoom = Math.min(caps.max, 3.0);
      const targetZoom = Math.min(maxSafeZoom, zoomNow * scaleFactor);
      if (targetZoom - zoomNow >= 0.2) {
        lastZoomAdjustmentTime = now;
        await setZoom(targetZoom);
      }
    } else if (areaRatio > 0.62) {
      const targetZoom = Math.max(caps.min, zoomNow * 0.75);
      if (zoomNow - targetZoom >= 0.2) {
        lastZoomAdjustmentTime = now;
        await setZoom(targetZoom);
      }
    }
  }

  async function grabFrame(): Promise<ImageBitmap | ImageData | null> {
    const video = videoRef.value;
    if (!video || !streamRef || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }
    const vw = video.videoWidth;
    const vh = video.videoHeight;

    if (typeof createImageBitmap === "function" && typeof OffscreenCanvas !== "undefined") {
      try {
        return await createImageBitmap(video);
      } catch {
        // Fallback
      }
    }

    try {
      if (!captureCanvasRef) {
        captureCanvasRef = document.createElement("canvas");
      }
      if (captureCanvasRef.width !== vw || captureCanvasRef.height !== vh) {
        captureCanvasRef.width = vw;
        captureCanvasRef.height = vh;
      }
      const ctx = captureCanvasRef.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0);
        if (typeof createImageBitmap === "function" && typeof OffscreenCanvas !== "undefined") {
          try {
            return await createImageBitmap(captureCanvasRef);
          } catch {
            // fallback
          }
        }
        return ctx.getImageData(0, 0, vw, vh);
      }
    } catch {
      // ignore
    }
    return null;
  }

  async function grabBurstFrames(count = 3, intervalMs = 40): Promise<ImageBitmap[]> {
    const burstSessionId = sessionIdRef;
    const frames: ImageBitmap[] = [];

    const closeAll = () => {
      for (const f of frames) {
        try {
          f.close();
        } catch {
          // ignore
        }
      }
    };

    for (let i = 0; i < count; i++) {
      if (!mounted || sessionIdRef !== burstSessionId || !streamRef) {
        closeAll();
        return [];
      }

      const frame = await grabFrame();
      if (!mounted || sessionIdRef !== burstSessionId || !streamRef) {
        if (frame && "close" in frame && typeof frame.close === "function") {
          try {
            frame.close();
          } catch {
            // ignore
          }
        }
        closeAll();
        return [];
      }

      if (frame && "close" in frame && typeof frame.close === "function") {
        frames.push(frame as ImageBitmap);
      } else if (frame && "data" in frame && typeof createImageBitmap === "function") {
        try {
          const bmp = await createImageBitmap(frame);
          if (!mounted || sessionIdRef !== burstSessionId || !streamRef) {
            bmp.close();
            closeAll();
            return [];
          }
          frames.push(bmp);
        } catch {
          // skip
        }
      }

      if (i < count - 1 && intervalMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
    }

    return frames;
  }

  const handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      if (wantActiveRef) {
        pausedByVisibilityRef = true;
        releaseHardware();
      }
    } else if (document.visibilityState === "visible") {
      if (pausedByVisibilityRef && wantActiveRef && mounted) {
        pausedByVisibilityRef = false;
        void startCamera(facingMode.value);
      }
    }
  };

  const handlePageHide = () => {
    wantActiveRef = false;
    pausedByVisibilityRef = false;
    releaseHardware();
  };

  onMounted(() => {
    mounted = true;
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
  });

  onUnmounted(() => {
    mounted = false;
    wantActiveRef = false;
    pausedByVisibilityRef = false;
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", handlePageHide);
    }
    releaseHardware();
  });

  function setIsAutoZoomEnabled(enabled: boolean) {
    isAutoZoomEnabled.value = enabled;
  }

  return {
    videoRef,
    attachVideoRef,
    isActive,
    isLoading,
    isVideoReady,
    error,
    errorMessage,
    facingMode,
    hasMultipleCameras,
    switchCamera,
    hasTorch,
    isTorchOn,
    hasZoom,
    zoomCapabilities,
    currentZoom,
    isAutoZoomEnabled,
    setIsAutoZoomEnabled,
    setZoom,
    adjustAutoZoom,
    startCamera,
    stopCamera,
    toggleTorch,
    grabFrame,
    grabBurstFrames,
  };
}
