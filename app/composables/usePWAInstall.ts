import { computed, shallowRef } from "vue";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

// Non-serializable DOM event stored client-side once by bootstrap.client.ts
const deferredPrompt = shallowRef<BeforeInstallPromptEvent | null>(null);

/**
 * Captures `beforeinstallprompt` and `appinstalled` globally from initial page
 * load so the install prompt is never missed when navigating to /profile or /settings.
 */
export function initPWAInstall() {
  if (!import.meta.client) return;

  const isInstalled = useState<boolean>("mb-pwa-installed", () => false);
  const isIOS = useState<boolean>("mb-pwa-ios", () => false);
  const isAndroid = useState<boolean>("mb-pwa-android", () => false);

  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  isInstalled.value = isStandalone;

  const userAgent = window.navigator.userAgent.toLowerCase();
  const uaDataPlatform = (
    window.navigator as Navigator & { userAgentData?: { platform?: string } }
  ).userAgentData?.platform?.toLowerCase();
  const isIPadOS =
    (/macintosh/.test(userAgent) || uaDataPlatform === "macos") &&
    window.navigator.maxTouchPoints > 1;
  isIOS.value = /iphone|ipad|ipod/.test(userAgent) || isIPadOS;
  isAndroid.value = /android/.test(userAgent);

  window.addEventListener("beforeinstallprompt", (e: Event) => {
    e.preventDefault();
    deferredPrompt.value = e as BeforeInstallPromptEvent;
  });

  window.addEventListener("appinstalled", () => {
    isInstalled.value = true;
    deferredPrompt.value = null;
  });
}

export function usePWAInstall() {
  const isInstalled = useState<boolean>("mb-pwa-installed", () => false);
  const isIOS = useState<boolean>("mb-pwa-ios", () => false);
  const isAndroid = useState<boolean>("mb-pwa-android", () => false);

  async function install(): Promise<boolean> {
    const promptEvent = deferredPrompt.value;
    if (!promptEvent) return false;
    deferredPrompt.value = null;
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === "accepted") {
        isInstalled.value = true;
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  return {
    isInstallable: computed(() => !!deferredPrompt.value),
    isInstalled,
    isIOS,
    isAndroid,
    install,
  };
}
