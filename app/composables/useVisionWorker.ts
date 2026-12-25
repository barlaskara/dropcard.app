import { onUnmounted, ref } from "vue";
import type {
  GridSize,
  MarkerDetectionResult,
  NormalizationResult,
  Point,
} from "@dropnote/vision-core";

export interface ProcessFrameResult {
  detection: MarkerDetectionResult;
  normalization: NormalizationResult | null;
}

export interface ProcessBurstResult {
  success: boolean;
  bestResult?: NormalizationResult;
  orientationUncertain?: boolean;
  topCandidatesCount?: number;
  error?: string;
}

export function useVisionWorker() {
  let worker: Worker | null = null;
  const isReady = ref(false);
  const isLoading = ref(false);
  const error = ref<string | null>(null);
  const workerLatency = ref(0);
  const isBusy = ref(false);

  const pendingRequests = new Map<string, { resolve: (res: any) => void; reject: (err: any) => void }>();
  let reqIdCounter = 0;
  const startTimeMap = new Map<string, number>();

  function initWorker() {
    if (typeof window === "undefined" || worker) return;
    isLoading.value = true;
    error.value = null;

    try {
      const w = new Worker(new URL("../workers/vision.worker.ts", import.meta.url), {
        type: "module",
      });

      w.onmessage = (e: MessageEvent) => {
        const { type, id, ready, detection, normalization, error: errMsg } = e.data;

        if (type === "ready" || (type === "init_complete" && ready)) {
          isReady.value = true;
          isLoading.value = false;
        }

        if (type === "error") {
          error.value =
            typeof errMsg === "string" && !/https?:|at \S+/i.test(errMsg)
              ? errMsg
              : "Camera vision initialization failed.";
          isLoading.value = false;
        }

        if (id && pendingRequests.has(id)) {
          const startTime = startTimeMap.get(id);
          if (startTime) {
            workerLatency.value = Math.round(performance.now() - startTime);
            startTimeMap.delete(id);
          }
          const { resolve, reject } = pendingRequests.get(id)!;
          pendingRequests.delete(id);
          isBusy.value = false;

          if (type === "frame_result") {
            resolve({ detection, normalization });
          } else if (type === "normalize_result") {
            resolve(normalization);
          } else if (type === "burst_result") {
            resolve({
              success: Boolean(e.data.success),
              bestResult: e.data.bestResult,
              orientationUncertain: Boolean(e.data.orientationUncertain),
              topCandidatesCount: e.data.topCandidatesCount,
              error: e.data.error,
            } satisfies ProcessBurstResult);
          } else {
            reject(new Error(errMsg || e.data.error || "Worker error"));
          }
        }
      };

      w.onerror = (err) => {
        console.error("Vision worker error:", err);
        error.value = "Vision worker failed to initialize";
        isLoading.value = false;
        isBusy.value = false;
        pendingRequests.forEach(({ reject }) => reject(new Error("Vision worker error")));
        pendingRequests.clear();
        startTimeMap.clear();
      };

      w.postMessage({ type: "init" });
      worker = w;
    } catch {
      error.value = "Failed to initialize camera vision worker.";
      isLoading.value = false;
    }
  }

  async function processFrame(
    frame: ImageBitmap | ImageData,
    doNormalize = false,
    limitToSquaredBox = true,
    gridSize: GridSize = 64,
  ): Promise<ProcessFrameResult | null> {
    if (!worker || !isReady.value || isBusy.value) {
      if ("close" in frame && typeof frame.close === "function") {
        try {
          frame.close();
        } catch {
          // ignore
        }
      }
      return null;
    }

    if ("width" in frame && (frame.width === 0 || frame.height === 0)) {
      return null;
    }

    isBusy.value = true;
    const id = `req-${++reqIdCounter}`;
    startTimeMap.set(id, performance.now());

    return new Promise<ProcessFrameResult>((resolve, reject) => {
      pendingRequests.set(id, { resolve, reject });
      try {
        if ("data" in frame) {
          worker!.postMessage(
            {
              type: "process_frame",
              id,
              data: { imageData: frame, doNormalize, limitToSquaredBox, gridSize },
            },
            [frame.data.buffer],
          );
        } else {
          if (typeof OffscreenCanvas === "undefined") {
            try {
              const maxDim = 640;
              const scale = Math.min(maxDim / frame.width, maxDim / frame.height, 1.0);
              const procW = Math.round(frame.width * scale);
              const procH = Math.round(frame.height * scale);

              const canvas = document.createElement("canvas");
              canvas.width = procW;
              canvas.height = procH;
              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              if (!ctx) throw new Error("2D canvas context not available");
              ctx.drawImage(frame, 0, 0, procW, procH);
              const imgData = ctx.getImageData(0, 0, procW, procH);
              try {
                frame.close();
              } catch {
                // ignore
              }
              worker!.postMessage(
                {
                  type: "process_frame",
                  id,
                  data: { imageData: imgData, doNormalize, limitToSquaredBox, gridSize },
                },
                [imgData.data.buffer],
              );
              return;
            } catch (err) {
              try {
                frame.close();
              } catch {
                // ignore
              }
              isBusy.value = false;
              pendingRequests.delete(id);
              startTimeMap.delete(id);
              reject(err);
              return;
            }
          }
          worker!.postMessage(
            {
              type: "process_frame",
              id,
              data: { imageBitmap: frame, doNormalize, limitToSquaredBox, gridSize },
            },
            [frame],
          );
        }
      } catch (postErr) {
        isBusy.value = false;
        pendingRequests.delete(id);
        startTimeMap.delete(id);
        if ("close" in frame && typeof frame.close === "function") {
          try {
            frame.close();
          } catch {
            // ignore
          }
        }
        reject(postErr);
      }
    });
  }

  async function normalizeCorners(
    frame: ImageBitmap | ImageData,
    corners: [Point, Point, Point, Point],
    gridSize: GridSize = 64,
  ): Promise<NormalizationResult> {
    if (!worker || !isReady.value) {
      if ("close" in frame && typeof frame.close === "function") {
        try {
          frame.close();
        } catch {
          // ignore
        }
      }
      throw new Error("Worker not ready");
    }

    if ("width" in frame && (frame.width === 0 || frame.height === 0)) {
      throw new Error("Attempted to normalize detached or closed ImageBitmap");
    }

    const id = `norm-${++reqIdCounter}`;
    return new Promise<NormalizationResult>((resolve, reject) => {
      pendingRequests.set(id, { resolve, reject });
      try {
        if ("data" in frame) {
          worker!.postMessage(
            { type: "normalize_corners", id, data: { imageData: frame, corners, gridSize } },
            [frame.data.buffer],
          );
        } else {
          worker!.postMessage(
            { type: "normalize_corners", id, data: { imageBitmap: frame, corners, gridSize } },
            [frame],
          );
        }
      } catch (postErr) {
        pendingRequests.delete(id);
        if ("close" in frame && typeof frame.close === "function") {
          try {
            frame.close();
          } catch {
            // ignore
          }
        }
        reject(postErr);
      }
    });
  }

  async function processBurstSnapshots(
    bitmaps: ImageBitmap[],
    limitToSquaredBox = true,
    gridSize: GridSize = 64,
  ): Promise<ProcessBurstResult> {
    const validBitmaps = bitmaps.filter((b) => b && b.width > 0 && b.height > 0);
    if (!worker || !isReady.value || isBusy.value || validBitmaps.length === 0) {
      for (const b of bitmaps) {
        try {
          b.close();
        } catch {
          // ignore
        }
      }
      return {
        success: false,
        error: validBitmaps.length === 0 ? "No valid burst frames" : "Worker busy or not ready",
      };
    }

    isBusy.value = true;
    const id = `burst-${++reqIdCounter}`;
    startTimeMap.set(id, performance.now());

    return new Promise<ProcessBurstResult>((resolve, reject) => {
      pendingRequests.set(id, { resolve, reject });
      try {
        worker!.postMessage(
          {
            type: "process_burst",
            id,
            data: { imageBitmaps: validBitmaps, limitToSquaredBox, gridSize },
          },
          validBitmaps,
        );
      } catch (postErr) {
        isBusy.value = false;
        pendingRequests.delete(id);
        startTimeMap.delete(id);
        for (const b of validBitmaps) {
          try {
            b.close();
          } catch {
            // ignore
          }
        }
        reject(postErr);
      }
    });
  }

  async function waitUntilReady(timeoutMs = 6000): Promise<boolean> {
    if (typeof window === "undefined") return false;
    if (!worker) initWorker();
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (isReady.value && !isBusy.value) return true;
      if (error.value && !isLoading.value && !isReady.value) return false;
      await new Promise((r) => setTimeout(r, 40));
    }
    return isReady.value && !isBusy.value;
  }

  onUnmounted(() => {
    if (worker) {
      worker.terminate();
      worker = null;
    }
    isBusy.value = false;
    pendingRequests.forEach(({ reject }) => reject(new Error("Vision worker terminated")));
    pendingRequests.clear();
    startTimeMap.clear();
  });

  return {
    isReady,
    isLoading,
    error,
    workerLatency,
    isBusy,
    initWorker,
    waitUntilReady,
    processFrame,
    normalizeCorners,
    processBurstSnapshots,
  };
}
