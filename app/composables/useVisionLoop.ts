import { onUnmounted, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from "vue";

export interface VisionDims {
  width: number;
  height: number;
}

export function useVisionLoop(options: {
  enabled: MaybeRefOrGetter<boolean>;
  isVideoReady: Ref<boolean>;
  isWorkerReady: Ref<boolean>;
  videoRef: Ref<HTMLVideoElement | null>;
  grabFrame: () => Promise<ImageBitmap | ImageData | null>;
  intervalMs?: number;
  shouldSkipFrame?: () => boolean;
  onFrame: (
    frame: ImageBitmap | ImageData,
    ctx: { dims: VisionDims; isStale: () => boolean },
  ) => Promise<void>;
}) {
  const videoDims = ref<VisionDims>({ width: 0, height: 0 });
  let gen = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function stopLoop() {
    gen++;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function startLoop() {
    if (typeof window === "undefined") return;
    stopLoop();
    const generation = ++gen;
    const intervalMs = options.intervalMs ?? 100;

    const tick = async () => {
      if (generation !== gen) return;

      const video = options.videoRef.value;
      if (
        video &&
        video.videoWidth > 0 &&
        (videoDims.value.width !== video.videoWidth || videoDims.value.height !== video.videoHeight)
      ) {
        videoDims.value = { width: video.videoWidth, height: video.videoHeight };
      }

      if (
        options.isVideoReady.value &&
        options.isWorkerReady.value &&
        !options.shouldSkipFrame?.()
      ) {
        const frame = await options.grabFrame();
        if (generation !== gen) {
          if (frame && "close" in frame) {
            try {
              frame.close();
            } catch {
              // ignore
            }
          }
          return;
        }
        if (frame) {
          try {
            await options.onFrame(frame, {
              dims: videoDims.value,
              isStale: () => generation !== gen,
            });
          } catch {
            // ignore transient error
          }
        }
      }

      if (generation === gen) {
        timer = setTimeout(() => {
          timer = null;
          void tick();
        }, intervalMs);
      }
    };

    void tick();
  }

  watch(
    () => Boolean(toValue(options.enabled)),
    (active) => {
      if (active) startLoop();
      else stopLoop();
    },
    { immediate: true },
  );

  onUnmounted(() => {
    stopLoop();
  });

  return { videoDims };
}
