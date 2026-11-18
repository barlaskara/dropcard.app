/**
 * Scoped helper that tracks and deletes every cv.Mat to prevent memory leaks in Emscripten.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type OpenCVInstance = any;

export class MatTracker {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private mats: any[] = [];

  /**
   * Track an allocated cv.Mat or array of cv.Mats
   */
  track<T>(mat: T): T {
    if (mat) {
      this.mats.push(mat);
    }
    return mat;
  }

  /**
   * Delete all tracked cv.Mats in reverse allocation order
   */
  delete(): void {
    while (this.mats.length > 0) {
      const mat = this.mats.pop();
      try {
        const isDeleted = typeof mat?.isDeleted === 'function' ? mat.isDeleted() : mat?.isDeleted;
        if (mat && typeof mat.delete === 'function' && !isDeleted) {
          mat.delete();
        }
      } catch {
        // Safe ignore on already-deleted mats
      }
    }
  }
}

/**
 * Executes a function with an active MatTracker and automatically frees all tracked matrices on exit.
 */
export function withMatTracker<T>(fn: (tracker: MatTracker) => T): T {
  const tracker = new MatTracker();
  try {
    return fn(tracker);
  } finally {
    tracker.delete();
  }
}
