import { ref, watch, onMounted } from "vue";
import { apiPost } from "~/utils/api";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { useAnonToken } from "~/composables/useAnonToken";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return buffer;
}

function bufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return "";
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function getReadyServiceWorker(timeoutMs = 4000): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg) {
    reg = await navigator.serviceWorker.register("/sw-push.js").catch(() => undefined);
  }
  const readyPromise = navigator.serviceWorker.ready;
  const timeoutPromise = new Promise<null>((resolve) => {
    setTimeout(() => resolve(null), timeoutMs);
  });
  return (await Promise.race([readyPromise, timeoutPromise])) ?? reg ?? null;
}

export function usePushNotifications() {
  const anonToken = useAnonToken();
  const { ready: deviceReady } = useDeviceIdentity();

  const supported = ref(false);
  const permission = ref<NotificationPermission>("default");
  const subscribed = ref(false);
  const busy = ref(false);

  async function syncExistingSubscription() {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    permission.value = Notification.permission;

    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        subscribed.value = false;
        return;
      }
      const existing = await reg.pushManager.getSubscription();
      subscribed.value = Boolean(existing);

      if (existing && deviceReady.value) {
        const p256dh = bufferToBase64Url(existing.getKey("p256dh"));
        const auth = bufferToBase64Url(existing.getKey("auth"));
        if (p256dh && auth) {
          await apiPost("/api/push/subscribe", {
            endpoint: existing.endpoint,
            p256dh,
            auth,
            anonToken: anonToken.value || undefined,
          });
        }
      }
    } catch {
      // ignore initial sync errors
    }
  }

  onMounted(() => {
    const ok =
      typeof window !== "undefined" &&
      "Notification" in window &&
      "serviceWorker" in navigator;
    supported.value = ok;
    if (ok) {
      void syncExistingSubscription();
    }
  });

  watch([deviceReady, anonToken], () => {
    if (supported.value) {
      void syncExistingSubscription();
    }
  });

  async function enablePush() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return { ok: false as const, reason: "Notifications are not supported in this browser." };
    }
    busy.value = true;
    try {
      const perm = await Notification.requestPermission();
      permission.value = perm;
      if (perm !== "granted") {
        return {
          ok: false as const,
          reason: "Permission was declined. Allow notifications in browser settings.",
        };
      }

      if ("serviceWorker" in navigator && "PushManager" in window) {
        const reg = await getReadyServiceWorker();
        if (reg) {
          let sub = await reg.pushManager.getSubscription();
          if (!sub) {
            const { publicKey } = await apiPost<{ publicKey: string }>("/api/push/public-key", {});
            sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(publicKey),
            });
          }
          const p256dh = bufferToBase64Url(sub.getKey("p256dh"));
          const auth = bufferToBase64Url(sub.getKey("auth"));
          if (p256dh && auth) {
            await apiPost("/api/push/subscribe", {
              endpoint: sub.endpoint,
              p256dh,
              auth,
              anonToken: anonToken.value || undefined,
            });
            subscribed.value = true;
          }
        }
      }

      return { ok: true as const };
    } catch (err) {
      if (Notification.permission === "granted") {
        return { ok: true as const };
      }
      return {
        ok: false as const,
        reason: sanitizeErrorMessage(err, "Could not enable push notifications.", {
          offlineMessage: "You are currently offline. Reconnect to enable push notifications.",
        }),
      };
    } finally {
      busy.value = false;
    }
  }

  async function disablePush() {
    busy.value = true;
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          const endpoint = sub.endpoint;
          await sub.unsubscribe();
          await apiPost("/api/push/unsubscribe", { endpoint }).catch(() => {});
        }
      }
      subscribed.value = false;
    } finally {
      busy.value = false;
    }
  }

  async function sendTestNotification() {
    busy.value = true;
    try {
      const res = await apiPost<{ sent: number }>("/api/push/test", {
        anonToken: anonToken.value || undefined,
      });
      if (res.sent > 0) return { ok: true as const, via: "push" as const };
      if ("serviceWorker" in navigator && Notification.permission === "granted") {
        const reg = await getReadyServiceWorker();
        if (reg) {
          await reg.showNotification("DropNote Notifications Ready", {
            body: "You'll see instant alerts when new messages arrive.",
            icon: "/icon-192.png",
            badge: "/icon-192.png",
            tag: "dropnote-test",
            data: { url: "/chats" },
          });
          return { ok: true as const, via: "sw" as const };
        }
      }
      return { ok: false as const, reason: "Enable notifications first." };
    } catch (err) {
      return {
        ok: false as const,
        reason: sanitizeErrorMessage(err, "Could not send test notification.", {
          offlineMessage: "You are currently offline. Reconnect to test push notifications.",
        }),
      };
    } finally {
      busy.value = false;
    }
  }

  return {
    supported,
    permission,
    subscribed,
    busy,
    enablePush,
    disablePush,
    sendTestNotification,
  };
}
