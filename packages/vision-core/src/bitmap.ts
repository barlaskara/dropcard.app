import { CONFIG, getGridConfig, type GridSize } from './config';

/**
 * Bitmap packing, unpacking, bit-row representation, multi-resolution resampling,
 * and complexity checks for 64x64 and 128x128 binary drawings.
 */

/**
 * Auto-detects the GridSize of a packed or unpacked bitmap buffer.
 */
export function detectGridSize(data: Uint8Array): GridSize {
  if (data.length === 2048 || data.length === 16384) {
    return 128;
  }
  return 64;
}

/**
 * Packs binary pixels (0 or 1) into compact bytes (8 bits per byte, MSB first).
 * 64x64 (4096 px) -> 512 bytes
 * 128x128 (16384 px) -> 2048 bytes
 */
export function packBitmap(unpacked: Uint8Array, gridSize?: GridSize): Uint8Array {
  const size = gridSize || (unpacked.length === 16384 ? 128 : 64);
  const cfg = getGridConfig(size);
  const packed = new Uint8Array(cfg.packedBytes);
  const total = cfg.totalPixels;

  for (let i = 0; i < total; i++) {
    if ((unpacked[i] ?? 0) > 0) {
      const byteIdx = i >> 3; // Math.floor(i / 8)
      const bitIdx = 7 - (i & 7);
      packed[byteIdx]! |= 1 << bitIdx;
    }
  }
  return packed;
}

/**
 * Unpacks packed bytes into binary pixels (each 0 or 1).
 * 512 bytes -> 4096 pixels (64x64)
 * 2048 bytes -> 16384 pixels (128x128)
 */
export function unpackBitmap(packed: Uint8Array, gridSize?: GridSize): Uint8Array {
  const size = gridSize || (packed.length === 2048 ? 128 : 64);
  const cfg = getGridConfig(size);
  const unpacked = new Uint8Array(cfg.totalPixels);
  const total = cfg.totalPixels;

  for (let i = 0; i < total; i++) {
    const byteIdx = i >> 3;
    const bitIdx = 7 - (i & 7);
    unpacked[i] = ((packed[byteIdx] ?? 0) & (1 << bitIdx)) !== 0 ? 1 : 0;
  }
  return unpacked;
}

/**
 * Converts a binary bitmap (unpacked or packed) into a fast bit-row Uint32 representation.
 * 64x64: 64 rows x 2 Uint32 = 128 words
 * 128x128: 128 rows x 4 Uint32 = 512 words
 */
export function toBitRows(data: Uint8Array, gridSize?: GridSize): Uint32Array {
  const size = gridSize || detectGridSize(data);
  const cfg = getGridConfig(size);
  const isPacked = data.length === cfg.packedBytes;
  const unpacked = isPacked ? unpackBitmap(data, size) : data;
  const wordsPerRow = cfg.packedUint32PerRow; // 2 for 64, 4 for 128
  const bitRows = new Uint32Array(cfg.totalUint32Words);

  for (let r = 0; r < cfg.gridSize; r++) {
    const rowOffset = r * cfg.gridSize;
    for (let w = 0; w < wordsPerRow; w++) {
      let wordVal = 0 >>> 0;
      const colStart = w * 32;
      for (let c = 0; c < 32; c++) {
        if ((unpacked[rowOffset + colStart + c] ?? 0) > 0) {
          wordVal |= (1 << (31 - c)) >>> 0;
        }
      }
      bitRows[r * wordsPerRow + w] = wordVal;
    }
  }

  return bitRows;
}

/**
 * Reconstructs an unpacked bitmap from bit-row format.
 */
export function fromBitRows(bitRows: Uint32Array, gridSize?: GridSize): Uint8Array {
  const size = gridSize || (bitRows.length === 512 ? 128 : 64);
  const cfg = getGridConfig(size);
  const unpacked = new Uint8Array(cfg.totalPixels);
  const wordsPerRow = cfg.packedUint32PerRow;

  for (let r = 0; r < cfg.gridSize; r++) {
    const rowOffset = r * cfg.gridSize;
    for (let w = 0; w < wordsPerRow; w++) {
      const wordVal = bitRows[r * wordsPerRow + w] ?? 0;
      const colStart = w * 32;
      for (let c = 0; c < 32; c++) {
        if ((wordVal & (1 << (31 - c))) !== 0) {
          unpacked[rowOffset + colStart + c] = 1;
        }
      }
    }
  }

  return unpacked;
}

/**
 * Rotates a square bitmap by 90, 180, or 270 degrees clockwise.
 */
export function rotateBitmap(
  data: Uint8Array,
  degrees: 90 | 180 | 270,
  gridSize?: GridSize
): Uint8Array {
  const size = gridSize || detectGridSize(data);
  const cfg = getGridConfig(size);
  const isPacked = data.length === cfg.packedBytes;
  const unpacked = isPacked ? unpackBitmap(data, size) : data;
  const result = new Uint8Array(cfg.totalPixels);
  const N = cfg.gridSize;

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const srcVal = unpacked[y * N + x] ?? 0;
      if (srcVal === 0) continue;

      let nx = x;
      let ny = y;
      if (degrees === 90) {
        nx = N - 1 - y;
        ny = x;
      } else if (degrees === 180) {
        nx = N - 1 - x;
        ny = N - 1 - y;
      } else if (degrees === 270) {
        nx = y;
        ny = N - 1 - x;
      }
      result[ny * N + nx] = srcVal;
    }
  }

  return isPacked ? packBitmap(result, size) : result;
}

export function rotateBitmap90(unpacked: Uint8Array): Uint8Array {
  return rotateBitmap(unpacked, 90, 64);
}

export function bytesToHex(bytes?: Uint8Array | null): string {
  if (!bytes) return "";
  let s = "";
  for (let i = 0; i < bytes.length; i++) {
    s += (bytes[i] ?? 0).toString(16).padStart(2, "0");
  }
  return s;
}

export function hexToBytes(hex?: string | null): Uint8Array {
  if (!hex || typeof hex !== "string") return new Uint8Array(0);
  const clean = hex.trim();
  const bytes = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Computes pixel-wise average of multiple bitmaps and re-thresholds at ratio (default 0.5).
 */
export function averageBitmaps(
  bitmaps: Uint8Array[],
  threshold = 0.5,
  gridSize?: GridSize
): Uint8Array {
  if (bitmaps.length === 0) {
    const size = gridSize || 64;
    return new Uint8Array(getGridConfig(size).totalPixels);
  }

  const first = bitmaps[0];
  const size = gridSize || (first ? detectGridSize(first) : 64);
  const cfg = getGridConfig(size);

  const unpackedList = bitmaps.map((b) =>
    b.length === cfg.packedBytes ? unpackBitmap(b, size) : b
  );

  const averaged = new Uint8Array(cfg.totalPixels);
  const count = unpackedList.length;
  const minVotes = Math.ceil(count * threshold);

  for (let i = 0; i < cfg.totalPixels; i++) {
    let sum = 0;
    for (let j = 0; j < count; j++) {
      sum += unpackedList[j]![i] ?? 0;
    }
    averaged[i] = sum >= minVotes ? 1 : 0;
  }

  return averaged;
}

/**
 * Validates complexity of a bitmap.
 * Rejects drawings with ink ratio outside 5%..60%.
 */
export function checkComplexity(
  data: Uint8Array,
  gridSize?: GridSize
): {
  valid: boolean;
  inkRatio: number;
  error?: string;
} {
  const size = gridSize || detectGridSize(data);
  const cfg = getGridConfig(size);
  const unpacked = data.length === cfg.packedBytes ? unpackBitmap(data, size) : data;

  let inkCount = 0;
  for (let i = 0; i < unpacked.length; i++) {
    if ((unpacked[i] ?? 0) > 0) inkCount++;
  }

  const inkRatio = inkCount / cfg.totalPixels;

  if (inkRatio < CONFIG.MIN_INK_RATIO) {
    return {
      valid: false,
      inkRatio,
      error: `Drawing has too little ink (${(inkRatio * 100).toFixed(1)}%). Draw more lines inside the frame.`,
    };
  }

  if (inkRatio > CONFIG.MAX_INK_RATIO) {
    return {
      valid: false,
      inkRatio,
      error: `Drawing has too much ink (${(inkRatio * 100).toFixed(1)}%). It may be filled in or over-shaded.`,
    };
  }

  return {
    valid: true,
    inkRatio,
  };
}

/**
 * Upsamples a 64x64 bitmap to 128x128 via 2x nearest-neighbor bit replication.
 */
export function upsampleBitmap64to128(data: Uint8Array): Uint8Array {
  const isPacked = data.length === 512;
  const unpacked64 = isPacked ? unpackBitmap(data, 64) : data;
  const unpacked128 = new Uint8Array(128 * 128);

  for (let y = 0; y < 64; y++) {
    const row64 = y * 64;
    const row128_0 = (y * 2) * 128;
    const row128_1 = (y * 2 + 1) * 128;
    for (let x = 0; x < 64; x++) {
      const val = unpacked64[row64 + x] ?? 0;
      if (val > 0) {
        const x2 = x * 2;
        unpacked128[row128_0 + x2] = 1;
        unpacked128[row128_0 + x2 + 1] = 1;
        unpacked128[row128_1 + x2] = 1;
        unpacked128[row128_1 + x2 + 1] = 1;
      }
    }
  }

  return isPacked ? packBitmap(unpacked128, 128) : unpacked128;
}

/**
 * Downsamples a 128x128 bitmap to 64x64 via 2x2 majority/active pooling.
 */
export function downsampleBitmap128to64(data: Uint8Array): Uint8Array {
  const isPacked = data.length === 2048;
  const unpacked128 = isPacked ? unpackBitmap(data, 128) : data;
  const unpacked64 = new Uint8Array(64 * 64);

  for (let y = 0; y < 64; y++) {
    const row64 = y * 64;
    const row128_0 = (y * 2) * 128;
    const row128_1 = (y * 2 + 1) * 128;
    for (let x = 0; x < 64; x++) {
      const x2 = x * 2;
      const count =
        (unpacked128[row128_0 + x2] ?? 0) +
        (unpacked128[row128_0 + x2 + 1] ?? 0) +
        (unpacked128[row128_1 + x2] ?? 0) +
        (unpacked128[row128_1 + x2 + 1] ?? 0);
      if (count >= 1) {
        unpacked64[row64 + x] = 1;
      }
    }
  }

  return isPacked ? packBitmap(unpacked64, 64) : unpacked64;
}

/**
 * Automatically resamples bitmap to match targetGridSize.
 */
export function resampleBitmap(data: Uint8Array, targetGridSize: GridSize): Uint8Array {
  const currentSize = detectGridSize(data);
  if (currentSize === targetGridSize) {
    return data;
  }
  if (currentSize === 64 && targetGridSize === 128) {
    return upsampleBitmap64to128(data);
  }
  if (currentSize === 128 && targetGridSize === 64) {
    return downsampleBitmap128to64(data);
  }
  return data;
}
