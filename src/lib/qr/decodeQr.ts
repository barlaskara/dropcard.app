import jsQR from "jsqr";
import { isValidPoolCategory } from "@/lib/matchbox/pools";
import type { PoolCategory } from "@/lib/matchbox/types";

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

export type ScannedQrTarget =
  | {
      kind: "join";
      poolId: string;
      search: {
        name?: string;
        cat?: PoolCategory;
        offer?: string;
        disc?: string;
        code?: string;
      };
    }
  | { kind: "note"; shortId: string }
  | { kind: "pair"; code: string };

/**
 * Parses any Matchbox QR payload (full URL or path) into a clean in-app target.
 * Supports `/join/<poolId>`, `/s/<shortId>`, `/n/<shortId>`, and `/pair/<code>`.
 */
export function parseScannedQrPayload(raw: string): ScannedQrTarget | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url = trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? new URL(trimmed)
      : trimmed.startsWith("/")
        ? new URL(trimmed, "https://matchbox.local")
        : new URL(`/${trimmed}`, "https://matchbox.local");
  } catch {
    return null;
  }

  const pathname = url.pathname.replace(/\/+$/, "");

  // /join/<poolId> or /s/<shortId>
  const joinMatch = pathname.match(/^\/(?:join|s)\/([^/]+)$/);
  if (joinMatch?.[1]) {
    const poolId = decodeURIComponent(joinMatch[1]).trim();
    if (!poolId) return null;
    const rawCat = url.searchParams.get("cat");
    return {
      kind: "join",
      poolId,
      search: {
        name: url.searchParams.get("name") ?? undefined,
        cat: isValidPoolCategory(rawCat) ? rawCat : undefined,
        offer: url.searchParams.get("offer") ?? undefined,
        disc: url.searchParams.get("disc") ?? undefined,
        code: url.searchParams.get("code") ?? undefined,
      },
    };
  }

  // /n/<shortId> or /scan/<id>
  const noteMatch = pathname.match(/^\/(?:n|scan)\/([^/]+)$/);
  if (noteMatch?.[1]) {
    const shortId = decodeURIComponent(noteMatch[1]).trim();
    if (shortId) return { kind: "note", shortId };
  }

  // /pair/<code>
  const pairMatch = pathname.match(/^\/pair\/([^/]+)$/);
  if (pairMatch?.[1]) {
    const code = decodeURIComponent(pairMatch[1]).trim();
    if (code) return { kind: "pair", code };
  }

  return null;
}
