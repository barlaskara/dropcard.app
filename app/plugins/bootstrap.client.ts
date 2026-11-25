import { watch } from "vue";
import { setAnonIdentityDisabled } from "~/utils/anon";
import { supportsAnonymousDeviceIdentity } from "~/utils/device-identity";
import { registerActiveNuxtApp } from "~/utils/nuxt-context";
import { clearUserBrowserCaches } from "~/utils/wipe-device";
import {
  createEmailAccountIdentity,
  getOrCreateCryptoIdentity,
  saveCryptoIdentity,
} from "~~/shared/identity/identity";
import { useMatchbox } from "~/composables/useMatchbox";
import { useTheme } from "~/composables/useTheme";
import {
  bindCurrentDeviceToAccount,
  ensureEmailDeviceSession,
  initDeviceIdentity,
  isManualAuthTransition,
  rotateDeviceIdentity,
  useDeviceIdentity,
} from "~/composables/useDeviceIdentity";
import { initAuthed, useAuthed } from "~/composables/useAuthed";
import { initPWAInstall } from "~/composables/usePWAInstall";
import { useNotifications } from "~/composables/useNotifications";

/**
 * Single client-only Nuxt bootstrap plugin.
 * Defers all client-only state hydration (`localStorage`, Supabase auth session,
 * device identity, PWA install prompt) until Nuxt's root `<Suspense>` finishes
 * hydrating async layouts & pages (`app:suspense:resolve`, when
 * `nuxtApp.isHydrating` becomes `false`), guaranteeing identical server &
 * client VNodes with zero hydration mismatches.
 */
export default defineNuxtPlugin((nuxtApp) => {
  let booted = false;

  const boot = () => {
    if (booted) return;
    booted = true;
    registerActiveNuxtApp(nuxtApp);
    nuxtApp.runWithContext(() => {
      const legacyAnonDisabled = !supportsAnonymousDeviceIdentity();
      if (legacyAnonDisabled) {
        setAnonIdentityDisabled(true);
      }

      // 1. Register Service Worker once & warm offline shell/page caches once per session
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker
          .register("/sw-push.js", { scope: "/", updateViaCache: "none" })
          .then((reg) => {
            if (!navigator.onLine || !reg.active) return;
            try {
              if (!window.sessionStorage.getItem("dn_sw_warmed_v3")) {
                window.sessionStorage.setItem("dn_sw_warmed_v3", "1");
                reg.active.postMessage({ type: "WARM_CACHE" });
              }
            } catch {
              reg.active.postMessage({ type: "WARM_CACHE" });
            }
          })
          .catch(() => {});
      }

      // 2. Capture PWA install prompt
      initPWAInstall();

      // 3. Hydrate local DropNote state, theme preference, persistence watcher, and pool/reconcile intervals
      const matchbox = useMatchbox();
      matchbox.hydrateAndStartSync();
      const { initTheme } = useTheme();
      initTheme();

      // 4. Boot optional Supabase auth session + cryptographic device session + account isolation
      const { deviceId, ready: deviceReady, anonSupported } = useDeviceIdentity();
      if (legacyAnonDisabled) {
        anonSupported.value = false;
      }

      initAuthed();
      void initDeviceIdentity();

      const { authed, session, ready: authReady } = useAuthed();

      // Silent on-device cryptographic identity onboarding (modern browsers only)
      let onboardingInFlight = false;
      watch(
        [
          matchbox.loaded,
          () => matchbox.state.value.onboarded,
          () => matchbox.state.value.identity,
          anonSupported,
        ],
        ([isLoaded, onboarded, identity, canUseAnon]) => {
          if (!isLoaded || !canUseAnon || (onboarded && identity) || onboardingInFlight) return;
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

      window.addEventListener("online", () => {
        if (anonSupported.value) {
          void initDeviceIdentity();
        } else if (authed.value && !deviceId.value) {
          void ensureEmailDeviceSession();
        }
        if ("serviceWorker" in navigator) {
          navigator.serviceWorker
            .getRegistration()
            .then((reg) => {
              reg?.active?.postMessage({ type: "WARM_CACHE" });
            })
            .catch(() => {});
        }
      });

      let adoptedBindingKey: string | null = null;
      let previousUserId: string | null = null;
      let switchingAccount = false;

      const mintFreshCryptoHandle = async () => {
        if (!anonSupported.value) return;
        try {
          const freshCrypto = await getOrCreateCryptoIdentity();
          const normalized = { ...freshCrypto, anonymity: freshCrypto.anonymity ?? 0.15 };
          saveCryptoIdentity(normalized);
          matchbox.completeOnboarding(normalized);
        } catch {
          // watcher above will retry onboarding
        }
      };

      const ensureEmailProfileHandle = (uId: string) => {
        const cur = matchbox.state.value.identity;
        if (!cur || !matchbox.state.value.onboarded || cur.algorithm === "Email-Verified") {
          const emailId = createEmailAccountIdentity(uId);
          const merged = cur
            ? {
                ...emailId,
                avatarConfig: cur.avatarConfig,
                avatarDataUrl: cur.avatarDataUrl,
                anonymity: cur.anonymity ?? emailId.anonymity,
              }
            : emailId;
          saveCryptoIdentity(merged);
          matchbox.completeOnboarding(merged);
        }
      };

      watch(
        [deviceReady, authReady, authed, deviceId, () => session.value?.user?.id ?? null, anonSupported],
        ([isReady, isAuthReady, isAuthed, dId, uId, canUseAnon]) => {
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
                await clearUserBrowserCaches({ preserveTheme: true });
                if (canUseAnon) {
                  await mintFreshCryptoHandle();
                  await nuxtApp.runWithContext(() => rotateDeviceIdentity());
                } else {
                  ensureEmailProfileHandle(uId);
                  await nuxtApp.runWithContext(() => ensureEmailDeviceSession());
                }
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

          // Case B: Passive / cross-tab sign-out -> rotate on modern browsers, clear only on legacy browsers
          if (previousUserId && !uId) {
            previousUserId = null;
            adoptedBindingKey = null;
            if (switchingAccount) return;
            switchingAccount = true;
            void (async () => {
              try {
                await clearUserBrowserCaches({ preserveTheme: true });
                if (canUseAnon) {
                  await mintFreshCryptoHandle();
                  await nuxtApp.runWithContext(() => rotateDeviceIdentity());
                } else {
                  deviceId.value = null;
                }
              } catch {
                // ignore
              } finally {
                switchingAccount = false;
              }
            })();
            return;
          }

          previousUserId = uId;

          if (switchingAccount || !isReady || !isAuthed || !uId) return;

          if (!canUseAnon) {
            ensureEmailProfileHandle(uId);
            if (!dId) {
              void nuxtApp.runWithContext(() => ensureEmailDeviceSession());
              return;
            }
          }

          if (!dId) return;
          const bindingKey = `${dId}:${uId}`;
          if (adoptedBindingKey === bindingKey) return;
          adoptedBindingKey = bindingKey;
          void bindCurrentDeviceToAccount().catch(() => {
            adoptedBindingKey = null;
          });
        },
        { immediate: true },
      );

      // 6. Boot Supabase Realtime + state-based notification engine
      const { initNotificationEngine } = useNotifications();
      initNotificationEngine();
    });
  };

  nuxtApp.hook("app:suspense:resolve", boot);
  nuxtApp.hook("app:mounted", () => {
    if (!nuxtApp.isHydrating) {
      boot();
    }
  });
});
