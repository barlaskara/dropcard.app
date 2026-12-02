import { onMounted } from "vue";
import { apiClient } from "~/adapters/web/apiClient";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { getActiveNuxtApp, runInNuxtContext } from "~/utils/nuxt-context";
import { useAnonToken } from "~/composables/useAnonToken";
import { useAuthed } from "~/composables/useAuthed";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";

const PUSH_SYNC_FP_KEY = "dn_push_sync_fp";
const PUSH_USER_PAUSED_KEY = "dn_push_user_paused";
let lastSyncedFingerprint: string | null = null;

function isPushUserPaused(): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    return localStorage.getItem(PUSH_USER_PAUSED_KEY) === "1";
  } catch {
    return false;
  }
}

function setPushUserPaused(paused: boolean): void {
  if (typeof localStorage === "undefined") return;
  try {
    if (paused) {
      localStorage.setItem(PUSH_USER_PAUSED_KEY, "1");
    } else {
      localStorage.removeItem(PUSH_USER_PAUSED_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}

function getSyncedPushFingerprint(): string | null {
  if (lastSyncedFingerprint !== null) return lastSyncedFingerprint;
  if (typeof sessionStorage === "undefined") return null;
  try {
    lastSyncedFingerprint = sessionStorage.getItem(PUSH_SYNC_FP_KEY);
    return lastSyncedFingerprint;
  } catch {
    return null;
  }
}

function setSyncedPushFingerprint(fp: string | null): void {
  lastSyncedFingerprint = fp;
  if (typeof sessionStorage === "undefined") return;
  try {
    if (fp === null) {
      sessionStorage.removeItem(PUSH_SYNC_FP_KEY);
    } else {
      sessionStorage.setItem(PUSH_SYNC_FP_KEY, fp);
    }
  } catch {
    // ignore storage restrictions
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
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

function arrayBuffersEqual(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false;
  const viewA = new Uint8Array(a);
  if (viewA.byteLength !== b.byteLength) return false;
  for (let i = 0; i < viewA.byteLength; i++) {
    if (viewA[i] !== b[i]) return false;
  }
  return true;
}

function hasBrowserPushSupport(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

async function getReadyServiceWorker(timeoutMs = 4000): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg) {
    reg = await navigator.serviceWorker
      .register("/sw-push.js", { scope: "/", updateViaCache: "none" })
      .catch(() => undefined);
  }
  const readyPromise = navigator.serviceWorker.ready;
  const timeoutPromise = new Promise<null>((resolve) => {
    setTimeout(() => resolve(null), timeoutMs);
  });
  return (await Promise.race([readyPromise, timeoutPromise])) ?? reg ?? null;
}

function getPushStates() {
  const nuxtApp = getActiveNuxtApp();
  return runInNuxtContext(
    () => ({
      supported: useState<boolean>("dn-push-supported", () => false),
      permission: useState<NotificationPermission>("dn-push-permission", () => "default"),
      subscribed: useState<boolean>("dn-push-subscribed", () => false),
      busy: useState<boolean>("dn-push-busy", () => false),
      vapidPublicKey: useState<string | null>("dn-push-vapid-key", () => null),
      anonToken: useAnonToken(),
      device: useDeviceIdentity(),
      auth: useAuthed(),
    }),
    nuxtApp,
  );
}

async function getServerVapidPublicKey(forceRefresh = false): Promise<string | null> {
  const { vapidPublicKey } = getPushStates();
  if (vapidPublicKey.value && !forceRefresh) return vapidPublicKey.value;
  try {
    const { publicKey } = await apiClient.push.publicKey();
    if (publicKey) {
      vapidPublicKey.value = publicKey;
      return publicKey;
    }
  } catch {
    // caller handles missing key
  }
  return vapidPublicKey.value;
}

async function upsertSubscriptionToServer(
  sub: PushSubscription,
  options?: { force?: boolean },
): Promise<void> {
  const { anonToken, device, auth } = getPushStates();
  const p256dh = bufferToBase64Url(sub.getKey("p256dh"));
  const authKey = bufferToBase64Url(sub.getKey("auth"));
  if (!p256dh || !authKey) {
    throw new Error("Could not read browser push encryption keys.");
  }
  const fp = `${sub.endpoint}|${device.deviceId.value ?? ""}|${auth.session.value?.user?.id ?? ""}|${p256dh}`;
  if (!options?.force && getSyncedPushFingerprint() === fp) {
    return;
  }
  await apiClient.push.subscribe({
    endpoint: sub.endpoint,
    p256dh,
    auth: authKey,
    anonToken: anonToken.value || undefined,
  });
  setSyncedPushFingerprint(fp);
}

let inflightSync: Promise<void> | null = null;
let syncPending = false;

/**
 * Reconciles an existing browser PushSubscription with the current device/user
 * identity and current server VAPID public key. Safe to call outside component
 * setup (e.g. from bootstrap watchers after device rotation or sign-in).
 */
export async function syncPushSubscriptionIfActive(): Promise<void> {
  if (inflightSync) {
    syncPending = true;
    return inflightSync;
  }
  syncPending = false;
  inflightSync = (async () => {
    const states = getPushStates();
    const ok = hasBrowserPushSupport();
    states.supported.value = ok;
    if (typeof window === "undefined" || !("Notification" in window)) return;
    states.permission.value = Notification.permission;
    if (!ok) return;

    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        states.subscribed.value = false;
        return;
      }
      let existing = await reg.pushManager.getSubscription();
      if (existing && states.permission.value === "denied") {
        const revokedEndpoint = existing.endpoint;
        await existing.unsubscribe().catch(() => {});
        setSyncedPushFingerprint(null);
        states.subscribed.value = false;
        if (states.device.ready.value && navigator.onLine) {
          await apiClient.push
            .unsubscribe({
              endpoint: revokedEndpoint,
              anonToken: states.anonToken.value || undefined,
            })
            .catch(() => {});
        }
        return;
      }

      if (states.permission.value !== "granted") {
        states.subscribed.value = false;
        return;
      }

      if (!existing) {
        states.subscribed.value = false;
        if (isPushUserPaused() || !states.device.ready.value || !navigator.onLine) {
          return;
        }
        const serverKey = await getServerVapidPublicKey(true);
        if (!serverKey) return;
        const activeReg = reg.active ? reg : ((await getReadyServiceWorker()) ?? reg);
        existing = await activeReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(serverKey),
        });
        states.subscribed.value = true;
        await upsertSubscriptionToServer(existing, { force: true });
        return;
      }

      setPushUserPaused(false);
      states.subscribed.value = true;
      if (!states.device.ready.value || !navigator.onLine) {
        return;
      }

      const serverKey = await getServerVapidPublicKey();
      if (serverKey) {
        const expectedBytes = urlBase64ToUint8Array(serverKey);
        const existingKey = existing.options?.applicationServerKey ?? null;
        if (existingKey && !arrayBuffersEqual(existingKey, expectedBytes)) {
          const staleEndpoint = existing.endpoint;
          await existing.unsubscribe().catch(() => {});
          setSyncedPushFingerprint(null);
          await apiClient.push
            .unsubscribe({
              endpoint: staleEndpoint,
              anonToken: states.anonToken.value || undefined,
            })
            .catch(() => {});
          existing = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: expectedBytes,
          });
          states.subscribed.value = true;
        }
      }

      if (existing) {
        await upsertSubscriptionToServer(existing);
      }
    } catch {
      // ignore background sync errors when offline or session is transitioning
    }
  })().finally(() => {
    inflightSync = null;
    if (syncPending) {
      syncPending = false;
      void syncPushSubscriptionIfActive();
    }
  });

  return inflightSync;
}

/**
 * Unsubscribes the browser PushManager subscription and notifies the server to
 * delete the endpoint row. Called on explicit disable, sign-out, account switch,
 * and device wipe.
 */
export async function detachBrowserPushSubscription(
  options?: { markUserPaused?: boolean },
): Promise<void> {
  const states = getPushStates();
  try {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe().catch(() => {});
        await apiClient.push
          .unsubscribe({
            endpoint,
            anonToken: states.anonToken.value || undefined,
          })
          .catch(() => {});
      }
    }
  } catch {
    // ignore push detach errors
  } finally {
    setSyncedPushFingerprint(null);
    if (options?.markUserPaused) {
      setPushUserPaused(true);
    }
    states.subscribed.value = false;
  }
}

export function usePushNotifications() {
  const { supported, permission, subscribed, busy, anonToken } = getPushStates();

  onMounted(() => {
    const ok = hasBrowserPushSupport();
    supported.value = ok;
    if (ok) {
      void syncPushSubscriptionIfActive();
    } else if (typeof window !== "undefined" && "Notification" in window) {
      permission.value = Notification.permission;
    }
  });

  async function enablePush() {
    if (!hasBrowserPushSupport()) {
      return { ok: false as const, reason: "Push notifications are not supported in this browser." };
    }
    busy.value = true;
    try {
      // Must be invoked synchronously inside click/tap gesture for Safari / iOS PWA
      const perm = await Notification.requestPermission();
      permission.value = perm;
      if (perm !== "granted") {
        return {
          ok: false as const,
          reason: "Permission was declined. Allow notifications in browser settings.",
        };
      }

      const reg = await getReadyServiceWorker();
      if (!reg) {
        return {
          ok: false as const,
          reason: "Service worker isn't ready yet. Reload the app and try again.",
        };
      }

      const publicKey = await getServerVapidPublicKey(true);
      if (!publicKey) {
        return {
          ok: false as const,
          reason: "Could not load push configuration from the server.",
        };
      }
      const keyBytes = urlBase64ToUint8Array(publicKey);

      let sub = await reg.pushManager.getSubscription();
      if (sub) {
        const existingKey = sub.options?.applicationServerKey ?? null;
        if (existingKey && !arrayBuffersEqual(existingKey, keyBytes)) {
          const staleEndpoint = sub.endpoint;
          await sub.unsubscribe().catch(() => {});
          setSyncedPushFingerprint(null);
          await apiClient.push
            .unsubscribe({
              endpoint: staleEndpoint,
              anonToken: anonToken.value || undefined,
            })
            .catch(() => {});
          sub = null;
        }
      }

      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes,
        });
      }

      await upsertSubscriptionToServer(sub, { force: true });
      setPushUserPaused(false);
      subscribed.value = true;
      return { ok: true as const };
    } catch (err) {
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
      await detachBrowserPushSubscription({ markUserPaused: true });
    } finally {
      busy.value = false;
    }
  }

  async function sendTestNotification() {
    busy.value = true;
    try {
      const res = await apiClient.push.test({
        anonToken: anonToken.value || undefined,
      });
      if (res.sent > 0) return { ok: true as const, via: "push" as const };
      if ("serviceWorker" in navigator && Notification.permission === "granted") {
        const reg = await getReadyServiceWorker();
        if (reg) {
          await reg.showNotification("DropNote Notifications Ready", {
            body: "You'll see instant alerts when new messages arrive.",
            icon: "/icon-192.png",
            badge: "/notification-badge-96.png",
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
