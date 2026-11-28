import { onMounted, onUnmounted } from "vue";
import { getActiveNuxtApp, runInNuxtContext } from "~/utils/nuxt-context";

let listenersBound = false;

export function reportNetworkOffline() {
  if (typeof window === "undefined") return;
  try {
    runInNuxtContext(() => {
      const onlineState = useState<boolean>("dn-online-status", () => true);
      onlineState.value = false;
    }, getActiveNuxtApp());
  } catch {
    // outside Nuxt context
  }
}

export function reportNetworkOnline() {
  if (typeof window === "undefined") return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  try {
    runInNuxtContext(() => {
      const onlineState = useState<boolean>("dn-online-status", () => true);
      onlineState.value = true;
    }, getActiveNuxtApp());
  } catch {
    // outside Nuxt context
  }
}

export async function checkConnection(): Promise<boolean> {
  if (typeof window === "undefined") return true;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    reportNetworkOffline();
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const res = await fetch("/api/health", {
      cache: "no-store",
      signal: controller.signal,
    });
    if (res.ok) {
      reportNetworkOnline();
      return true;
    }
    reportNetworkOffline();
    return false;
  } catch {
    reportNetworkOffline();
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function useOnlineStatus() {
  const isOnline = useState<boolean>("dn-online-status", () => true);

  const handleOnline = () => {
    isOnline.value = true;
  };
  const handleOffline = () => {
    isOnline.value = false;
  };

  onMounted(() => {
    if (typeof navigator !== "undefined" && typeof navigator.onLine === "boolean") {
      isOnline.value = navigator.onLine;
    }
    if (!listenersBound) {
      listenersBound = true;
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
    }
  });

  onUnmounted(() => {
    // Keep global state synchronized while any mounted client page is active
  });

  return isOnline;
}
