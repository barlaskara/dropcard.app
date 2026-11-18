import type { GridSize } from './types';

export type { GridSize };

export interface GridConfig {
  gridSize: GridSize;
  totalPixels: number;
  packedBytes: number;
  packedUint32PerRow: number;
  totalUint32Words: number;
  warpSize: number;
}

export const GRID_CONFIGS: Record<GridSize, GridConfig> = {
  64: {
    gridSize: 64,
    totalPixels: 64 * 64, // 4096
    packedBytes: (64 * 64) / 8, // 512
    packedUint32PerRow: 2, // 64 / 32
    totalUint32Words: 64 * 2, // 128
    warpSize: 256,
  },
  128: {
    gridSize: 128,
    totalPixels: 128 * 128, // 16384
    packedBytes: (128 * 128) / 8, // 2048
    packedUint32PerRow: 4, // 128 / 32
    totalUint32Words: 128 * 4, // 512
    warpSize: 512,
  },
};

export function getGridConfig(gridSize: GridSize = 64): GridConfig {
  return GRID_CONFIGS[gridSize] || GRID_CONFIGS[64];
}

export const CONFIG = {
  // Grid dimensions (default legacy standard 64x64)
  GRID_SIZE: 64, // 64x64 binary bitmap
  TOTAL_PIXELS: 64 * 64, // 4096 bits
  PACKED_BYTES: (64 * 64) / 8, // 512 bytes
  PACKED_UINT32_PER_ROW: 2, // 64 bits = 2x 32-bit integers
  TOTAL_UINT32_WORDS: 64 * 2, // 128 Uint32 elements

  // Intermediate warp size (4x grid)
  WARP_SIZE: 256, // 4 * 64
  WARP_GRID_MULTIPLIER: 4,

  // Inner margin crop (percentage removed from outside edges to eliminate corner markers)
  // Markers sit in the 0..15% region from corners.
  // Crop 16% on each side, leaving the inner 68% drawing area.
  MARGIN_CROP_RATIO: 0.16,

  // Marker sanity check in corners (outer 5% to 15% region)
  MARKER_SANITY_MIN_INK: 0.05,

  // Ink ratio bounds for drawing complexity
  MIN_INK_RATIO: 0.05, // 5% minimum ink
  MAX_INK_RATIO: 0.60, // 60% maximum ink

  // Registration consistency thresholds
  // Each individual scan must score >= CONSISTENCY_THRESHOLD against the averaged consensus.
  // Raised from 0.85 → 0.90 so that a visually inconsistent capture (blur, partial markers)
  // is rejected at registration time rather than silently polluting the stored drawing.
  REGISTRATION_SCANS_MIN: 3,
  REGISTRATION_SCANS_MAX: 5,
  CONSISTENCY_THRESHOLD: 0.90, // each scan must score >= 0.90 against average

  // Duplicate rejection during registration.
  // A new drawing that scores >= DUPLICATE_REJECT_THRESHOLD against an EXISTING stored code
  // is rejected (prevents registering two near-identical doodles that would confuse the matcher).
  // Raised from 0.70 → 0.82 — with the fixed scoring formula, different drawings score <0.30,
  // so 0.82 is a safe gap above noise while still below the 0.90 acceptance bar.
  DUPLICATE_REJECT_THRESHOLD: 0.82,

  // Matching thresholds
  // ACCEPT_THRESHOLD: minimum score for a confirmed match.
  //   Raised from 0.80 → 0.90 — with exact Dice as the primary component, 0.90 means the
  //   query and stored drawing share ≥ 85% of their ink pixels at the same locations.
  //   This eliminates false matches between visually different drawings.
  // MARGIN_THRESHOLD: required gap between rank-1 and rank-2 scores.
  //   Raised from 0.08 → 0.12 — prevents "ambiguous" ties from being accepted when two
  //   different drawings score similarly (e.g. two circles, two X marks).
  ACCEPT_THRESHOLD: 0.90, // tAccept: minimum score for a confirmed match
  MARGIN_THRESHOLD: 0.12, // tMargin: required margin between top-1 and top-2

  // Search shifts and rotations
  SHIFT_MIN: -2,
  SHIFT_MAX: 2,

  // Sharpness and lighting hints
  SHARPNESS_MIN_VARIANCE: 75.0, // variance of Laplacian
  MIN_BRIGHTNESS: 45.0, // average luminance (0-255)
  MAX_TILT_RATIO: 2.2, // max perspective aspect distortion

  // Payload constraints
  MAX_TEXT_LENGTH: 1000,
  ALLOWED_URL_PROTOCOLS: ['http:', 'https:'],

  // Viewfinder squared detection area ratio (relative to min(width, height))
  DETECTION_BOX_RATIO: 0.82,
} as const;

export interface DetectionBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Calculates the centered square detection area for a given frame dimension.
 */
export function getSquaredDetectionBox(
  frameWidth: number,
  frameHeight: number,
  ratio = CONFIG.DETECTION_BOX_RATIO
): DetectionBox {
  const minDim = Math.min(frameWidth, frameHeight);
  const size = Math.round(minDim * ratio);
  const x = Math.round((frameWidth - size) / 2);
  const y = Math.round((frameHeight - size) / 2);
  return { x, y, width: size, height: size };
}

/**
 * Computes polygon area using surveyor formula (shoelace).
 */
export function polygonArea(points: { x: number; y: number }[]): number {
  let area = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += points[i].x * points[j].y;
    area -= points[j].x * points[i].y;
  }
  return Math.abs(area) / 2;
}
