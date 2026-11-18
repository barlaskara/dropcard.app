import { useEffect, useRef, useState, type RefObject } from "react";

export interface VisionDims {
  width: number;
  height: number;
}

/**
 * Coordinates the periodic OpenCV vision frame loop across DrawCode Drop, Scan, and Debug views.
 * Tracks live video dimensions, cancels stale frames across state transitions, and cleans up timers.
 */
export function useVisionLoop({
  enabled,
  isVideoReady,
  isWorkerReady,
  videoRef,
  grabFrame,
  intervalMs = 100,
  shouldSkipFrame,
  onFrame,
}: {
  enabled: boolean;
  isVideoReady: boolean;
  isWorkerReady: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  grabFrame: () => Promise<ImageBitmap | ImageData | null>;
  intervalMs?: number;
  shouldSkipFrame?: () => boolean;
  onFrame: (
    frame: ImageBitmap | ImageData,
    ctx: { dims: VisionDims; isStale: () => boolean },
  ) => Promise<void>;
}) {
  const [videoDims, setVideoDims] = useState<VisionDims>({ width: 0, height: 0 });
  const dimsRef = useRef<VisionDims>({ width: 0, height: 0 });
  const genRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  const shouldSkipRef = useRef(shouldSkipFrame);
  shouldSkipRef.current = shouldSkipFrame;

  const readyRef = useRef({ isVideoReady, isWorkerReady });
  readyRef.current = { isVideoReady, isWorkerReady };

  useEffect(() => {
    if (!enabled) return;

    const generation = ++genRef.current;

    const tick = async () => {
      if (generation !== genRef.current) return;

      const video = videoRef.current;
      if (
        video &&
        video.videoWidth > 0 &&
        (dimsRef.current.width !== video.videoWidth ||
          dimsRef.current.height !== video.videoHeight)
      ) {
        const next = { width: video.videoWidth, height: video.videoHeight };
        dimsRef.current = next;
        setVideoDims(next);
      }

      const { isVideoReady: vReady, isWorkerReady: wReady } = readyRef.current;
      if (vReady && wReady && !shouldSkipRef.current?.()) {
        const frame = await grabFrame();
        if (generation !== genRef.current) {
          if (frame && "close" in frame) {
            try {
              frame.close();
            } catch {
              // ignore
            }
          }
          return;
        }
        if (frame) {
          try {
            await onFrameRef.current(frame, {
              dims: dimsRef.current,
              isStale: () => generation !== genRef.current,
            });
          } catch {
            // ignore transient frame processing error
          }
        }
      }

      if (generation === genRef.current) {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          void tick();
        }, intervalMs);
      }
    };

    void tick();

    return () => {
      genRef.current = generation + 1;
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [enabled, intervalMs, videoRef, grabFrame]);

  return { videoDims, setVideoDims };
}
