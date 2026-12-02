import { apiClient } from "~/adapters/web/apiClient";
import { getAnonToken } from "~/utils/anon";
import { getActiveNuxtApp, runInNuxtContext } from "~/utils/nuxt-context";
import {
  ensureDeviceSession,
  rotateDeviceSession,
  type DeviceApi,
} from "~/utils/device-identity";
import { getErrorStatusCode } from "~/utils/sanitize-error";
import { useNotifications } from "~/composables/useNotifications";
import { useMatchbox } from "~/composables/useMatchbox";

const deviceApi: DeviceApi = {
  getDeviceIdentity: () => apiClient.identity.get(),
  registerDevice: ({ data }) => apiClient.identity.register(data as any),
  requestDeviceChallenge: ({ data }) => apiClient.identity.challenge(data as any),
  verifyDeviceChallenge: ({ data }) => apiClient.identity.verify(data as any),
};

export function useDeviceIdentity() {
  const deviceId = useState<string | null>("mb-device-id", () => null);
  const ready = useState<boolean>("mb-device-ready", () => false);
  return { deviceId, ready };
}

/**
 * Called from bootstrap and recovery flows to verify or register the
 * on-device cryptographic session without duplicating work across components.
 */
export async function initDeviceIdentity(force = false) {
  const { deviceId, ready } = useDeviceIdentity();
  if (ready.value && !force) return deviceId.value;
  const id = await ensureDeviceSession(deviceApi);
  deviceId.value = id;
  ready.value = true;
  return id;
}

let manualTransitionDepth = 0;
let inflightRotate: Promise<string | null> | null = null;

export function setManualAuthTransition(active: boolean): void {
  if (active) {
    manualTransitionDepth += 1;
  } else {
    manualTransitionDepth = Math.max(0, manualTransitionDepth - 1);
  }
}

export function isManualAuthTransition(): boolean {
  return manualTransitionDepth > 0;
}

/**
 * Rotates this browser to a brand-new anonymous WebCrypto device identity and
 * anonymous token (used on sign-out, account switch, or device deletion).
 */
export function rotateDeviceIdentity(): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (inflightRotate) return inflightRotate;

  const nuxtApp = getActiveNuxtApp();
  const { deviceId, ready } = runInNuxtContext(() => useDeviceIdentity(), nuxtApp);

  deviceId.value = null;
  ready.value = false;

  inflightRotate = (async () => {
    const id = await rotateDeviceSession(deviceApi);
    deviceId.value = id;
    ready.value = true;
    return id;
  })().finally(() => {
    inflightRotate = null;
  });

  return inflightRotate;
}

let inflightBind: Promise<string | null> | null = null;

/**
 * Single-flight helper that attaches the active browser device + pre-login
 * anonymous chats/Notes to the signed-in email account and refreshes synced state.
 */
export function bindCurrentDeviceToAccount(
  options: { awaitBackgroundSync?: boolean } = {},
): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (inflightBind) return inflightBind;

  const nuxtApp = getActiveNuxtApp();
  const { deviceId } = runInNuxtContext(() => useDeviceIdentity(), nuxtApp);

  inflightBind = (async () => {
    if (!deviceId.value) {
      await runInNuxtContext(() => initDeviceIdentity(true), nuxtApp);
    }

    try {
      const res = await apiClient.chats.bind({
        anonToken: getAnonToken() || undefined,
      });
      if (res?.requiresRotation) {
        const freshId = await runInNuxtContext(() => rotateDeviceIdentity(), nuxtApp);
        if (freshId) {
          const retry = await apiClient.chats.bind({
            anonToken: getAnonToken() || undefined,
          });
          if (retry?.deviceId) deviceId.value = retry.deviceId;
        }
      } else if (res?.deviceId) {
        deviceId.value = res.deviceId;
      }
    } catch (err) {
      if (getErrorStatusCode(err) === 409) {
        const freshId = await runInNuxtContext(() => rotateDeviceIdentity(), nuxtApp);
        if (freshId) {
          const retry = await apiClient.chats.bind({
            anonToken: getAnonToken() || undefined,
          });
          if (retry?.deviceId) deviceId.value = retry.deviceId;
        }
      } else {
        throw err;
      }
    }

    const syncNotificationsAndMatchbox = async () => {
      try {
        await runInNuxtContext(() => useNotifications().syncAll(), nuxtApp);
      } catch {
        // ignore
      }
      try {
        const matchbox = runInNuxtContext(() => useMatchbox(), nuxtApp);
        await Promise.all([matchbox.syncAccountBalance(), matchbox.syncPools()]);
      } catch {
        // ignore
      }
    };

    if (options.awaitBackgroundSync) {
      await syncNotificationsAndMatchbox();
    } else {
      void syncNotificationsAndMatchbox();
    }

    return deviceId.value;
  })().finally(() => {
    inflightBind = null;
  });

  return inflightBind;
}
