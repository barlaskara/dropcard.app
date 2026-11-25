import { ref, onMounted, onUnmounted } from "vue";

export function useWakeLock() {
  const isLocked = ref(false);
  let sentinel: any = null;

  async function requestLock() {
    if (typeof navigator !== "undefined" && "wakeLock" in navigator && !sentinel) {
      try {
        const s = await (navigator as any).wakeLock.request("screen");
        sentinel = s;
        isLocked.value = true;

        s.addEventListener("release", () => {
          sentinel = null;
          isLocked.value = false;
        });
      } catch (err: unknown) {
        const name =
          typeof err === "object" && err !== null && "name" in err
            ? String((err as { name?: unknown }).name)
            : "";
        if (name !== "NotAllowedError" && name !== "AbortError") {
          console.warn("Wake lock request error:", err);
        }
      }
    }
  }

  async function releaseLock() {
    if (sentinel) {
      try {
        await sentinel.release();
      } catch {
        // ignore
      }
      sentinel = null;
      isLocked.value = false;
    }
  }

  const handleVisibility = () => {
    if (document.visibilityState === "visible" && isLocked.value) {
      void requestLock();
    }
  };

  onMounted(() => {
    document.addEventListener("visibilitychange", handleVisibility);
  });

  onUnmounted(() => {
    document.removeEventListener("visibilitychange", handleVisibility);
    void releaseLock();
  });

  return { isLocked, requestLock, releaseLock };
}
