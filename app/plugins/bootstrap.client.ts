import { watch } from "vue";
import { registerActiveNuxtApp } from "~/utils/nuxt-context";
import { initChatCache } from "~/utils/chat-cache";
import { clearUserBrowserCaches } from "~/utils/wipe-device";
import { getOrCreateCryptoIdentity, saveCryptoIdentity } from "~~/shared/identity/identity";
import { useMatchbox } from "~/composables/useMatchbox";
import { useTheme } from "~/composables/useTheme";
import {
  bindCurrentDeviceToAccount,
  initDeviceIdentity,
  isManualAuthTransition,
  rotateDeviceIdentity,
  useDeviceIdentity,
} from "~/composables/useDeviceIdentity";
import { initAuthed, useAuthed } from "~/composables/useAuthed";
import { initAppUpdateWatcher } from "~/composables/useAppUpdate";
import { initPWAInstall } from "~/composables/usePWAInstall";
import { useNotifications } from "~/composables/useNotifications";
import {
  detachBrowserPushSubscription,
  syncPushSubscriptionIfActive,
} from "~/composables/usePushNotifications";

/**
 * Single client-only Nuxt bootstrap plugin.
 * Defers all client-only state hydration (`localStorage`, Supabase auth session,
 * device identity, PWA install prompt) until Nuxt's root `<Suspense>` finishes
 * hydrating async layouts & pages (`app:suspense:resolve`, when
 * `nuxtApp.isHydrating` becomes `false`), guaranteeing identical server &
 * client VNodes with zero hydration mismatches.
 */
function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isSaveDataEnabled(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(conn?.saveData);
}

function scheduleInstalledPwaWarm(forceCheckStandalone = true): void {
  if (typeof window === "undefined" || import.meta.dev || !navigator.onLine) return;
  if (!("serviceWorker" in navigator) || isSaveDataEnabled()) return;
  if (forceCheckStandalone && !isStandalonePwa()) return;

  try {
    if (window.sessionStorage.getItem("dn_sw_pwa_warmed_v7")) return;
  } catch {
    // proceed if sessionStorage is unavailable
  }

  const runWarm = () => {
    if (!navigator.onLine || isSaveDataEnabled()) return;
    navigator.serviceWorker.ready
      .then((reg) => {
        if (!reg.active) return;
        try {
          window.sessionStorage.setItem("dn_sw_pwa_warmed_v7", "1");
        } catch {
          // ignore storage errors
        }
        reg.active.postMessage({ type: "WARM_PWA_HEAVY" });
      })
      .catch(() => {});
  };

  const idleWin = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof idleWin.requestIdleCallback === "function") {
    idleWin.requestIdleCallback(runWarm, { timeout: 4_000 });
  } else {
    setTimeout(runWarm, 2_500);
  }
}

export default defineNuxtPlugin((nuxtApp) => {
  let booted = false;

  const boot = () => {
    if (booted) return;
    if ((window as unknown as { __dnUnsupportedBrowser?: boolean }).__dnUnsupportedBrowser) {
      return;
    }
    booted = true;
    registerActiveNuxtApp(nuxtApp);
    nuxtApp.runWithContext(() => {
      // 1. Register Service Worker once & warm offline shell/page caches once per session
      initAppUpdateWatcher(useRouter());
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker
          .register("/sw-push.js", { scope: "/", updateViaCache: "none" })
          .then((reg) => {
            if (import.meta.dev || !navigator.onLine || !reg.active) return;
            try {
              if (!window.sessionStorage.getItem("dn_sw_warmed_v7")) {
                window.sessionStorage.setItem("dn_sw_warmed_v7", "1");
                reg.active.postMessage({ type: "WARM_CACHE" });
              }
            } catch {
              reg.active.postMessage({ type: "WARM_CACHE" });
            }
            scheduleInstalledPwaWarm();
          })
          .catch(() => {});
      }

      // 2. Capture PWA install prompt & warm OpenCV/core PWA shell only once installed
      initPWAInstall();
      window.addEventListener("appinstalled", () => {
        scheduleInstalledPwaWarm(false);
      });

      // 3. Hydrate local DropNote state, theme preference, persistence watcher, and pool/reconcile intervals
      const matchbox = useMatchbox();
      matchbox.hydrateAndStartSync();
      const { initTheme } = useTheme();
      initTheme();

      // 4. Silent on-device cryptographic identity onboarding
      let onboardingInFlight = false;
      watch(
        [matchbox.loaded, () => matchbox.state.value.onboarded, () => matchbox.state.value.identity],
        ([isLoaded, onboarded, identity]) => {
          if (!isLoaded || (onboarded && identity) || onboardingInFlight) return;
          onboardingInFlight = true;
          void getOrCreateCryptoIdentity()
            .then((id) => {
              const normalized = { ...id, anonymity: id.anonymity ?? 0.15 };
              saveCryptoIdentity(normalized);
              matchbox.completeOnboarding(normalized);
            })
            .catch(() => {})
            .finally(() => {
              onboardingInFlight = false;
            });
        },
        { immediate: true },
      );

      // 5. Boot optional Supabase auth session + cryptographic device session + account isolation
      initAuthed();
      void initDeviceIdentity();

      window.addEventListener("online", () => {
        void initDeviceIdentity();
        if (!import.meta.dev && "serviceWorker" in navigator) {
          navigator.serviceWorker
            .getRegistration()
            .then((reg) => {
              reg?.active?.postMessage({ type: "WARM_CACHE" });
            })
            .catch(() => {});
          scheduleInstalledPwaWarm();
        }
      });

      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          void syncPushSubscriptionIfActive();
        }
      });

      const { authed, session, ready: authReady } = useAuthed();
      const { deviceId, ready: deviceReady } = useDeviceIdentity();
      let adoptedBindingKey: string | null = null;
      let previousUserId: string | null = null;
      let switchingAccount = false;

      const mintFreshCryptoHandle = async () => {
        try {
          const freshCrypto = await getOrCreateCryptoIdentity();
          const normalized = { ...freshCrypto, anonymity: freshCrypto.anonymity ?? 0.15 };
          saveCryptoIdentity(normalized);
          matchbox.completeOnboarding(normalized);
        } catch {
          // watcher above will retry onboarding
        }
      };

      watch(
        [deviceReady, authReady, authed, deviceId, () => session.value?.user?.id ?? null],
        ([isReady, isAuthReady, isAuthed, dId, uId]) => {
          if (!isAuthReady) return;

          if (isManualAuthTransition()) {
            previousUserId = uId;
            adoptedBindingKey = null;
            return;
          }

          // Case A: Direct switch from one email account to another without logging out first
          if (previousUserId && uId && previousUserId !== uId) {
            previousUserId = uId;
            adoptedBindingKey = null;
            if (switchingAccount) return;
            switchingAccount = true;
            void (async () => {
              try {
                await detachBrowserPushSubscription({ markUserPaused: false });
                await clearUserBrowserCaches({ preserveTheme: true });
                await mintFreshCryptoHandle();
                await nuxtApp.runWithContext(() => rotateDeviceIdentity());
                const boundId = await nuxtApp.runWithContext(() => bindCurrentDeviceToAccount());
                if (boundId) {
                  adoptedBindingKey = `${boundId}:${uId}`;
                }
              } catch {
                adoptedBindingKey = null;
              } finally {
                switchingAccount = false;
              }
            })();
            return;
          }

          // Case B: Passive / cross-tab sign-out -> rotate to a clean anonymous device
          if (previousUserId && !uId) {
            previousUserId = null;
            adoptedBindingKey = null;
            if (switchingAccount) return;
            switchingAccount = true;
            void (async () => {
              try {
                await detachBrowserPushSubscription({ markUserPaused: false });
                await clearUserBrowserCaches({ preserveTheme: true });
                await mintFreshCryptoHandle();
                await nuxtApp.runWithContext(() => rotateDeviceIdentity());
              } catch {
                // ignore
              } finally {
                switchingAccount = false;
              }
            })();
            return;
          }

          previousUserId = uId;

          if (switchingAccount || !isReady || !dId) return;
          if (!isAuthed || !uId) {
            void syncPushSubscriptionIfActive();
            return;
          }
          const bindingKey = `${dId}:${uId}`;
          if (adoptedBindingKey === bindingKey) {
            void syncPushSubscriptionIfActive();
            return;
          }
          adoptedBindingKey = bindingKey;
          void bindCurrentDeviceToAccount()
            .then(() => syncPushSubscriptionIfActive())
            .catch(() => {
              adoptedBindingKey = null;
            });
        },
        { immediate: true },
      );

      // 6. Migrate legacy localStorage chat cache into IndexedDB & boot notification engine
      void initChatCache();
      const { initNotificationEngine } = useNotifications();
      initNotificationEngine();
    });
  };

  nuxtApp.hook("app:chunkError", () => {
    if (typeof window === "undefined") return;
    try {
      const lastReloadAt = Number(window.sessionStorage.getItem("dn_chunk_reload_at") || "0");
      if (Date.now() - lastReloadAt < 15_000) return;
      window.sessionStorage.setItem("dn_chunk_reload_at", String(Date.now()));
    } catch {
      // ignore storage access errors
    }
    window.location.reload();
  });

  nuxtApp.hook("app:suspense:resolve", boot);
  nuxtApp.hook("app:mounted", () => {
    if (!nuxtApp.isHydrating) {
      boot();
    }
  });
});
