import jsQR from "jsqr";

type QrWorkerRequest =
  | { id: number; imageBitmap: ImageBitmap }
  | { id: number; imageData: ImageData };

let scratchCanvas: OffscreenCanvas | null = null;
let scratchCtx: OffscreenCanvasRenderingContext2D | null = null;

function ensureScratchCanvas(width: number, height: number): OffscreenCanvasRenderingContext2D | null {
  if (typeof OffscreenCanvas === "undefined") return null;
  if (!scratchCanvas || !scratchCtx) {
    scratchCanvas = new OffscreenCanvas(width, height);
    scratchCtx = scratchCanvas.getContext("2d", { willReadFrequently: true });
    return scratchCtx;
  }
  if (scratchCanvas.width !== width) scratchCanvas.width = width;
  if (scratchCanvas.height !== height) scratchCanvas.height = height;
  return scratchCtx;
}

self.onmessage = (event: MessageEvent<QrWorkerRequest>) => {
  const { id } = event.data;
  let bitmapToClose: ImageBitmap | null = null;

  try {
    let imageData: ImageData | null = null;

    if ("imageData" in event.data && event.data.imageData) {
      imageData = event.data.imageData;
    } else if ("imageBitmap" in event.data && event.data.imageBitmap) {
      const bmp = event.data.imageBitmap;
      bitmapToClose = bmp;
      const maxDim = 640;
      const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
      const w = Math.max(64, Math.round(bmp.width * scale));
      const h = Math.max(64, Math.round(bmp.height * scale));
      const ctx = ensureScratchCanvas(w, h);
      if (ctx) {
        ctx.drawImage(bmp, 0, 0, w, h);
        imageData = ctx.getImageData(0, 0, w, h);
      }
    }

    if (!imageData) {
      self.postMessage({ id, raw: null });
      return;
    }

    const res = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: "attemptBoth",
    });
    self.postMessage({ id, raw: res?.data?.trim() || null });
  } catch {
    self.postMessage({ id, raw: null });
  } finally {
    if (bitmapToClose) {
      try {
        bitmapToClose.close();
      } catch {
        // ignore close errors
      }
    }
  }
};
