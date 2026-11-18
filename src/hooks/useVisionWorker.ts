import { useEffect, useRef, useState, useCallback } from 'react';
import type {
  MarkerDetectionResult,
  NormalizationResult,
  Point,
  GridSize,
} from '@/lib/drawcode';

interface ProcessFrameResult {
  detection: MarkerDetectionResult;
  normalization: NormalizationResult | null;
}

export interface ProcessBurstResult {
  success: boolean;
  bestResult?: NormalizationResult;
  orientationUncertain?: boolean;
  topCandidatesCount?: number;
  error?: string;
}

export function useVisionWorker() {
  const workerRef = useRef<Worker | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pendingRequests = useRef<Map<string, { resolve: (res: any) => void; reject: (err: any) => void }>>(new Map());
  const reqIdCounter = useRef(0);
  const isBusy = useRef(false);
  const [workerLatency, setWorkerLatency] = useState<number>(0);
  const startTimeMap = useRef<Map<string, number>>(new Map());

  const initWorker = useCallback(() => {
    if (workerRef.current) return;

    setIsLoading(true);
    setError(null);

    try {
      const worker = new Worker(new URL('../workers/vision.worker.ts', import.meta.url), {
        type: 'module',
      });

      worker.onmessage = (e: MessageEvent) => {
        const { type, id, ready, detection, normalization, error: errMsg } = e.data;

        if (type === 'ready' || (type === 'init_complete' && ready)) {
          setIsReady(true);
          setIsLoading(false);
        }

        if (type === 'error') {
          setError(errMsg);
          setIsLoading(false);
        }

        if (id && pendingRequests.current.has(id)) {
          const startTime = startTimeMap.current.get(id);
          if (startTime) {
            setWorkerLatency(Math.round(performance.now() - startTime));
            startTimeMap.current.delete(id);
          }
          const { resolve, reject } = pendingRequests.current.get(id)!;
          pendingRequests.current.delete(id);
          isBusy.current = false;

          if (type === 'frame_result') {
            resolve({ detection, normalization });
          } else if (type === 'normalize_result') {
            resolve(normalization);
          } else if (type === 'burst_result') {
            resolve({
              success: Boolean(e.data.success),
              bestResult: e.data.bestResult,
              orientationUncertain: Boolean(e.data.orientationUncertain),
              topCandidatesCount: e.data.topCandidatesCount,
              error: e.data.error,
            } satisfies ProcessBurstResult);
          } else {
            reject(new Error(errMsg || e.data.error || 'Worker error'));
          }
        }
      };

      worker.onerror = (err) => {
        console.error('Vision worker error:', err);
        setError('Vision worker failed to initialize');
        setIsLoading(false);
        isBusy.current = false;
        pendingRequests.current.forEach(({ reject }) => reject(new Error('Vision worker error')));
        pendingRequests.current.clear();
        startTimeMap.current.clear();
      };

      worker.postMessage({ type: 'init' });
      workerRef.current = worker;
    } catch (err: any) {
      setError(err?.message || 'Failed to spawn worker');
      setIsLoading(false);
    }
  }, []);

  const processFrame = useCallback(
    async (
      frame: ImageBitmap | ImageData,
      doNormalize = false,
      limitToSquaredBox = true,
      gridSize: GridSize = 64
    ): Promise<ProcessFrameResult | null> => {
      if (!workerRef.current || !isReady || isBusy.current) {
        if ('close' in frame && typeof frame.close === 'function') {
          try {
            frame.close();
          } catch {
            // ignore
          }
        }
        return null;
      }

      if ('width' in frame && (frame.width === 0 || frame.height === 0)) {
        return null;
      }

      isBusy.current = true;
      const id = `req-${++reqIdCounter.current}`;
      startTimeMap.current.set(id, performance.now());

      return new Promise<ProcessFrameResult>((resolve, reject) => {
        pendingRequests.current.set(id, { resolve, reject });

        try {
          if ('data' in frame) {
            workerRef.current!.postMessage(
              {
                type: 'process_frame',
                id,
                data: {
                  imageData: frame,
                  doNormalize,
                  limitToSquaredBox,
                  gridSize,
                },
              },
              [frame.data.buffer]
            );
          } else {
            if (typeof OffscreenCanvas === 'undefined') {
              try {
                const maxDim = 640;
                const scale = Math.min(maxDim / frame.width, maxDim / frame.height, 1.0);
                const procW = Math.round(frame.width * scale);
                const procH = Math.round(frame.height * scale);

                const canvas = document.createElement('canvas');
                canvas.width = procW;
                canvas.height = procH;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (!ctx) throw new Error('2D canvas context not available');
                ctx.drawImage(frame, 0, 0, procW, procH);
                const imgData = ctx.getImageData(0, 0, procW, procH);
                try {
                  frame.close();
                } catch {
                  // ignore
                }

                workerRef.current!.postMessage(
                  {
                    type: 'process_frame',
                    id,
                    data: {
                      imageData: imgData,
                      doNormalize,
                      limitToSquaredBox,
                      gridSize,
                    },
                  },
                  [imgData.data.buffer]
                );
                return;
              } catch (err) {
                try {
                  frame.close();
                } catch {
                  // ignore
                }
                isBusy.current = false;
                pendingRequests.current.delete(id);
                startTimeMap.current.delete(id);
                reject(err);
                return;
              }
            }

            workerRef.current!.postMessage(
              {
                type: 'process_frame',
                id,
                data: {
                  imageBitmap: frame,
                  doNormalize,
                  limitToSquaredBox,
                  gridSize,
                },
              },
              [frame]
            );
          }
        } catch (postErr) {
          isBusy.current = false;
          pendingRequests.current.delete(id);
          startTimeMap.current.delete(id);
          if ('close' in frame && typeof frame.close === 'function') {
            try {
              frame.close();
            } catch {
              // ignore
            }
          }
          reject(postErr);
        }
      });
    },
    [isReady]
  );

  const normalizeCorners = useCallback(
    async (
      frame: ImageBitmap | ImageData,
      corners: [Point, Point, Point, Point],
      gridSize: GridSize = 64
    ): Promise<NormalizationResult> => {
      if (!workerRef.current || !isReady) {
        if ('close' in frame && typeof frame.close === 'function') {
          try {
            frame.close();
          } catch {
            // ignore
          }
        }
        throw new Error('Worker not ready');
      }

      if ('width' in frame && (frame.width === 0 || frame.height === 0)) {
        throw new Error('Attempted to normalize detached or closed ImageBitmap');
      }

      const id = `norm-${++reqIdCounter.current}`;

      return new Promise<NormalizationResult>((resolve, reject) => {
        pendingRequests.current.set(id, { resolve, reject });

        try {
          if ('data' in frame) {
            workerRef.current!.postMessage(
              {
                type: 'normalize_corners',
                id,
                data: {
                  imageData: frame,
                  corners,
                  gridSize,
                },
              },
              [frame.data.buffer]
            );
          } else {
            if (typeof OffscreenCanvas === 'undefined') {
              try {
                const canvas = document.createElement('canvas');
                canvas.width = frame.width;
                canvas.height = frame.height;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (!ctx) throw new Error('2D canvas context not available');
                ctx.drawImage(frame, 0, 0);
                const imgData = ctx.getImageData(0, 0, frame.width, frame.height);
                try {
                  frame.close();
                } catch {
                  // ignore
                }

                workerRef.current!.postMessage(
                  {
                    type: 'normalize_corners',
                    id,
                    data: {
                      imageData: imgData,
                      corners,
                      gridSize,
                    },
                  },
                  [imgData.data.buffer]
                );
                return;
              } catch (err) {
                try {
                  frame.close();
                } catch {
                  // ignore
                }
                pendingRequests.current.delete(id);
                reject(err);
                return;
              }
            }

            workerRef.current!.postMessage(
              {
                type: 'normalize_corners',
                id,
                data: {
                  imageBitmap: frame,
                  corners,
                  gridSize,
                },
              },
              [frame]
            );
          }
        } catch (postErr) {
          pendingRequests.current.delete(id);
          if ('close' in frame && typeof frame.close === 'function') {
            try {
              frame.close();
            } catch {
              // ignore
            }
          }
          reject(postErr);
        }
      });
    },
    [isReady]
  );

  /**
   * Processes a rapid burst of ImageBitmaps via Lucky Imaging (Laplacian sharpness ranking).
   * Transfers ownership cleanly and closes bitmaps if worker is busy or unready.
   */
  const processBurstSnapshots = useCallback(
    async (
      bitmaps: ImageBitmap[],
      limitToSquaredBox = true,
      gridSize: GridSize = 64
    ): Promise<ProcessBurstResult> => {
      const validBitmaps = bitmaps.filter((b) => b && b.width > 0 && b.height > 0);
      if (!workerRef.current || !isReady || isBusy.current || validBitmaps.length === 0) {
        for (const b of bitmaps) {
          try {
            b.close();
          } catch {
            // ignore
          }
        }
        return {
          success: false,
          error: validBitmaps.length === 0 ? 'No valid burst frames' : 'Worker busy or not ready',
        };
      }

      isBusy.current = true;
      const id = `burst-${++reqIdCounter.current}`;
      startTimeMap.current.set(id, performance.now());

      return new Promise<ProcessBurstResult>((resolve, reject) => {
        pendingRequests.current.set(id, { resolve, reject });

        try {
          workerRef.current!.postMessage(
            {
              type: 'process_burst',
              id,
              data: {
                imageBitmaps: validBitmaps,
                limitToSquaredBox,
                gridSize,
              },
            },
            validBitmaps
          );
        } catch (postErr) {
          isBusy.current = false;
          pendingRequests.current.delete(id);
          startTimeMap.current.delete(id);
          for (const b of validBitmaps) {
            try {
              b.close();
            } catch {
              // ignore
            }
          }
          reject(postErr);
        }
      });
    },
    [isReady]
  );

  useEffect(() => {
    const pending = pendingRequests.current;
    const times = startTimeMap.current;
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      isBusy.current = false;
      pending.forEach(({ reject }) => reject(new Error('Vision worker terminated')));
      pending.clear();
      times.clear();
    };
  }, []);

  return {
    isReady,
    isLoading,
    error,
    workerLatency,
    isBusyRef: isBusy,
    initWorker,
    processFrame,
    normalizeCorners,
    processBurstSnapshots,
  };
}
