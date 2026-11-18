import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getPushPublicKey,
  removePushSubscription,
  savePushSubscription,
  sendTestPush,
} from "@/lib/push.functions";
import { useAnonToken } from "./useAnonToken";
import { useDeviceIdentity } from "./useDeviceIdentity";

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
  const fetchKey = useServerFn(getPushPublicKey);
  const saveSub = useServerFn(savePushSubscription);
  const removeSub = useServerFn(removePushSubscription);
  const triggerTest = useServerFn(sendTestPush);
  const anonToken = useAnonToken();
  const { ready: deviceReady } = useDeviceIdentity();

  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  const syncExistingSubscription = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const perm = Notification.permission;
    setPermission(perm);

    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        setSubscribed(false);
        return;
      }
      const existing = await reg.pushManager.getSubscription();
      setSubscribed(Boolean(existing));

      if (existing && deviceReady) {
        const p256dh = bufferToBase64Url(existing.getKey("p256dh"));
        const auth = bufferToBase64Url(existing.getKey("auth"));
        if (p256dh && auth) {
          await saveSub({
            data: {
              endpoint: existing.endpoint,
              p256dh,
              auth,
              anonToken: anonToken || undefined,
            },
          });
        }
      }
    } catch {
      // ignore initial sync errors
    }
  }, [anonToken, deviceReady, saveSub]);

  useEffect(() => {
    const ok =
      typeof window !== "undefined" &&
      "Notification" in window &&
      "serviceWorker" in navigator;
    setSupported(ok);
    if (!ok) return;
    void syncExistingSubscription();
  }, [syncExistingSubscription]);

  const enablePush = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return { ok: false, reason: "Notifications are not supported in this browser." };
    }
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        return { ok: false, reason: "Permission was declined. Allow notifications in browser settings." };
      }

      if ("serviceWorker" in navigator && "PushManager" in window) {
        const reg = await getReadyServiceWorker();
        if (reg) {
          let sub = await reg.pushManager.getSubscription();
          if (!sub) {
            const { publicKey } = await fetchKey();
            sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(publicKey),
            });
          }
          const p256dh = bufferToBase64Url(sub.getKey("p256dh"));
          const auth = bufferToBase64Url(sub.getKey("auth"));
          if (p256dh && auth) {
            await saveSub({
              data: {
                endpoint: sub.endpoint,
                p256dh,
                auth,
                anonToken: anonToken || undefined,
              },
            });
            setSubscribed(true);
          }
        }
      }

      return { ok: true as const };
    } catch (err) {
      // Permission granted even if browser push endpoint is restricted (e.g. iframe preview)
      if (Notification.permission === "granted") {
        return { ok: true as const };
      }
      return {
        ok: false as const,
        reason: err instanceof Error ? err.message : "Could not enable push notifications.",
      };
    } finally {
      setBusy(false);
    }
  }, [anonToken, fetchKey, saveSub]);

  const disablePush = useCallback(async () => {
    setBusy(true);
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          const endpoint = sub.endpoint;
          await sub.unsubscribe();
          await removeSub({ data: { endpoint } }).catch(() => {});
        }
      }
      setSubscribed(false);
    } finally {
      setBusy(false);
    }
  }, [removeSub]);

  const sendTestNotification = useCallback(async () => {
    setBusy(true);
    try {
      const res = await triggerTest({ data: { anonToken: anonToken || undefined } });
      if (res.sent > 0) return { ok: true as const, via: "push" as const };
      if ("serviceWorker" in navigator && Notification.permission === "granted") {
        const reg = await getReadyServiceWorker();
        if (reg) {
          await reg.showNotification("Matchbox Notifications Ready", {
            body: "You'll see instant alerts when new messages arrive.",
            icon: "/icon-192.png",
            badge: "/icon-192.png",
            tag: "matchbox-test",
            data: { url: "/chats" },
          });
          return { ok: true as const, via: "sw" as const };
        }
      }
      return { ok: false as const, reason: "Enable notifications first." };
    } catch (err) {
      return {
        ok: false as const,
        reason: err instanceof Error ? err.message : "Could not send test notification.",
      };
    } finally {
      setBusy(false);
    }
  }, [anonToken, triggerTest]);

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
