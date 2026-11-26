import jsQR from "jsqr";
export {
  parseScannedQrPayload,
  type QrPoolCategory,
  type ScannedQrTarget,
} from "@dropnote/vision-core";

let sharedCanvas: HTMLCanvasElement | null = null;

function getScratchCanvas(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === "undefined") return null;
  if (!sharedCanvas) {
    sharedCanvas = document.createElement("canvas");
  }
  if (sharedCanvas.width !== w) sharedCanvas.width = w;
  if (sharedCanvas.height !== h) sharedCanvas.height = h;
  const ctx = sharedCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  return { canvas: sharedCanvas, ctx };
}

/** Decodes a QR code directly from an ImageData buffer. */
export function decodeQrFromImageData(imageData: ImageData): string | null {
  try {
    const res = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: "attemptBoth",
    });
    return res?.data?.trim() || null;
  } catch {
    return null;
  }
}

/** Captures a downscaled frame from a live <video> element and attempts QR decoding. */
export function decodeQrFromVideo(video: HTMLVideoElement): string | null {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return null;
  }
  const maxDim = 640;
  const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
  const w = Math.max(64, Math.round(video.videoWidth * scale));
  const h = Math.max(64, Math.round(video.videoHeight * scale));

  const scratch = getScratchCanvas(w, h);
  if (!scratch) return null;

  scratch.ctx.drawImage(video, 0, 0, w, h);
  const frame = scratch.ctx.getImageData(0, 0, w, h);
  return decodeQrFromImageData(frame);
}
