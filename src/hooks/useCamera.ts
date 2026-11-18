import { useEffect, useRef, useState, useCallback } from 'react';
import { getSquaredDetectionBox, polygonArea, type Point } from '@/lib/drawcode';

export type CameraErrorType = 'denied' | 'no_camera' | 'unsupported' | 'error' | null;

function stopMediaStream(stream: MediaStream | null, turnOffTorch = false) {
  if (!stream) return;
  stream.getTracks().forEach((track) => {
    try {
      if (turnOffTorch && track.kind === 'video') {
        const cap = typeof track.getCapabilities === 'function' ? (track.getCapabilities() as any) : null;
        if (cap && 'torch' in cap) {
          void (track as any).applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
        }
      }
      track.stop();
    } catch {
      // ignore track stop failures
    }
  });
}

export function useCamera() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Lifecycle & async race guards
  const mountedRef = useRef(true);
  const sessionIdRef = useRef(0);
  const wantActiveRef = useRef(false);
  const pausedByVisibilityRef = useRef(false);

  const [isActive, setIsActive] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [error, setError] = useState<CameraErrorType>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const facingModeRef = useRef<'environment' | 'user'>('environment');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);

  const [hasTorch, setHasTorch] = useState(false);
  const hasTorchRef = useRef(false);
  const [isTorchOn, setIsTorchOn] = useState(false);
  const isTorchOnRef = useRef(false);

  // Optical / Digital Zoom capabilities for PWA & mobile devices
  const [hasZoom, setHasZoom] = useState(false);
  const hasZoomRef = useRef(false);
  const [zoomCapabilities, setZoomCapabilities] = useState<{ min: number; max: number; step: number } | null>(null);
  const zoomCapabilitiesRef = useRef<{ min: number; max: number; step: number } | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(1);
  const currentZoomRef = useRef<number>(1);
  const [isAutoZoomEnabled, setIsAutoZoomEnabled] = useState<boolean>(true);
  const isAutoZoomEnabledRef = useRef<boolean>(true);

  const lastZoomAdjustmentTimeRef = useRef<number>(0);
  const lastQuadSeenTimeRef = useRef<number>(Date.now());

  useEffect(() => {
    isAutoZoomEnabledRef.current = isAutoZoomEnabled;
  }, [isAutoZoomEnabled]);

  const clearVideoElement = useCallback((video: HTMLVideoElement | null) => {
    if (!video) return;
    video.onloadedmetadata = null;
    video.oncanplay = null;
    video.onloadeddata = null;
    try {
      video.pause();
    } catch {
      // ignore pause errors
    }
    if (video.srcObject) {
      video.srcObject = null;
    }
  }, []);

  // Safely play video element with muted & inline attributes for mobile policies
  const playVideoElement = useCallback((video: HTMLVideoElement) => {
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', 'true');
    video.setAttribute('webkit-playsinline', 'true');
    video.setAttribute('muted', 'true');
    video.setAttribute('autoplay', 'true');

    const tryPlay = () => {
      if (!video.srcObject || !mountedRef.current) return;
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            if (mountedRef.current && video.srcObject) {
              setIsVideoReady(true);
            }
          })
          .catch(() => {
            // Autoplay fallback handled by metadata/canplay events
          });
      }
    };

    video.onloadedmetadata = () => {
      if (mountedRef.current && video.srcObject) {
        setIsVideoReady(true);
        tryPlay();
      }
    };
    video.oncanplay = () => {
      if (mountedRef.current && video.srcObject) {
        setIsVideoReady(true);
        tryPlay();
      }
    };
    video.onloadeddata = () => {
      if (mountedRef.current && video.srcObject) {
        setIsVideoReady(true);
        tryPlay();
      }
    };

    tryPlay();
  }, []);

  // Callback ref: attaches stream the instant the <video> element enters the DOM
  const attachVideoRef = useCallback(
    (el: HTMLVideoElement | null) => {
      if (videoRef.current && videoRef.current !== el) {
        clearVideoElement(videoRef.current);
      }
      videoRef.current = el;
      if (el && streamRef.current) {
        if (el.srcObject !== streamRef.current) {
          el.srcObject = streamRef.current;
        }
        playVideoElement(el);
      }
    },
    [clearVideoElement, playVideoElement]
  );

  const releaseHardware = useCallback(() => {
    // Invalidate any pending getUserMedia request
    sessionIdRef.current++;

    if (streamRef.current) {
      stopMediaStream(streamRef.current, isTorchOnRef.current);
      streamRef.current = null;
    }

    clearVideoElement(videoRef.current);

    if (!mountedRef.current) return;

    isTorchOnRef.current = false;
    hasTorchRef.current = false;
    hasZoomRef.current = false;
    zoomCapabilitiesRef.current = null;
    currentZoomRef.current = 1;

    setIsActive(false);
    setIsLoading(false);
    setIsVideoReady(false);
    setIsTorchOn(false);
    setHasTorch(false);
    setHasZoom(false);
    setZoomCapabilities(null);
    setCurrentZoom(1);
  }, [clearVideoElement]);

  const stopCamera = useCallback(() => {
    wantActiveRef.current = false;
    pausedByVisibilityRef.current = false;
    releaseHardware();
  }, [releaseHardware]);

  const startCamera = useCallback(
    async (targetFacingMode?: 'environment' | 'user') => {
      const currentFacing = targetFacingMode || facingModeRef.current;
      if (targetFacingMode) {
        facingModeRef.current = targetFacingMode;
        setFacingMode(targetFacingMode);
      }

      wantActiveRef.current = true;
      pausedByVisibilityRef.current = false;
      const sessionId = ++sessionIdRef.current;

      setIsLoading(true);
      setIsVideoReady(false);
      setError(null);
      setErrorMessage(null);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (mountedRef.current && sessionIdRef.current === sessionId) {
          setError('unsupported');
          setErrorMessage('Camera access is not supported in this browser.');
          setIsLoading(false);
        }
        return;
      }

      // Stop any previously active stream cleanly
      if (streamRef.current) {
        stopMediaStream(streamRef.current, isTorchOnRef.current);
        streamRef.current = null;
      }
      isTorchOnRef.current = false;
      setIsTorchOn(false);

      try {
        let stream: MediaStream;
        try {
          // Preferred stream: rear camera, 720p max 1080p, 30fps cap for mobile thermals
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
          // Check before trying fallback in case stopCamera() or unmount occurred while awaiting permission
          if (!mountedRef.current || sessionIdRef.current !== sessionId) {
            return;
          }
          try {
            // Preserve facingMode if resolution constraints were rejected
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: { ideal: currentFacing } },
              audio: false,
            });
          } catch {
            if (!mountedRef.current || sessionIdRef.current !== sessionId) {
              return;
            }
            // Generic camera fallback for single-webcam devices
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          }
        }

        // CRITICAL: If unmounted or stopCamera() was called while awaiting getUserMedia, release immediately!
        if (!mountedRef.current || sessionIdRef.current !== sessionId) {
          stopMediaStream(stream, false);
          return;
        }

        streamRef.current = stream;

        // Attach stream to current video element if in DOM
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          playVideoElement(videoRef.current);
        }

        // Check multiple cameras (available once permission is granted)
        if (navigator.mediaDevices.enumerateDevices) {
          navigator.mediaDevices
            .enumerateDevices()
            .then((devices) => {
              if (!mountedRef.current || sessionIdRef.current !== sessionId) return;
              const videoInputs = devices.filter((d) => d.kind === 'videoinput');
              setHasMultipleCameras(videoInputs.length > 1);
            })
            .catch(() => {});
        }

        // Configure continuous autofocus, torch, and zoom capabilities
        const track = stream.getVideoTracks()[0];
        if (track) {
          try {
            const capabilities: any = typeof track.getCapabilities === 'function' ? track.getCapabilities() : {};

            // Request continuous autofocus when hardware supports it for crisp paper edges
            if (
              capabilities &&
              Array.isArray(capabilities.focusMode) &&
              capabilities.focusMode.includes('continuous')
            ) {
              void (track as any)
                .applyConstraints({ advanced: [{ focusMode: 'continuous' }] })
                .catch(() => {});
            }

            const torchSupported = Boolean(capabilities && 'torch' in capabilities);
            hasTorchRef.current = torchSupported;
            setHasTorch(torchSupported);

            if (capabilities && 'zoom' in capabilities && capabilities.zoom) {
              const zMin = typeof capabilities.zoom.min === 'number' ? capabilities.zoom.min : 1;
              const zMax = typeof capabilities.zoom.max === 'number' ? capabilities.zoom.max : 1;
              const zStep = typeof capabilities.zoom.step === 'number' ? capabilities.zoom.step : 0.1;
              if (zMax > 1.05) {
                const caps = { min: zMin, max: zMax, step: zStep };
                hasZoomRef.current = true;
                zoomCapabilitiesRef.current = caps;
                setHasZoom(true);
                setZoomCapabilities(caps);

                const settings: any = typeof track.getSettings === 'function' ? track.getSettings() : {};
                const initialZoom = settings && typeof settings.zoom === 'number' ? settings.zoom : zMin;
                currentZoomRef.current = initialZoom;
                setCurrentZoom(initialZoom);
              } else {
                hasZoomRef.current = false;
                zoomCapabilitiesRef.current = null;
                currentZoomRef.current = 1;
                setHasZoom(false);
                setZoomCapabilities(null);
                setCurrentZoom(1);
              }
            } else {
              hasZoomRef.current = false;
              zoomCapabilitiesRef.current = null;
              currentZoomRef.current = 1;
              setHasZoom(false);
              setZoomCapabilities(null);
              setCurrentZoom(1);
            }
          } catch {
            hasTorchRef.current = false;
            hasZoomRef.current = false;
            zoomCapabilitiesRef.current = null;
            currentZoomRef.current = 1;
            setHasTorch(false);
            setHasZoom(false);
            setZoomCapabilities(null);
            setCurrentZoom(1);
          }
        }

        setIsActive(true);
        setIsLoading(false);
      } catch (err: any) {
        if (!mountedRef.current || sessionIdRef.current !== sessionId) {
          return;
        }
        if (
          err?.name === 'NotAllowedError' ||
          err?.name === 'PermissionDeniedError' ||
          err?.name === 'NotFoundError' ||
          err?.name === 'DevicesNotFoundError'
        ) {
          console.warn('Camera unavailable:', err?.name);
        } else {
          console.error('Camera startup error:', err);
        }
        setIsActive(false);
        setIsLoading(false);

        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          setError('denied');
          setErrorMessage('Camera permission denied. Allow camera access in your browser settings.');
        } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
          setError('no_camera');
          setErrorMessage('No camera detected on this device.');
        } else {
          setError('error');
          setErrorMessage(err?.message || 'Unable to start camera.');
        }
      }
    },
    [playVideoElement]
  );

  const switchCamera = useCallback(async () => {
    const nextFacing = facingModeRef.current === 'environment' ? 'user' : 'environment';
    facingModeRef.current = nextFacing;
    setFacingMode(nextFacing);
    if (wantActiveRef.current) {
      await startCamera(nextFacing);
    }
  }, [startCamera]);

  // Synchronize stream attachment when isActive turns true
  useEffect(() => {
    if (isActive && videoRef.current && streamRef.current) {
      const video = videoRef.current;
      if (video.srcObject !== streamRef.current) {
        video.srcObject = streamRef.current;
      }
      playVideoElement(video);
    }
  }, [isActive, playVideoElement]);

  const toggleTorch = useCallback(async () => {
    if (!streamRef.current || !hasTorchRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;

    try {
      const nextState = !isTorchOnRef.current;
      await (track as any).applyConstraints({
        advanced: [{ torch: nextState }],
      });
      isTorchOnRef.current = nextState;
      setIsTorchOn(nextState);
    } catch (err) {
      console.warn('Torch toggle error:', err);
    }
  }, []);

  const setZoom = useCallback(async (targetZoom: number) => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;

    const caps = zoomCapabilitiesRef.current;
    try {
      const minZ = caps?.min ?? 1;
      const maxZ = caps?.max ?? 1;
      const clamped = Math.max(minZ, Math.min(maxZ, targetZoom));
      await (track as any).applyConstraints({
        advanced: [{ zoom: clamped }],
      });
      currentZoomRef.current = clamped;
      setCurrentZoom(clamped);
    } catch (err) {
      console.warn('Camera zoom adjustment error:', err);
    }
  }, []);

  const adjustAutoZoom = useCallback(
    async (corners: Point[] | null, videoWidth: number, videoHeight: number) => {
      const caps = zoomCapabilitiesRef.current;
      if (!hasZoomRef.current || !isAutoZoomEnabledRef.current || !caps || caps.max <= 1.05) {
        return;
      }

      const now = Date.now();
      const zoomNow = currentZoomRef.current;

      // No marker corners found
      if (!corners || corners.length !== 4) {
        if (now - lastQuadSeenTimeRef.current > 3500 && zoomNow > caps.min + 0.1) {
          if (now - lastZoomAdjustmentTimeRef.current > 1000) {
            lastZoomAdjustmentTimeRef.current = now;
            await setZoom(caps.min);
          }
        }
        return;
      }

      lastQuadSeenTimeRef.current = now;

      // Throttle adjustments so autofocus settles smoothly
      if (now - lastZoomAdjustmentTimeRef.current < 700) {
        return;
      }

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
          lastZoomAdjustmentTimeRef.current = now;
          await setZoom(targetZoom);
        }
      } else if (areaRatio > 0.62) {
        const targetZoom = Math.max(caps.min, zoomNow * 0.75);
        if (zoomNow - targetZoom >= 0.2) {
          lastZoomAdjustmentTimeRef.current = now;
          await setZoom(targetZoom);
        }
      }
    },
    [setZoom]
  );

  // Capture current video frame as an ImageBitmap or ImageData with canvas fallback
  const grabFrame = useCallback(async (): Promise<ImageBitmap | ImageData | null> => {
    const video = videoRef.current;
    if (!video || !streamRef.current || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }

    const vw = video.videoWidth;
    const vh = video.videoHeight;

    if (typeof createImageBitmap === 'function' && typeof OffscreenCanvas !== 'undefined') {
      try {
        return await createImageBitmap(video);
      } catch {
        // Fallback to canvas
      }
    }

    try {
      if (!captureCanvasRef.current) {
        captureCanvasRef.current = document.createElement('canvas');
      }
      const canvas = captureCanvasRef.current;
      if (canvas.width !== vw || canvas.height !== vh) {
        canvas.width = vw;
        canvas.height = vh;
      }
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0);
        if (typeof createImageBitmap === 'function' && typeof OffscreenCanvas !== 'undefined') {
          try {
            return await createImageBitmap(canvas);
          } catch {
            // return ImageData directly
          }
        }
        return ctx.getImageData(0, 0, vw, vh);
      }
    } catch (err) {
      console.warn('Canvas fallback frame grab error:', err);
    }
    return null;
  }, []);

  /**
   * Captures rapid sequential snapshots spaced by a short delay for Lucky Imaging.
   * Aborts cleanly and closes partial ImageBitmaps if camera is stopped or unmounted mid-burst.
   */
  const grabBurstFrames = useCallback(
    async (count = 3, intervalMs = 40): Promise<ImageBitmap[]> => {
      const burstSessionId = sessionIdRef.current;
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
        if (!mountedRef.current || sessionIdRef.current !== burstSessionId || !streamRef.current) {
          closeAll();
          return [];
        }

        const frame = await grabFrame();
        if (!mountedRef.current || sessionIdRef.current !== burstSessionId || !streamRef.current) {
          if (frame && 'close' in frame && typeof frame.close === 'function') {
            try {
              frame.close();
            } catch {
              // ignore
            }
          }
          closeAll();
          return [];
        }

        if (frame && 'close' in frame && typeof frame.close === 'function') {
          frames.push(frame as ImageBitmap);
        } else if (frame && 'data' in frame && typeof createImageBitmap === 'function') {
          try {
            const bmp = await createImageBitmap(frame);
            if (!mountedRef.current || sessionIdRef.current !== burstSessionId || !streamRef.current) {
              bmp.close();
              closeAll();
              return [];
            }
            frames.push(bmp);
          } catch {
            // skip non-bitmap fallback frame
          }
        }

        if (i < count - 1 && intervalMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, intervalMs));
        }
      }

      return frames;
    },
    [grabFrame]
  );

  // Release camera on tab hide / pagehide / unmount and resume only if it was active before hiding
  useEffect(() => {
    mountedRef.current = true;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (wantActiveRef.current) {
          pausedByVisibilityRef.current = true;
          releaseHardware();
        }
      } else if (document.visibilityState === 'visible') {
        if (pausedByVisibilityRef.current && wantActiveRef.current && mountedRef.current) {
          pausedByVisibilityRef.current = false;
          void startCamera(facingModeRef.current);
        }
      }
    };

    const handlePageHide = () => {
      wantActiveRef.current = false;
      pausedByVisibilityRef.current = false;
      releaseHardware();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      mountedRef.current = false;
      wantActiveRef.current = false;
      pausedByVisibilityRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      releaseHardware();
    };
  }, [releaseHardware, startCamera]);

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
