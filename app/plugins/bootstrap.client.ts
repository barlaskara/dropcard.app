import { watch } from "vue";
import { toast } from "vue-sonner";
import { apiPost } from "~/utils/api";
import { getAnonToken } from "~/utils/anon";
import { getOrCreateCryptoIdentity, saveCryptoIdentity } from "~~/shared/identity/identity";
import { useMatchbox } from "~/composables/useMatchbox";
import { initDeviceIdentity, useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { initAuthed, useAuthed } from "~/composables/useAuthed";
import { initPWAInstall } from "~/composables/usePWAInstall";
import { usePendingRequestCount } from "~/composables/usePendingRequestCount";

type ChatRow = {
  id: string;
  last_body: string | null;
  last_at: string;
  last_from_me: boolean;
};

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
      // 1. Register Push Service Worker once
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("/sw-push.js").catch(() => {});
      }

      // 2. Capture PWA install prompt
      initPWAInstall();

      // 3. Hydrate local Matchbox state, persistence watcher, and pool/reconcile intervals
      const matchbox = useMatchbox();
      matchbox.hydrateAndStartSync();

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

      const { deviceId, ready: deviceReady } = useDeviceIdentity();
      const { authed, ready: authReady } = useAuthed();
      let adoptedDeviceId: string | null = null;

      watch(
        [deviceReady, authReady, authed, deviceId],
        ([isReady, isAuthReady, isAuthed, dId]) => {
          if (!isReady || !isAuthReady || !isAuthed || !dId) return;
          if (adoptedDeviceId === dId) return;
          adoptedDeviceId = dId;
          apiPost("/api/chats/bind", { anonToken: getAnonToken() || undefined }).catch(() => {
            adoptedDeviceId = null;
          });
        },
        { immediate: true },
      );

      // 6. Background incoming message notifier + pending contact request badge counter
      const route = useRoute();
      const pendingCount = usePendingRequestCount();
      let seen: Map<string, string> | null = null;
      let messageTimer: ReturnType<typeof setInterval> | null = null;
      let pendingTimer: ReturnType<typeof setInterval> | null = null;

      async function showSystemFallback(chatId: string, body: string) {
        if (!("Notification" in window) || Notification.permission !== "granted") return;
        try {
          if ("serviceWorker" in navigator) {
            const reg = await navigator.serviceWorker.getRegistration();
            if (reg) {
              await reg.showNotification("New message on Dropnote", {
                body: body.slice(0, 140),
                icon: "/icon-192.png",
                badge: "/icon-192.png",
                tag: `chat-${chatId}`,
                data: { url: `/chat/${chatId}` },
              });
              return;
            }
          }
          const n = new Notification("New message on Dropnote", {
            body: body.slice(0, 140),
            icon: "/icon-192.png",
            tag: `chat-${chatId}`,
          });
          n.onclick = () => {
            window.focus();
            void navigateTo(`/chat/${chatId}`);
          };
        } catch {
          // ignore system notification errors
        }
      }

      async function pollMessages() {
        try {
          const res = await apiPost<{ chats: ChatRow[] }>("/api/chats/list", {
            anonToken: getAnonToken() || undefined,
          });

          const first = seen === null;
          if (first) seen = new Map();
          const map = seen!;

          for (const c of res.chats) {
            const prev = map.get(c.id);
            map.set(c.id, c.last_at);
            if (first || !c.last_body || c.last_from_me) continue;
            if (prev === c.last_at) continue;
            if (route.path === `/chat/${c.id}` && !document.hidden) continue;

            if (document.hidden) {
              void showSystemFallback(c.id, c.last_body);
            } else {
              toast("New message", {
                description: c.last_body,
                action: {
                  label: "Open",
                  onClick: () => void navigateTo(`/chat/${c.id}`),
                },
              });
            }
          }
        } catch {
          // offline or not set up yet
        }
      }

      async function pollPendingRequests() {
        try {
          const r = await apiPost<{ requests: unknown[] }>("/api/contacts/list-requests", {
            anonToken: getAnonToken() || undefined,
          });
          pendingCount.value = r.requests.length;
        } catch {
          // offline
        }
      }

      watch(
        deviceReady,
        (isReady) => {
          if (messageTimer) {
            clearInterval(messageTimer);
            messageTimer = null;
          }
          if (pendingTimer) {
            clearInterval(pendingTimer);
            pendingTimer = null;
          }
          if (!isReady) return;
          void pollMessages();
          void pollPendingRequests();
          messageTimer = setInterval(() => void pollMessages(), 15000);
          pendingTimer = setInterval(() => void pollPendingRequests(), 20000);
        },
        { immediate: true },
      );
    });
  };

  nuxtApp.hook("app:suspense:resolve", boot);
  nuxtApp.hook("app:mounted", () => {
    if (!nuxtApp.isHydrating) {
      boot();
    }
  });
});
