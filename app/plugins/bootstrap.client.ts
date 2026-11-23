import { watch } from "vue";
import { toast } from "vue-sonner";
import { apiPost } from "~/utils/api";
import { getAnonToken } from "~/utils/anon";
import { getOrCreateCryptoIdentity, saveCryptoIdentity } from "~~/shared/identity/identity";
import { useMatchbox } from "~/composables/useMatchbox";
import { useTheme } from "~/composables/useTheme";
import { initDeviceIdentity, useDeviceIdentity } from "~/composables/useDeviceIdentity";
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
    nuxtApp.runWithContext(() => {
      // 1. Register Service Worker once & warm offline shell/page caches once per session
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker
          .register("/sw-push.js", { scope: "/", updateViaCache: "none" })
          .then((reg) => {
            if (!navigator.onLine || !reg.active) return;
            try {
              if (!window.sessionStorage.getItem("dn_sw_warmed_v2")) {
                window.sessionStorage.setItem("dn_sw_warmed_v2", "1");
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

      // 3. Hydrate local Dropnote state, theme preference, persistence watcher, and pool/reconcile intervals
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

      // 5. Boot optional Supabase auth session + cryptographic device session + auto-adopt
      initAuthed();
      void initDeviceIdentity();

      window.addEventListener("online", () => {
        void initDeviceIdentity();
        if ("serviceWorker" in navigator) {
          navigator.serviceWorker
            .getRegistration()
            .then((reg) => {
              reg?.active?.postMessage({ type: "WARM_CACHE" });
            })
            .catch(() => {});
        }
      });

      const { deviceId, ready: deviceReady } = useDeviceIdentity();
      const { authed, session, ready: authReady } = useAuthed();
      let adoptedBindingKey: string | null = null;

      watch(
        [deviceReady, authReady, authed, deviceId, () => session.value?.user?.id ?? null],
        ([isReady, isAuthReady, isAuthed, dId, uId]) => {
          if (!isReady || !isAuthReady || !isAuthed || !dId || !uId) return;
          const bindingKey = `${dId}:${uId}`;
          if (adoptedBindingKey === bindingKey) return;
          adoptedBindingKey = bindingKey;
          apiPost("/api/chats/bind", { anonToken: getAnonToken() || undefined }).catch(() => {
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
