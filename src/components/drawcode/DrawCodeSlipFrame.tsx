import type { ReactNode } from 'react';
import { BitmapCanvas } from './BitmapCanvas';

interface DrawCodeSlipFrameProps {
  /** Packed or unpacked normalized bitmap to render inside the scannable inner zone */
  bitmap?: Uint8Array | null;
  /** Optional fallback SVG/element rendered inside the exact same inner 68% drawing zone (e.g. sample guide) */
  children?: ReactNode;
  /** Top-left corner anchor style: 'donut' (○, default) or 'square' (■) */
  anchorStyle?: 'donut' | 'square';
  className?: string;
}

/**
 * Canonical scannable 4-corner paper slip frame shared by MarkerGuide (sample),
 * PrintableDropCard (confirmed spark), and Chat spark previews.
 *
 * Geometry matches src/lib/drawcode/detectMarkers.ts & normalize.ts:
 * - Outer pure #ffffff quiet margin so corner marker halos stay completely clear.
 * - Top-Left Anchor: Hollow Donut (○) or Filled Square (■).
 * - Other 3 Corners: Solid Dots (●) at Top-Right, Bottom-Right, and Bottom-Left.
 * - Inner 68% drawing zone matching CONFIG.MARGIN_CROP_RATIO (0.16).
 */
export function DrawCodeSlipFrame({
  bitmap,
  children,
  anchorStyle = 'donut',
  className = '',
}: DrawCodeSlipFrameProps) {
  return (
    <div
      className={`relative aspect-square w-full max-w-[280px] mx-auto bg-white rounded-xl border border-zinc-200 p-[8%] shadow-sm overflow-hidden select-none ${className}`}
    >
      <div aria-label="DrawCode 4-Corner Marker Frame" className="relative h-full w-full">
        {/* TOP-LEFT CORNER ANCHOR: HOLLOW DONUT (○) OR FILLED SQUARE (■) */}
        {anchorStyle === 'square' ? (
          <span
            aria-label="Top-Left Filled Square Marker"
            className="absolute top-0 left-0 block size-[14%] bg-zinc-950"
          />
        ) : (
          <span
            aria-label="Top-Left Hollow Donut Marker"
            className="absolute top-0 left-0 block size-[16%] rounded-full border-[5px] border-zinc-950 bg-white"
          />
        )}

        {/* TOP-RIGHT SOLID DOT (●) */}
        <span
          aria-label="Top-Right Solid Dot Marker"
          className="absolute top-0 right-0 block size-[14%] rounded-full bg-zinc-950"
        />

        {/* BOTTOM-RIGHT SOLID DOT (●) */}
        <span
          aria-label="Bottom-Right Solid Dot Marker"
          className="absolute right-0 bottom-0 block size-[14%] rounded-full bg-zinc-950"
        />

        {/* BOTTOM-LEFT SOLID DOT (●) */}
        <span
          aria-label="Bottom-Left Solid Dot Marker"
          className="absolute bottom-0 left-0 block size-[14%] rounded-full bg-zinc-950"
        />

        {/* INNER 68% SCANNABLE DRAWING ZONE (matches MARGIN_CROP_RATIO = 0.16) */}
        <div className="absolute inset-[18%] flex items-center justify-center">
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
