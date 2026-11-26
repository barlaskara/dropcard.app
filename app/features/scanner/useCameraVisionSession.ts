import { onMounted, onUnmounted, toValue, watch, type MaybeRefOrGetter } from "vue";
import { useCamera } from "~/composables/useCamera";
import { useVisionWorker } from "~/composables/useVisionWorker";
import { useWakeLock } from "~/composables/useWakeLock";

export interface UseCameraVisionSessionOptions {
  active: MaybeRefOrGetter<boolean>;
  onActivate?: () => void;
  onDeactivate?: () => void;
}

/**
 * Shared camera + OpenCV vision worker + screen wake-lock session lifecycle
 * used by both DropCode Studio and the universal Scan page.
 */
export function useCameraVisionSession(options: UseCameraVisionSessionOptions) {
  const camera = useCamera();
  const worker = useVisionWorker();
  const wakeLock = useWakeLock();

  onMounted(() => {
    worker.initWorker();
    if (toValue(options.active)) {
      void camera.startCamera();
      void wakeLock.requestLock();
    }
  });

  onUnmounted(() => {
    camera.stopCamera();
    void wakeLock.releaseLock();
  });

  watch(
    () => Boolean(toValue(options.active)),
    (isActiveNow, wasActive) => {
      if (isActiveNow === wasActive) return;
      if (isActiveNow) {
        options.onActivate?.();
        void camera.startCamera();
        void wakeLock.requestLock();
      } else {
        camera.stopCamera();
        void wakeLock.releaseLock();
        options.onDeactivate?.();
      }
    },
  );

  return {
    ...camera,
    ...worker,
    ...wakeLock,
  };
}
