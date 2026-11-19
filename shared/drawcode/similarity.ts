import { CONFIG, getGridConfig, type GridSize } from './config';
import { rotateBitmap, toBitRows, detectGridSize, resampleBitmap } from './bitmap';

/**
 * Precomputed 8-bit population count lookup table (LUT) for O(1) byte popcounts.
 */
export const POPCNT_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let c = 0;
  let v = i;
  while (v > 0) {
    if (v & 1) c++;
    v >>= 1;
  }
  POPCNT_LUT[i] = c;
}

/**
 * Fast population count of 32-bit unsigned integer using the precomputed 8-bit LUT.
 */
export function popcnt32(v: number): number {
  return (
    POPCNT_LUT[v & 0xff]! +
    POPCNT_LUT[(v >>> 8) & 0xff]! +
    POPCNT_LUT[(v >>> 16) & 0xff]! +
    POPCNT_LUT[(v >>> 24) & 0xff]!
  );
}

/**
 * Counts total set bits across bit-row words.
 */
export function popcntBitRows(bitRows: Uint32Array): number {
  let count = 0;
  const len = bitRows.length;
  for (let i = 0; i < len; i++) {
    count += popcnt32(bitRows[i] ?? 0);
  }
  return count;
}

/**
 * Shifts bit rows horizontally (dx) and vertically (dy) for 64x64 or 128x128 grids.
 */
export function shiftBitRows(
  src: Uint32Array,
  dx: number,
  dy: number,
  gridSize?: GridSize
): Uint32Array {
  if (dx === 0 && dy === 0) return src;

  const size = gridSize || (src.length === 512 ? 128 : 64);
  const cfg = getGridConfig(size);
  const wordsPerRow = cfg.packedUint32PerRow;
  const N = cfg.gridSize;
  const dst = new Uint32Array(cfg.totalUint32Words);

  for (let r = 0; r < N; r++) {
    const srcR = r - dy;
    if (srcR < 0 || srcR >= N) continue;

    const srcOffset = srcR * wordsPerRow;
    const dstOffset = r * wordsPerRow;

    if (dx > 0) {
      // Shift right: bit carries from word w-1 to word w
      const mask = (1 << dx) - 1;
      const shiftLeftAmount = 32 - dx;

      for (let w = wordsPerRow - 1; w >= 0; w--) {
        const currentWord = src[srcOffset + w] ?? 0;
        let shifted = (currentWord >>> dx) >>> 0;
        if (w > 0) {
          const prevWord = src[srcOffset + w - 1] ?? 0;
          const carry = ((prevWord & mask) << shiftLeftAmount) >>> 0;
          shifted = (shifted | carry) >>> 0;
        }
        dst[dstOffset + w] = shifted;
      }
    } else if (dx < 0) {
      // Shift left: bit carries from word w+1 to word w
      const adx = -dx;
      const shiftRightAmount = 32 - adx;

      for (let w = 0; w < wordsPerRow; w++) {
        const currentWord = src[srcOffset + w] ?? 0;
        let shifted = (currentWord << adx) >>> 0;
        if (w < wordsPerRow - 1) {
          const nextWord = src[srcOffset + w + 1] ?? 0;
          const carry = (nextWord >>> shiftRightAmount) >>> 0;
          shifted = (shifted | carry) >>> 0;
        }
        dst[dstOffset + w] = shifted;
      }
    }
  }

  return dst;
}

/**
 * Computes 3x3 morphological dilation on bit rows in pure bitwise operations.
 */
export function dilateBitRows(src: Uint32Array, gridSize?: GridSize): Uint32Array {
  const size = gridSize || (src.length === 512 ? 128 : 64);
  const cfg = getGridConfig(size);
  const wordsPerRow = cfg.packedUint32PerRow;
  const N = cfg.gridSize;

  const horiz = new Uint32Array(cfg.totalUint32Words);

  // Horizontal dilation: src | (src >> 1) | (src << 1)
  for (let r = 0; r < N; r++) {
    const offset = r * wordsPerRow;

    for (let w = 0; w < wordsPerRow; w++) {
      const cur = src[offset + w] ?? 0;
      let r_cur = (cur >>> 1) >>> 0;
      if (w > 0) {
        r_cur = (r_cur | (((src[offset + w - 1] ?? 0) & 1) << 31)) >>> 0;
      }

      let l_cur = (cur << 1) >>> 0;
      if (w < wordsPerRow - 1) {
        l_cur = (l_cur | ((src[offset + w + 1] ?? 0) >>> 31)) >>> 0;
      }

      horiz[offset + w] = (cur | r_cur | l_cur) >>> 0;
    }
  }

  // Vertical dilation: horiz[r] | horiz[r-1] | horiz[r+1]
  const dst = new Uint32Array(cfg.totalUint32Words);

  for (let r = 0; r < N; r++) {
    const offset = r * wordsPerRow;

    for (let w = 0; w < wordsPerRow; w++) {
      let combined = horiz[offset + w] ?? 0;
      if (r > 0) {
        combined |= (horiz[(r - 1) * wordsPerRow + w] ?? 0);
      }
      if (r < N - 1) {
        combined |= (horiz[(r + 1) * wordsPerRow + w] ?? 0);
      }
      dst[offset + w] = combined >>> 0;
    }
  }

  return dst;
}

export interface PreparedBitmap {
  bitRows: Uint32Array;
  dilated: Uint32Array;
  popcnt: number;
  gridSize: GridSize;
  shifts?: { dx: number; dy: number; shifted: Uint32Array; shiftedDilated: Uint32Array }[];
}

/**
 * Prepares a bitmap for fast matching (computes bit rows, 3x3 dilation, and popcount).
 */
export function prepareBitmap(data: Uint8Array, gridSize?: GridSize): PreparedBitmap {
  const size = gridSize || detectGridSize(data);
  const bitRows = toBitRows(data, size);
  const dilated = dilateBitRows(bitRows, size);
  const popcnt = popcntBitRows(bitRows);
  return { bitRows, dilated, popcnt, gridSize: size };
}

/**
 * Computes all 25 shifts (-2..+2) for query matching.
 */
export function prepareQueryShifts(query: PreparedBitmap): PreparedBitmap {
  if (query.shifts) return query;

  const size = query.gridSize;
  const shifts: { dx: number; dy: number; shifted: Uint32Array; shiftedDilated: Uint32Array }[] = [];

  for (let dy: number = CONFIG.SHIFT_MIN; dy <= CONFIG.SHIFT_MAX; dy++) {
    for (let dx: number = CONFIG.SHIFT_MIN; dx <= CONFIG.SHIFT_MAX; dx++) {
      const shifted = shiftBitRows(query.bitRows, dx, dy, size);
      const shiftedDilated = shiftBitRows(query.dilated, dx, dy, size);
      shifts.push({ dx, dy, shifted, shiftedDilated });
    }
  }

  return {
    ...query,
    shifts,
  };
}

/**
 * Computes maximum similarity score between query and candidate across all 25 shifts (-2..+2).
 *
 * SCORING FORMULA:
 * The score combines two components weighted 60/40:
 *   - exactScore:  2 * count(qShifted & candBitRows) / (|A| + |B|)
 *                  Pure Dice coefficient — only pixels at the SAME position count.
 *                  This is the primary discriminator between different drawings.
 *   - dilatedScore: (count(qShifted & candDilated) + count(cand & qShiftedDil)) / (|A| + |B|)
 *                  Soft proximity bonus — tolerates 1-2px alignment jitter from perspective warp.
 *
 * WHY: Using dilatedScore alone causes massive false-positives. At 10% ink density with 3×3
 * dilation, 90% of the grid is covered by the dilated mask, so ANY two drawings score ~0.90
 * regardless of content. The exact component anchors the score to actual pixel overlap.
 *
 * Final score = exactScore * 0.60 + dilatedScore * 0.40
 */
export function computeMaxShiftSimilarity(
  query: PreparedBitmap,
  candidate: PreparedBitmap
): { score: number; bestDx: number; bestDy: number } {
  if (query.popcnt === 0 || candidate.popcnt === 0) {
    return { score: 0, bestDx: 0, bestDy: 0 };
  }

  const denominator = query.popcnt + candidate.popcnt;
  const candBitRows = candidate.bitRows;
  const candDilated = candidate.dilated;
  const totalWords = query.bitRows.length;

  let maxScore = 0;
  let bestDx = 0;
  let bestDy = 0;

  function evalShift(qShifted: Uint32Array, qShiftedDil: Uint32Array): number {
    let exactOverlap = 0; // exact pixel-on-pixel match (no dilation)
    let dilOverlap1 = 0;  // query shifted into candidate's dilated zone
    let dilOverlap2 = 0;  // candidate into query's dilated zone

    for (let i = 0; i < totalWords; i++) {
      const qs = qShifted[i] ?? 0;
      const cb = candBitRows[i] ?? 0;
      exactOverlap += popcnt32(qs & cb);
      dilOverlap1  += popcnt32(qs & (candDilated[i] ?? 0));
      dilOverlap2  += popcnt32(cb & (qShiftedDil[i] ?? 0));
    }

    const exactScore   = (exactOverlap * 2) / denominator;        // Dice: punishes different drawings
    const dilatedScore = (dilOverlap1 + dilOverlap2) / denominator; // soft alignment tolerance
    // Balanced blend: 30% exact (structural anchor) + 70% dilated (camera perspective/warp tolerance)
    return exactScore * 0.30 + dilatedScore * 0.70;
  }

  if (query.shifts) {
    for (let s = 0; s < query.shifts.length; s++) {
      const item = query.shifts[s];
      if (!item) continue;
      const score = evalShift(item.shifted, item.shiftedDilated);
      if (score > maxScore) {
        maxScore = score;
        bestDx = item.dx;
        bestDy = item.dy;
        if (score >= 0.999) break;
      }
    }
  } else {
    maxScore = evalShift(query.bitRows, query.dilated);

    for (let dy: number = CONFIG.SHIFT_MIN; dy <= CONFIG.SHIFT_MAX; dy++) {
      for (let dx: number = CONFIG.SHIFT_MIN; dx <= CONFIG.SHIFT_MAX; dx++) {
        if (dx === 0 && dy === 0) continue;

        const qShifted = shiftBitRows(query.bitRows, dx, dy, query.gridSize);
        const qShiftedDil = shiftBitRows(query.dilated, dx, dy, query.gridSize);
        const score = evalShift(qShifted, qShiftedDil);

        if (score > maxScore) {
          maxScore = score;
          bestDx = dx;
          bestDy = dy;
          if (score >= 0.999) break;
        }
      }
      if (maxScore >= 0.999) break;
    }
  }

  return { score: maxScore, bestDx, bestDy };
}

/**
 * Computes similarity score between two raw bitmaps, automatically handling
 * cross-resolution matching (64x64 vs 128x128) via on-the-fly resampling.
 */
export function computeSimilarity(
  bitmapA: Uint8Array,
  bitmapB: Uint8Array,
  checkRotations = false
): { score: number; rotation: number; dx: number; dy: number } {
  const sizeA = detectGridSize(bitmapA);
  const sizeB = detectGridSize(bitmapB);

  // Align resolutions if different
  const commonSize = Math.max(sizeA, sizeB) as GridSize;
  const alignedA = resampleBitmap(bitmapA, commonSize);
  const alignedB = resampleBitmap(bitmapB, commonSize);

  const prepA = prepareQueryShifts(prepareBitmap(alignedA, commonSize));
  const prepB = prepareBitmap(alignedB, commonSize);

  const baseResult = computeMaxShiftSimilarity(prepA, prepB);
  let bestScore = baseResult.score;
  let bestRotation = 0;
  let bestDx = baseResult.bestDx;
  let bestDy = baseResult.bestDy;

  if (checkRotations && bestScore < 0.95) {
    const rotations: (90 | 180 | 270)[] = [90, 180, 270];
    for (const deg of rotations) {
      const rotA = rotateBitmap(alignedA, deg, commonSize);
      const prepRotA = prepareQueryShifts(prepareBitmap(rotA, commonSize));
      const res = computeMaxShiftSimilarity(prepRotA, prepB);
      if (res.score > bestScore) {
        bestScore = res.score;
        bestRotation = deg;
        bestDx = res.bestDx;
        bestDy = res.bestDy;
      }
    }
  }

  return {
    score: bestScore,
    rotation: bestRotation,
    dx: bestDx,
    dy: bestDy,
  };
}

/**
 * Match with 4 cardinal rotations (0, 90, 180, 270)
 */
export function matchWithRotations(
  unpacked: Uint8Array,
  packedTarget: Uint8Array
): { bestScore: number; bestAngle: number } {
  const res = computeSimilarity(unpacked, packedTarget, true);
  return {
    bestScore: res.score,
    bestAngle: res.rotation,
  };
}
