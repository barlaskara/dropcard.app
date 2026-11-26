import { CONFIG, getGridConfig, type GridSize } from './config';
import { MatTracker, withMatTracker, type OpenCVInstance } from './matTracker';
import { packBitmap } from './bitmap';
import { zhangSuenThinning } from './thinning';
import { detectMarkers } from './detectMarkers';
import type { NormalizationResult, Point } from './types';

/**
 * Common normalization pipeline used identically by both Drop and Scan.
 * Configurable for 64x64 or 128x128 matrix resolution.
 * 1. Perspective warp to 4x grid (256x256 for 64, 512x512 for 128).
 * 2. 5% corner marker sanity check (motion-blur resilient contrast >= 14).
 * 3. Margin crop (isolating drawing from corner markers).
 * 4. Illumination divide (removes gradients/shadows) + Laplacian sharpness scoring.
 * 5. Dual Otsu + contrast mask thresholding (ink = 255, paper = 0).
 * 6. Small component removal (filtering noise/dust).
 * 7. Pure TypeScript Zhang-Suen thinning (skeletonizing ink strokes).
 * 8. 3x3 dilation for robust anti-aliasing.
 * 9. INTER_AREA downsample to target grid size (64x64 or 128x128).
 * 10. Re-threshold to 1-bit binary grid.
 * 11. Ink-ratio 5%..60% validation.
 */
export function normalize(
  cv: OpenCVInstance,
  srcMat: OpenCVInstance,
  corners: [Point, Point, Point, Point],
  targetGridSize: GridSize = 64
): NormalizationResult {
  return withMatTracker((tracker: MatTracker) => {
    const cfg = getGridConfig(targetGridSize);

    // 0. Ensure grayscale input
    let grayMat: OpenCVInstance;
    if (srcMat.channels() === 1) {
      grayMat = srcMat;
    } else if (srcMat.channels() === 4) {
      grayMat = tracker.track(new cv.Mat());
      cv.cvtColor(srcMat, grayMat, cv.COLOR_RGBA2GRAY);
    } else {
      grayMat = tracker.track(new cv.Mat());
      cv.cvtColor(srcMat, grayMat, cv.COLOR_RGB2GRAY);
    }

    // 1. Perspective warp to 4x grid (256x256 for 64, 512x512 for 128)
    const warpSize = cfg.warpSize;
    const srcCoords = new Float32Array([
      corners[0].x, corners[0].y, // Top-Left
      corners[1].x, corners[1].y, // Top-Right
      corners[2].x, corners[2].y, // Bottom-Right
      corners[3].x, corners[3].y, // Bottom-Left
    ]);
    const dstCoords = new Float32Array([
      0, 0,
      warpSize - 1, 0,
      warpSize - 1, warpSize - 1,
      0, warpSize - 1,
    ]);

    const srcPointsMat = tracker.track(cv.matFromArray(4, 1, cv.CV_32FC2, srcCoords));
    const dstPointsMat = tracker.track(cv.matFromArray(4, 1, cv.CV_32FC2, dstCoords));

    const M = tracker.track(cv.getPerspectiveTransform(srcPointsMat, dstPointsMat));
    const warped = tracker.track(new cv.Mat());
    cv.warpPerspective(
      grayMat,
      warped,
      M,
      new cv.Size(warpSize, warpSize),
      cv.INTER_LINEAR,
      cv.BORDER_CONSTANT,
      new cv.Scalar(255)
    );

    // 1b. Polarity detection: sample the inner quiet paper margin (~11% inset along the middle 56% of each side)
    // instead of the outer 2px rim (which sits directly ON the drawn black box border!).
    // Using the 75th-percentile sample reliably identifies substrate brightness even if stray strokes cross a sample.
    const warpedData = warped.data;
    const inset = Math.max(8, Math.round(warpSize * 0.11));
    const marginStart = Math.round(warpSize * 0.22);
    const marginEnd = Math.round(warpSize * 0.78);
    const marginStep = Math.max(1, Math.floor((marginEnd - marginStart) / 16));
    const substrateSamples: number[] = [];

    for (let x = marginStart; x <= marginEnd; x += marginStep) {
      substrateSamples.push(warpedData[inset * warpSize + x]);
      substrateSamples.push(warpedData[(warpSize - 1 - inset) * warpSize + x]);
    }
    for (let y = marginStart; y <= marginEnd; y += marginStep) {
      substrateSamples.push(warpedData[y * warpSize + inset]);
      substrateSamples.push(warpedData[y * warpSize + (warpSize - 1 - inset)]);
    }
    substrateSamples.sort((a, b) => a - b);
    const substrateP75 =
      substrateSamples.length > 0
        ? (substrateSamples[Math.floor(substrateSamples.length * 0.75)] ?? 255)
        : 255;
    const isDarkBackground = substrateP75 < 105;

    // Polarity-normalized: substrate is always bright, ink is always dark
    let warpedNorm = warped;
    if (isDarkBackground) {
      warpedNorm = tracker.track(new cv.Mat());
      cv.bitwise_not(warped, warpedNorm);
    }

    // 2. Corner marker sanity check: ensure ink contrast exists near the four corners
    const cornerBoxSize = Math.round(warpSize * 0.14);
    const cornerBoxes = [
      new cv.Rect(0, 0, cornerBoxSize, cornerBoxSize), // TL
      new cv.Rect(warpSize - cornerBoxSize, 0, cornerBoxSize, cornerBoxSize), // TR
      new cv.Rect(warpSize - cornerBoxSize, warpSize - cornerBoxSize, cornerBoxSize, cornerBoxSize), // BR
      new cv.Rect(0, warpSize - cornerBoxSize, cornerBoxSize, cornerBoxSize), // BL
    ];

    for (let c = 0; c < 4; c++) {
      const cornerROI = tracker.track(warpedNorm.roi(cornerBoxes[c]));
      const minMax = cv.minMaxLoc(cornerROI);
      const cornerContrast = minMax.maxVal - minMax.minVal;
      // Contrast check: ensures genuine corner marker ink exists (resilient to motion blur)
      if (cornerContrast < 14) {
        return {
          success: false,
          error: `Corner marker sanity check failed at corner ${c + 1}. Ensure all 4 corner markers are clearly visible.`,
        };
      }
    }

    // 3. Margin crop: isolate the drawing area inside the corner markers
    const cropMargin = Math.round(warpSize * CONFIG.MARGIN_CROP_RATIO);
    const cropSize = warpSize - 2 * cropMargin;
    const cropRect = new cv.Rect(cropMargin, cropMargin, cropSize, cropSize);
    const cropped = tracker.track(warpedNorm.roi(cropRect));

    // 4. Illumination divide: estimate background shading via Gaussian blur and divide
    const blurKernelSize = warpSize >= 512 ? 61 : 31;
    const blur = tracker.track(new cv.Mat());
    cv.GaussianBlur(cropped, blur, new cv.Size(blurKernelSize, blurKernelSize), 0);
    const divided = tracker.track(new cv.Mat());
    cv.divide(cropped, blur, divided, 255);

    // Compute drawing area Laplacian sharpness score
    let drawingSharpness = 0;
    try {
      const laplacian = tracker.track(new cv.Mat());
      const meanMat = tracker.track(new cv.Mat());
      const stddevMat = tracker.track(new cv.Mat());
      cv.Laplacian(cropped, laplacian, cv.CV_32F, 1, 1, 0, cv.BORDER_DEFAULT);
      cv.meanStdDev(laplacian, meanMat, stddevMat);
      const stddev = stddevMat.data64F[0];
      drawingSharpness = stddev * stddev;
    } catch {
      drawingSharpness = 0;
    }

    // 5. Dual thresholding with School Notebook Grid Suppression
    const otsu = tracker.track(new cv.Mat());
    cv.threshold(divided, otsu, 0, 255, cv.THRESH_BINARY_INV + cv.THRESH_OTSU);

    const contrastMask = tracker.track(new cv.Mat());
    cv.threshold(divided, contrastMask, 215, 255, cv.THRESH_BINARY_INV);

    const binaryInk = tracker.track(new cv.Mat());
    cv.bitwise_and(otsu, contrastMask, binaryInk);

    // 6. Small-component removal (filter dust, speckles, and grid line intersections)
    const labels = tracker.track(new cv.Mat());
    const stats = tracker.track(new cv.Mat());
    const centroids = tracker.track(new cv.Mat());
    const numComponents = cv.connectedComponentsWithStats(
      binaryInk,
      labels,
      stats,
      centroids,
      8,
      cv.CV_32S
    );

    const cleaned = tracker.track(new cv.Mat.zeros(cropSize, cropSize, cv.CV_8UC1));
    const labelsData = labels.data32S;
    const cleanedData = cleaned.data;

    const minArea = warpSize >= 512 ? 8 : 4;
    const keepLabel = new Uint8Array(numComponents);
    for (let i = 1; i < numComponents; i++) {
      const area = stats.intAt(i, cv.CC_STAT_AREA);
      if (area >= minArea) {
        keepLabel[i] = 1;
      }
    }

    const totalPixels = cropSize * cropSize;
    for (let p = 0; p < totalPixels; p++) {
      const label = labelsData[p];
      if (label > 0 && keepLabel[label]) {
        cleanedData[p] = 255;
      }
    }

    // 7. Pure TypeScript Zhang-Suen thinning
    const thinnedData = zhangSuenThinning(cleanedData, cropSize, cropSize);
    const thinned255 = new Uint8Array(cropSize * cropSize);
    for (let i = 0; i < thinnedData.length; i++) {
      if ((thinnedData[i] ?? 0) > 0) thinned255[i] = 255;
    }
    const thinnedMat = tracker.track(cv.matFromArray(cropSize, cropSize, cv.CV_8UC1, thinned255));

    // 8. 3x3 dilation for robust anti-aliased downsampling
    const kernel3 = tracker.track(
      cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3))
    );
    const dilatedMat = tracker.track(new cv.Mat());
    cv.dilate(thinnedMat, dilatedMat, kernel3);

    // 9. Resize to target grid size (64x64 or 128x128) via cv.INTER_AREA
    const resizedTarget = tracker.track(new cv.Mat());
    cv.resize(
      dilatedMat,
      resizedTarget,
      new cv.Size(cfg.gridSize, cfg.gridSize),
      0,
      0,
      cv.INTER_AREA
    );

    // 10. Re-threshold to clean 1-bit binary values (0 or 1)
    const finalBinaryMat = tracker.track(new cv.Mat());
    cv.threshold(resizedTarget, finalBinaryMat, 25, 1, cv.THRESH_BINARY);

    const rawBitmap = new Uint8Array(cfg.totalPixels);
    rawBitmap.set(finalBinaryMat.data);

    // 11. Ink-ratio check (5% to 60%)
    let inkCount = 0;
    for (let i = 0; i < rawBitmap.length; i++) {
      if ((rawBitmap[i] ?? 0) > 0) inkCount++;
    }
    const inkRatio = inkCount / cfg.totalPixels;

    if (inkRatio < CONFIG.MIN_INK_RATIO) {
      return {
        success: false,
        inkRatio,
        error: `Drawing has too little ink (${(inkRatio * 100).toFixed(1)}%). Draw more lines inside the code area.`,
      };
    }

    if (inkRatio > CONFIG.MAX_INK_RATIO) {
      return {
        success: false,
        inkRatio,
        error: `Drawing has too much ink (${(inkRatio * 100).toFixed(1)}%). It is over-filled.`,
      };
    }

    const packed = packBitmap(rawBitmap, cfg.gridSize);

    return {
      success: true,
      bitmap: rawBitmap,
      unpacked: rawBitmap,
      packed,
      gridSize: cfg.gridSize,
      inkRatio,
      sharpness: drawingSharpness,
    };
  });
}

/**
 * Normalizes multiple candidate frames taken in a high-speed burst (Lucky Imaging).
 * Evaluates Laplacian variance sharpness on each frame to pick the single sharpest frame,
 * immune to intermittent train or hand motion blur.
 */
export function normalizeBurstLuckyFrames(
  cv: OpenCVInstance,
  burstMats: Array<
    | OpenCVInstance
    | { mat: OpenCVInstance; corners?: [Point, Point, Point, Point] | null }
  >,
  targetGridSize: GridSize = 64
): {
  success: boolean;
  bestIndex: number;
  bestResult: NormalizationResult | null;
  luckyCandidates: { index: number; sharpness: number; result: NormalizationResult }[];
  topCandidates: { index: number; sharpness: number; result: NormalizationResult }[];
  error?: string;
} {
  const luckyCandidates: {
    index: number;
    sharpness: number;
    result: NormalizationResult;
  }[] = [];

  if (!Array.isArray(burstMats) || burstMats.length === 0) {
    return {
      success: false,
      bestIndex: -1,
      bestResult: null,
      luckyCandidates: [],
      topCandidates: [],
      error: 'Empty or invalid burst frames provided.',
    };
  }

  for (let i = 0; i < burstMats.length; i++) {
    const item = burstMats[i];
    let mat: OpenCVInstance;
    let corners: [Point, Point, Point, Point] | null = null;

    if (item && typeof item === 'object' && 'mat' in item) {
      mat = item.mat;
      corners = item.corners || null;
    } else {
      mat = item as OpenCVInstance;
    }

    if (!mat || !mat.cols || !mat.rows) continue;

    try {
      if (!corners) {
        const det = detectMarkers(cv, mat);
        if (det.found && det.corners) {
          corners = det.corners as [Point, Point, Point, Point];
        }
      }

      if (corners) {
        const res = normalize(cv, mat, corners, targetGridSize);
        if (res.success && res.bitmap) {
          luckyCandidates.push({
            index: i,
            sharpness: res.sharpness || 0,
            result: res,
          });
        }
      }
    } catch {
      // ignore single burst frame failure
    }
  }

  if (luckyCandidates.length === 0) {
    return {
      success: false,
      bestIndex: -1,
      bestResult: null,
      luckyCandidates: [],
      topCandidates: [],
      error: 'None of the burst snapshots met the quality and corner sanity criteria.',
    };
  }

  // Rank by sharpness (highest Laplacian variance first = least motion blur)
  luckyCandidates.sort((a, b) => b.sharpness - a.sharpness);

  const best = luckyCandidates[0]!;

  return {
    success: true,
    bestIndex: best.index,
    bestResult: best.result,
    luckyCandidates,
    topCandidates: luckyCandidates,
  };
}
