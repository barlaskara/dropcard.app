import type { ReactNode } from 'react';
import { BitmapCanvas } from './BitmapCanvas';

interface DrawCodeSlipFrameProps {
  /** Packed or unpacked normalized bitmap to render inside the scannable inner zone */
  bitmap?: Uint8Array | null;
  /** Optional fallback SVG/element rendered inside the exact same inner 68% drawing zone (e.g. sample guide) */
  children?: ReactNode;
  className?: string;
}

/**
 * Canonical scannable paper slip frame shared by MarkerGuide (sample) and
 * PrintableDropCard (confirmed spark).
 *
 * Geometry matches src/lib/drawcode/detectMarkers.ts & normalize.ts:
 * - Outer pure #ffffff quiet margin (7% on all sides) so RETR_TREE cleanly isolates
 *   the closed dark square border contour.
 * - Closed dark square border frame (□) around the code area.
 * - Top-Left filled corner triangle (◤) tucked strictly inside the outer 16% margin
 *   (leg length 20% => u + v <= 0.20, completely outside the inner 68% drawing crop
 *   where u >= 0.16 && v >= 0.16 => u + v >= 0.32).
 * - Inner 68% drawing zone matching CONFIG.MARGIN_CROP_RATIO (0.16).
 */
export function DrawCodeSlipFrame({
  bitmap,
  children,
  className = '',
}: DrawCodeSlipFrameProps) {
  return (
    <div
      className={`relative aspect-square w-full max-w-[280px] mx-auto bg-white rounded-xl border border-zinc-200 p-[7%] shadow-sm overflow-hidden select-none ${className}`}
    >
      {/* CLOSED SQUARE BORDER FRAME (□) */}
      <div
        aria-label="DrawCode Square Border Frame"
        className="relative h-full w-full border-[5px] border-zinc-950 bg-white"
      >
        {/* TOP-LEFT CORNER ANCHOR MARK (◤) */}
        <svg
          viewBox="0 0 100 100"
          aria-label="Top-Left Corner Orientation Mark"
          className="pointer-events-none absolute top-0 left-0 size-[22%] text-zinc-950"
        >
          <polygon points="0,0 100,0 0,100" fill="currentColor" />
        </svg>

        {/* INNER 68% SCANNABLE DRAWING ZONE (matches MARGIN_CROP_RATIO = 0.16) */}
        <div className="absolute inset-[16%] flex items-center justify-center">
          {bitmap ? (
            <BitmapCanvas
              bitmap={bitmap}
              pixelColor="#09090b"
              bgColor="#ffffff"
              showBorder={false}
              className="w-full h-full rounded-none"
            />
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Shared sample hand-drawn doodle used in the guideline diagram.
 */
export function SampleDrawCodeDoodle() {
  return (
    <svg
      viewBox="0 0 100 100"
      aria-label="Sample hand-drawn Spark doodle"
      className="w-full h-full text-zinc-950 stroke-current fill-none stroke-[5] stroke-linecap-round stroke-linejoin-round"
    >
      <path d="M 50 12 L 61 36 L 88 39 L 68 58 L 74 85 L 50 70 L 26 85 L 32 58 L 12 39 L 39 36 Z" />
      <circle cx="42" cy="46" r="3" fill="currentColor" stroke="none" />
      <circle cx="58" cy="46" r="3" fill="currentColor" stroke="none" />
      <path d="M 43 56 Q 50 62 57 56" strokeWidth="3.5" />
    </svg>
  );
}
