import {
  detectMarkers,
  normalize,
  normalizeBurstLuckyFrames,
  getSquaredDetectionBox,
  type MarkerDetectionResult,
  type NormalizationResult,
  type Point,
} from '../../shared/drawcode';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cv: any = null;
let isInitializing = false;
let isReady = false;

// Extraction canvas for extracting pixels from ImageBitmap
// Feature check for OffscreenCanvas with fallback for Safari / older iOS devices
let extractionCanvas: any = null;
let extractionCtx: any = null;

function getExtractionCanvas(width: number, height: number): any {
  if (
    extractionCanvas &&
    extractionCanvas.width === width &&
    extractionCanvas.height === height &&
    extractionCtx
  ) {
    return extractionCanvas;
  }
  let canvas: any = null;
  if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(width, height);
  } else if (typeof (self as any).OffscreenCanvas !== 'undefined') {
    canvas = new (self as any).OffscreenCanvas(width, height);
  } else if (
    typeof document !== 'undefined' &&
    typeof (document as any).createElement === 'function' &&
    (document as any) !== (self as any).document
  ) {
    try {
      const el = (document as any).createElement('canvas');
      if (el && typeof el.getContext === 'function') {
        canvas = el;
        canvas.width = width;
        canvas.height = height;
      }
    } catch {
      canvas = null;
    }
  }

  extractionCanvas = canvas;
  extractionCtx =
    canvas && typeof canvas.getContext === 'function'
      ? canvas.getContext('2d', { willReadFrequently: true })
      : null;
  return extractionCanvas;
}

async function initOpenCV(): Promise<void> {
  if (isReady && cv && cv.Mat) return;
  if (isInitializing) {
    while (isInitializing) {
      await new Promise((r) => setTimeout(r, 50));
    }
    return;
  }

  isInitializing = true;

  try {
    // Concurrently fetch wasm binary and js script
    const [wasmRes, scriptRes] = await Promise.all([
      fetch('/opencv/opencv.wasm'),
      fetch('/opencv/opencv.js'),
    ]);

    if (!wasmRes.ok) {
      throw new Error(`Failed to load opencv.wasm (HTTP ${wasmRes.status})`);
    }
    if (!scriptRes.ok) {
      throw new Error(`Failed to load opencv.js (HTTP ${scriptRes.status})`);
    }

    const wasmBinary = await wasmRes.arrayBuffer();
    const scriptText = await scriptRes.text();

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (!isReady) {
          isInitializing = false;
          reject(new Error('OpenCV initialization timed out'));
        }
      }, 25000);

      // In Web Worker, document is undefined, and window may not equal self.
      // Polyfill document and window to prevent ReferenceErrors in Emscripten opencv.js
      const fakeDoc = {
        currentScript: { src: '/opencv/opencv.js' },
        createElement: (tag?: string) => {
          if (tag === 'canvas') return null;
          return {};
        },
        getElementsByTagName: () => [],
      };

      (self as any).window = self;
      (self as any).document = fakeDoc;

      // Configure Module with preloaded WebAssembly binary
      const moduleObj: any = {
        wasmBinary,
        onRuntimeInitialized() {
          clearTimeout(timeout);
          cv = moduleObj;
          (self as any).cv = moduleObj;
          isReady = true;
          isInitializing = false;
          postMessage({ type: 'ready' });
          resolve();
        },
      };

      (self as any).Module = moduleObj;

      try {
        // Execute the OpenCV Emscripten script in worker scope with polyfills passed
        const runScript = new Function('self', 'window', 'document', 'Module', scriptText);
        runScript(self, self, fakeDoc, moduleObj);
      } catch (err) {
        clearTimeout(timeout);
        isInitializing = false;
        reject(err);
      }
    });
  } catch (err: any) {
    isInitializing = false;
    console.error('Vision worker init error:', err);
    postMessage({ type: 'error', error: err?.message || 'Failed to initialize OpenCV' });
  }
}

self.onmessage = async (e: MessageEvent) => {
  const { type, id, data } = e.data;

  if (type === 'init') {
    await initOpenCV();
    postMessage({ type: 'init_complete', id, ready: isReady });
    return;
  }

  if (!isReady || !cv) {
    await initOpenCV();
  }

  if (type === 'process_frame') {
    const { imageBitmap, imageData, doNormalize, limitToSquaredBox, gridSize } = data;
    let width = 0;
    let height = 0;
    let srcMat: any = null;
    let grayMat: any = null;
    let ownsGray = false;
    let scale = 1.0;
    let cropOffsetX = 0;
    let cropOffsetY = 0;
    let preCroppedRoi = false;

    try {
      const shouldLimit = limitToSquaredBox !== false;

      if (imageData) {
        width = imageData.width;
        height = imageData.height;
        srcMat = cv.matFromImageData(imageData);
      } else if (imageBitmap) {
        width = imageBitmap.width;
        height = imageBitmap.height;

        if (shouldLimit) {
          // Directly crop the centered viewfinder square from native camera resolution at up to 480x480
          // (2.4x more pixels on thin pen lines than downscaling full 16:9 frame first, zero outside clutter!)
          const srcBox = getSquaredDetectionBox(width, height, 0.86);
          const targetSize = Math.min(480, srcBox.width);
          scale = targetSize / srcBox.width;
          cropOffsetX = srcBox.x;
          cropOffsetY = srcBox.y;
          preCroppedRoi = true;

          const canvas = getExtractionCanvas(targetSize, targetSize);
          if (!canvas || !extractionCtx) {
            throw new Error('Canvas extraction not supported in this environment');
          }
          extractionCtx.drawImage(
            imageBitmap,
            srcBox.x,
            srcBox.y,
            srcBox.width,
            srcBox.height,
            0,
            0,
            targetSize,
            targetSize
          );
          const imgData = extractionCtx.getImageData(0, 0, targetSize, targetSize);
          srcMat = cv.matFromImageData(imgData);
        } else {
          const maxDim = 640;
          scale = Math.min(maxDim / width, maxDim / height, 1.0);
          const procW = Math.round(width * scale);
          const procH = Math.round(height * scale);

          const canvas = getExtractionCanvas(procW, procH);
          if (!canvas || !extractionCtx) {
            throw new Error('Canvas extraction not supported in this environment');
          }

          extractionCtx.drawImage(imageBitmap, 0, 0, procW, procH);
          const imgData = extractionCtx.getImageData(0, 0, procW, procH);
          srcMat = cv.matFromImageData(imgData);
        }
      } else {
        throw new Error('No frame data provided');
      }

      const matW = srcMat.cols;
      const matH = srcMat.rows;

      // Convert RGBA -> Grayscale ONCE per frame and reuse across detection and normalization
      grayMat = srcMat;
      if (srcMat.channels() === 4) {
        grayMat = new cv.Mat();
        cv.cvtColor(srcMat, grayMat, cv.COLOR_RGBA2GRAY);
        ownsGray = true;
      } else if (srcMat.channels() === 3) {
        grayMat = new cv.Mat();
        cv.cvtColor(srcMat, grayMat, cv.COLOR_RGB2GRAY);
        ownsGray = true;
      }

      let rawDetection: MarkerDetectionResult;
      if (shouldLimit && !preCroppedRoi) {
        const roi = getSquaredDetectionBox(matW, matH, 0.86);
        const roiRect = new cv.Rect(roi.x, roi.y, roi.width, roi.height);
        const roiMat = grayMat.roi(roiRect);

        const roiDetection: MarkerDetectionResult = detectMarkers(cv, roiMat);
        roiMat.delete();

        if (roiDetection.found && roiDetection.corners) {
          rawDetection = {
            ...roiDetection,
            corners: [
              { x: roiDetection.corners[0].x + roi.x, y: roiDetection.corners[0].y + roi.y },
              { x: roiDetection.corners[1].x + roi.x, y: roiDetection.corners[1].y + roi.y },
              { x: roiDetection.corners[2].x + roi.x, y: roiDetection.corners[2].y + roi.y },
              { x: roiDetection.corners[3].x + roi.x, y: roiDetection.corners[3].y + roi.y },
            ],
          };
        } else {
          rawDetection = roiDetection;
        }
      } else {
        rawDetection = detectMarkers(cv, grayMat);
      }

      // Full-frame fallback: if pre-cropped ROI failed to lock all 4 markers (e.g. jitter or tilt shifted a corner outside the 86% box)
      if (preCroppedRoi && !rawDetection.found && imageBitmap) {
        const maxDim = 640;
        const fullScale = Math.min(maxDim / width, maxDim / height, 1.0);
        const procW = Math.round(width * fullScale);
        const procH = Math.round(height * fullScale);

        const canvas = getExtractionCanvas(procW, procH);
        if (canvas && extractionCtx) {
          extractionCtx.drawImage(imageBitmap, 0, 0, procW, procH);
          const fullImgData = extractionCtx.getImageData(0, 0, procW, procH);
          const fullSrcMat = cv.matFromImageData(fullImgData);
          let fullGrayMat = fullSrcMat;
          let ownsFullGray = false;

          if (fullSrcMat.channels() === 4) {
            fullGrayMat = new cv.Mat();
            cv.cvtColor(fullSrcMat, fullGrayMat, cv.COLOR_RGBA2GRAY);
            ownsFullGray = true;
          } else if (fullSrcMat.channels() === 3) {
            fullGrayMat = new cv.Mat();
            cv.cvtColor(fullSrcMat, fullGrayMat, cv.COLOR_RGB2GRAY);
            ownsFullGray = true;
          }

          const fullDetection: MarkerDetectionResult = detectMarkers(cv, fullGrayMat);
          if (fullDetection.found && fullDetection.corners) {
            rawDetection = fullDetection;
            scale = fullScale;
            cropOffsetX = 0;
            cropOffsetY = 0;

            if (ownsGray && grayMat) {
              grayMat.delete();
            }
            srcMat.delete();
            srcMat = fullSrcMat;
            grayMat = fullGrayMat;
            ownsGray = ownsFullGray;
          } else {
            if (ownsFullGray && fullGrayMat) {
              fullGrayMat.delete();
            }
            fullSrcMat.delete();
          }
        }
      }

      // Rescale detected corners back to original video dimensions for UI overlay
      let scaledCorners: [Point, Point, Point, Point] | null = null;
      if (rawDetection.corners && rawDetection.corners.length === 4) {
        scaledCorners = [
          { x: rawDetection.corners[0].x / scale + cropOffsetX, y: rawDetection.corners[0].y / scale + cropOffsetY },
          { x: rawDetection.corners[1].x / scale + cropOffsetX, y: rawDetection.corners[1].y / scale + cropOffsetY },
          { x: rawDetection.corners[2].x / scale + cropOffsetX, y: rawDetection.corners[2].y / scale + cropOffsetY },
          { x: rawDetection.corners[3].x / scale + cropOffsetX, y: rawDetection.corners[3].y / scale + cropOffsetY },
        ];
      }

      const detection: MarkerDetectionResult = {
        ...rawDetection,
        corners: scaledCorners,
        overlay: {
          ...rawDetection.overlay,
          quadPoints: scaledCorners || undefined,
          markerCenters: scaledCorners
            ? scaledCorners.map((p, idx) => {
                const orig = rawDetection.overlay?.markerCenters?.[idx];
                return {
                  point: p,
                  label: orig?.label || (idx === 0 ? 'TL' : idx === 1 ? 'TR' : idx === 2 ? 'BR' : 'BL'),
                  isSquare: Boolean(orig?.isSquare),
                  isDonut: Boolean(orig?.isDonut),
                  isCornerMark: Boolean(orig?.isCornerMark),
                };
              })
            : undefined,
        },
      };

      // If requested and markers found, run normalization on already-grayscale Mat
      let normalization: NormalizationResult | null = null;
      if (doNormalize && rawDetection.found && rawDetection.corners) {
        normalization = normalize(
          cv,
          grayMat,
          rawDetection.corners as [Point, Point, Point, Point],
          gridSize || 64
        );
      }

      if (ownsGray && grayMat) {
        grayMat.delete();
        grayMat = null;
      }
      srcMat.delete();
      srcMat = null;
      if (imageBitmap) {
        try {
          imageBitmap.close();
        } catch {
          // ignore
        }
      }

      postMessage({
        type: 'frame_result',
        id,
        detection,
        normalization,
      });
    } catch (err: any) {
      if (ownsGray && grayMat) {
        try {
          grayMat.delete();
        } catch {
          // ignore
        }
      }
      if (srcMat) {
        try {
          srcMat.delete();
        } catch {
          // ignore
        }
      }
      if (imageBitmap) {
        try {
          imageBitmap.close();
        } catch {
          // ignore
        }
      }
      postMessage({
        type: 'frame_error',
        id,
        error: err?.message || 'Frame processing error',
      });
    }
  }

  if (type === 'normalize_corners') {
    const { imageBitmap, imageData, corners, gridSize } = data;
    let srcMat: any = null;
    try {
      if (imageData) {
        srcMat = cv.matFromImageData(imageData);
      } else if (imageBitmap) {
        const width = imageBitmap.width;
        const height = imageBitmap.height;
        const canvas = getExtractionCanvas(width, height);
        if (!canvas || !extractionCtx) {
          throw new Error('Canvas extraction not supported in this environment');
        }
        extractionCtx.drawImage(imageBitmap, 0, 0);
        const imgData = extractionCtx.getImageData(0, 0, width, height);
        srcMat = cv.matFromImageData(imgData);
      } else {
        throw new Error('No image data provided for normalization');
      }

      const normalization: NormalizationResult = normalize(cv, srcMat, corners, gridSize || 64);

      srcMat.delete();
      srcMat = null;
      if (imageBitmap) {
        try {
          imageBitmap.close();
        } catch {
          // ignore
        }
      }

      postMessage({
        type: 'normalize_result',
        id,
        normalization,
      });
    } catch (err: any) {
      if (srcMat) {
        try {
          srcMat.delete();
        } catch {
          // ignore
        }
      }
      if (imageBitmap) {
        try {
          imageBitmap.close();
        } catch {
          // ignore
        }
      }
      postMessage({
        type: 'normalize_error',
        id,
        error: err?.message || 'Normalization failed',
      });
    }
  }

  /**
   * Processes a burst of multiple rapid frames taken in motion (Lucky Imaging).
   * Finds marker quad on each frame and selects the sharpest non-blurred snapshot.
   */
  if (type === 'process_burst') {
    const { imageBitmaps, limitToSquaredBox, gridSize } = data;
    const candidates: { mat: any; corners: [Point, Point, Point, Point]; orientationUncertain: boolean }[] = [];
    const matsToFree: any[] = [];

    try {
      if (!Array.isArray(imageBitmaps) || imageBitmaps.length === 0) {
        throw new Error('No burst bitmaps provided');
      }

      for (let i = 0; i < imageBitmaps.length; i++) {
        const bmp = imageBitmaps[i];
        const shouldLimit = limitToSquaredBox !== false;
        let imgData: ImageData;

        if (shouldLimit) {
          const srcBox = getSquaredDetectionBox(bmp.width, bmp.height, 0.86);
          const targetSize = Math.min(480, srcBox.width);
          const canvas = getExtractionCanvas(targetSize, targetSize);
          if (!canvas || !extractionCtx) continue;
          extractionCtx.drawImage(
            bmp,
            srcBox.x,
            srcBox.y,
            srcBox.width,
            srcBox.height,
            0,
            0,
            targetSize,
            targetSize
          );
          imgData = extractionCtx.getImageData(0, 0, targetSize, targetSize);
        } else {
          const maxDim = 640;
          const bScale = Math.min(maxDim / bmp.width, maxDim / bmp.height, 1.0);
          const procW = Math.round(bmp.width * bScale);
          const procH = Math.round(bmp.height * bScale);
          const canvas = getExtractionCanvas(procW, procH);
          if (!canvas || !extractionCtx) continue;
          extractionCtx.drawImage(bmp, 0, 0, procW, procH);
          imgData = extractionCtx.getImageData(0, 0, procW, procH);
        }

        const rgbaMat = cv.matFromImageData(imgData);
        const mat = new cv.Mat();
        cv.cvtColor(rgbaMat, mat, cv.COLOR_RGBA2GRAY);
        rgbaMat.delete();
        matsToFree.push(mat);

        const detection: MarkerDetectionResult = detectMarkers(cv, mat);

        if (detection.found && detection.corners) {
          candidates.push({
            mat,
            corners: detection.corners as [Point, Point, Point, Point],
            orientationUncertain: detection.orientationUncertain,
          });
        } else if (shouldLimit) {
          // Burst ROI fallback: if cropped ROI missed markers, try full frame
          const maxDim = 640;
          const bScale = Math.min(maxDim / bmp.width, maxDim / bmp.height, 1.0);
          const procW = Math.round(bmp.width * bScale);
          const procH = Math.round(bmp.height * bScale);
          const canvas = getExtractionCanvas(procW, procH);
          if (canvas && extractionCtx) {
            extractionCtx.drawImage(bmp, 0, 0, procW, procH);
            const fullImgData = extractionCtx.getImageData(0, 0, procW, procH);
            const fullRgbaMat = cv.matFromImageData(fullImgData);
            const fullMat = new cv.Mat();
            cv.cvtColor(fullRgbaMat, fullMat, cv.COLOR_RGBA2GRAY);
            fullRgbaMat.delete();

            const fullDet = detectMarkers(cv, fullMat);
            if (fullDet.found && fullDet.corners) {
              matsToFree.push(fullMat);
              candidates.push({
                mat: fullMat,
                corners: fullDet.corners as [Point, Point, Point, Point],
                orientationUncertain: fullDet.orientationUncertain,
              });
            } else {
              fullMat.delete();
            }
          }
        }
      }

      if (candidates.length === 0) {
        postMessage({
          type: 'burst_result',
          id,
          success: false,
          error: 'Could not lock onto all 4 corner markers in burst snapshots.',
        });
        return;
      }

      // Rank by Laplacian variance and pick the single sharpest frame (least motion blur)
      const burstResult = normalizeBurstLuckyFrames(cv, candidates, gridSize || 64);
      const bestCandidate =
        burstResult.bestIndex >= 0 && burstResult.bestIndex < candidates.length
          ? candidates[burstResult.bestIndex]
          : null;

      postMessage({
        type: 'burst_result',
        id,
        success: burstResult.success,
        bestResult: burstResult.bestResult,
        orientationUncertain: bestCandidate?.orientationUncertain ?? false,
        topCandidatesCount: burstResult.topCandidates.length,
        error: burstResult.error,
      });
    } catch (err: any) {
      postMessage({
        type: 'burst_error',
        id,
        error: err?.message || 'Burst processing failed',
      });
    } finally {
      // Free all OpenCV mats
      for (const m of matsToFree) {
        try {
          m.delete();
        } catch {
          // ignore
        }
      }
      // Close all transferred bitmaps
      if (Array.isArray(imageBitmaps)) {
        for (const b of imageBitmaps) {
          try {
            b.close();
          } catch {
            // ignore
          }
        }
      }
    }
  }
};
