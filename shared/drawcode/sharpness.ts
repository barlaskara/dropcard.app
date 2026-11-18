import { CONFIG } from './config.ts';
import type { OpenCVInstance } from './matTracker.ts';

export interface ImageQualityMetrics {
  sharpness: number;
  brightness: number;
  isSharp: boolean;
  isBrightEnough: boolean;
  hints: string[];
}

/**
 * Computes the variance of the Laplacian (sharpness) and mean brightness on an OpenCV grayscale matrix.
 */
export function evaluateImageQuality(cv: OpenCVInstance, grayMat: OpenCVInstance): ImageQualityMetrics {
  const hints: string[] = [];

  // Brightness check (mean pixel value)
  const meanScalar = cv.mean(grayMat);
  const brightness = meanScalar[0];

  const isBrightEnough = brightness >= CONFIG.MIN_BRIGHTNESS;
  if (!isBrightEnough) {
    hints.push('Too dark — move into better light or turn on torch');
  }

  // Sharpness check using Laplacian variance
  let sharpness = 0;
  const laplacian = new cv.Mat();
  const meanMat = new cv.Mat();
  const stddevMat = new cv.Mat();

  try {
    cv.Laplacian(grayMat, laplacian, cv.CV_32F, 1, 1, 0, cv.BORDER_DEFAULT);
    cv.meanStdDev(laplacian, meanMat, stddevMat);
    const stddev = stddevMat.data64F[0];
    sharpness = stddev * stddev;
  } catch {
    sharpness = 0;
  } finally {
    laplacian.delete();
    meanMat.delete();
    stddevMat.delete();
  }

  const isSharp = sharpness >= CONFIG.SHARPNESS_MIN_VARIANCE;
  if (!isSharp) {
    hints.push('Hold steady — image is blurry');
  }

  return {
    sharpness,
    brightness,
    isSharp,
    isBrightEnough,
    hints,
  };
}
