import { onUnmounted } from "vue";
import { decodeQrFromImageData } from "@dropnote/vision-web";

interface NativeBarcodeDetector {
  detect(source: ImageBitmap | ImageData): Promise<Array<{ rawValue?: string }>>;
}

interface NativeBarcodeDetectorCtor {
  new (options: { formats: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

function closeFrameIfBitmap(frame: ImageBitmap | ImageData): void {
  if ("close" in frame && typeof frame.close === "function") {
    try {
      frame.close();
    } catch {
      // ignore close errors
    }
  }
}

/**
 * Decodes QR frames off the browser main thread:
 * 1. Prefers native hardware-accelerated `BarcodeDetector` (`qr_code`) when supported.
 * 2. Falls back to a lightweight dedicated ES Web Worker running `jsQR` (no OpenCV).
 * Always takes ownership of `ImageBitmap` inputs (closes or transfers them).
 */
export function useQrWorker() {
  let worker: Worker | null = null;
  let workerFailed = false;
  let inFlight = false;
  let nextId = 1;
  let pendingResolve: ((raw: string | null) => void) | null = null;
  let pendingId = 0;

  let detectorPromise: Promise<NativeBarcodeDetector | null> | null = null;
  let mainScratchCanvas: HTMLCanvasElement | null = null;

  function getNativeDetector(): Promise<NativeBarcodeDetector | null> {
    if (detectorPromise) return detectorPromise;
    detectorPromise = (async () => {
      if (typeof window === "undefined") return null;
      const ctor = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor })
        .BarcodeDetector;
      if (typeof ctor !== "function") return null;
      try {
        if (typeof ctor.getSupportedFormats === "function") {
          const formats = await ctor.getSupportedFormats();
          if (!formats.includes("qr_code")) return null;
        }
        return new ctor({ formats: ["qr_code"] });
      } catch {
        return null;
      }
    })();
    return detectorPromise;
  }

  function ensureWorker(): Worker | null {
    if (typeof window === "undefined" || typeof Worker === "undefined" || workerFailed) {
      return null;
    }
    if (worker) return worker;
    try {
      const w = new Worker(new URL("../workers/qr.worker.ts", import.meta.url), {
        type: "module",
      });
      w.onmessage = (ev: MessageEvent<{ id: number; raw: string | null }>) => {
        if (pendingResolve && ev.data?.id === pendingId) {
          const resolve = pendingResolve;
          pendingResolve = null;
          inFlight = false;
          resolve(ev.data.raw ?? null);
        }
      };
      w.onerror = () => {
        workerFailed = true;
        if (pendingResolve) {
          const resolve = pendingResolve;
          pendingResolve = null;
          inFlight = false;
          resolve(null);
        }
        try {
          w.terminate();
        } catch {
          // ignore
        }
        worker = null;
      };
      worker = w;
      return worker;
    } catch {
      workerFailed = true;
      return null;
    }
  }

  function downscaleBitmapOnMain(bmp: ImageBitmap): ImageData | null {
    if (typeof document === "undefined") return null;
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    const w = Math.max(64, Math.round(bmp.width * scale));
    const h = Math.max(64, Math.round(bmp.height * scale));
    if (!mainScratchCanvas) {
      mainScratchCanvas = document.createElement("canvas");
    }
    if (mainScratchCanvas.width !== w) mainScratchCanvas.width = w;
    if (mainScratchCanvas.height !== h) mainScratchCanvas.height = h;
    const ctx = mainScratchCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  }

  async function decodeQrFrame(frame: ImageBitmap | ImageData): Promise<string | null> {
    if (inFlight) {
      closeFrameIfBitmap(frame);
      return null;
    }

    const detector = await getNativeDetector();
    if (detector) {
      inFlight = true;
      try {
        const codes = await detector.detect(frame);
        const raw = codes?.[0]?.rawValue?.trim();
        return raw || null;
      } catch {
        // fall through to worker below
      } finally {
        inFlight = false;
        closeFrameIfBitmap(frame);
      }
      return null;
    }

    const w = ensureWorker();
    if (w) {
      const id = nextId++;
      if ("close" in frame && typeof ImageBitmap !== "undefined" && frame instanceof ImageBitmap) {
        if (typeof OffscreenCanvas !== "undefined") {
          inFlight = true;
          pendingId = id;
          return new Promise<string | null>((resolve) => {
            pendingResolve = resolve;
            try {
              w.postMessage({ id, imageBitmap: frame }, [frame]);
            } catch {
              pendingResolve = null;
              inFlight = false;
              closeFrameIfBitmap(frame);
              resolve(null);
            }
          });
        }

        const imageData = downscaleBitmapOnMain(frame);
        closeFrameIfBitmap(frame);
        if (!imageData) return null;

        inFlight = true;
        pendingId = id;
        return new Promise<string | null>((resolve) => {
          pendingResolve = resolve;
          try {
            w.postMessage({ id, imageData }, [imageData.data.buffer]);
          } catch {
            pendingResolve = null;
            inFlight = false;
            resolve(null);
          }
        });
      }

      const imageData = frame as ImageData;
      inFlight = true;
      pendingId = id;
      return new Promise<string | null>((resolve) => {
        pendingResolve = resolve;
        try {
          w.postMessage({ id, imageData }, [imageData.data.buffer]);
        } catch {
          pendingResolve = null;
          inFlight = false;
          resolve(null);
        }
      });
    }

    // Final fallback when Web Workers are unavailable
    try {
      if ("close" in frame && typeof ImageBitmap !== "undefined" && frame instanceof ImageBitmap) {
        const imageData = downscaleBitmapOnMain(frame);
        return imageData ? decodeQrFromImageData(imageData) : null;
      }
      return decodeQrFromImageData(frame as ImageData);
    } finally {
      closeFrameIfBitmap(frame);
    }
  }

  function dispose(): void {
    if (pendingResolve) {
      const resolve = pendingResolve;
      pendingResolve = null;
      inFlight = false;
      resolve(null);
    }
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // ignore
      }
      worker = null;
    }
  }

  onUnmounted(dispose);

  return {
    decodeQrFrame,
    dispose,
  };
}
