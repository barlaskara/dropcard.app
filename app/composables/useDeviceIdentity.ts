import { getAnonToken, setAnonIdentityDisabled } from "~/utils/anon";
import { apiPost } from "~/utils/api";
import { getActiveNuxtApp, runInNuxtContext } from "~/utils/nuxt-context";
import {
  clearDeviceIdentityStorage,
  ensureDeviceSession,
  rotateDeviceSession,
  supportsAnonymousDeviceIdentity,
  type DeviceApi,
} from "~/utils/device-identity";
import { getErrorStatusCode } from "~/utils/sanitize-error";
import { useNotifications } from "~/composables/useNotifications";
import { useMatchbox } from "~/composables/useMatchbox";

const deviceApi: DeviceApi = {
  getDeviceIdentity: () =>
    apiPost<{
      deviceId: string | null;
      hasSession: boolean;
      requiresRotation?: boolean;
      deviceMismatch?: boolean;
    }>("/api/device/identity"),
  registerDevice: ({ data }) =>
    apiPost<{ deviceId: string; nonce: string }>("/api/device/register", data as any),
  requestDeviceChallenge: ({ data }) =>
    apiPost<{ nonce: string | null; unknown: boolean }>("/api/device/challenge", data as any),
  verifyDeviceChallenge: ({ data }) =>
    apiPost<{ deviceId: string }>("/api/device/verify", data as any),
};

export function useDeviceIdentity() {
  const deviceId = useState<string | null>("mb-device-id", () => null);
  const ready = useState<boolean>("mb-device-ready", () => false);
  const anonSupported = useState<boolean>("mb-anon-supported", () => true);
  return { deviceId, ready, anonSupported };
}

let inflightEmailDevice: Promise<string | null> | null = null;

/**
 * Provisions or reuses a server-managed device record for an already-verified
 * email user (used on older browsers where anonymous WebCrypto keys are disabled).
 */
export function ensureEmailDeviceSession(): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (inflightEmailDevice) return inflightEmailDevice;

  const nuxtApp = getActiveNuxtApp();
  const { deviceId, ready } = runInNuxtContext(() => useDeviceIdentity(), nuxtApp);

  inflightEmailDevice = (async () => {
    try {
      const res = await apiPost<{ deviceId: string }>("/api/device/register-email", {});
      if (res?.deviceId) {
        deviceId.value = res.deviceId;
      }
      ready.value = true;
      return res?.deviceId ?? null;
    } catch {
      ready.value = true;
      return deviceId.value;
    }
  })().finally(() => {
    inflightEmailDevice = null;
  });

  return inflightEmailDevice;
}

/**
 * Called from bootstrap and recovery flows to verify or register the
 * on-device cryptographic session without duplicating work across components.
 * On unsupported legacy browsers, disables anonymous mode and marks ready
 * with deviceId = null until the user signs in with email.
 */
export async function initDeviceIdentity(force = false) {
  const { deviceId, ready, anonSupported } = useDeviceIdentity();
  if (ready.value && !force) return deviceId.value;

  if (!supportsAnonymousDeviceIdentity()) {
    anonSupported.value = false;
    setAnonIdentityDisabled(true);
    deviceId.value = null;
    ready.value = true;
    return null;
  }

  const res = await ensureDeviceSession(deviceApi);
  anonSupported.value = res.anonSupported;
  if (!res.anonSupported) {
    setAnonIdentityDisabled(true);
  }
  deviceId.value = res.deviceId;
  ready.value = true;
  return res.deviceId;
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
 * On legacy browsers where anonymous mode is disabled, clears local storage
 * without provisioning a new anonymous identity.
 */
export function rotateDeviceIdentity(): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (inflightRotate) return inflightRotate;

  const nuxtApp = getActiveNuxtApp();
  const { deviceId, ready, anonSupported } = runInNuxtContext(() => useDeviceIdentity(), nuxtApp);

  if (!anonSupported.value || !supportsAnonymousDeviceIdentity()) {
    anonSupported.value = false;
    setAnonIdentityDisabled(true);
    deviceId.value = null;
    ready.value = false;
    inflightRotate = (async () => {
      await clearDeviceIdentityStorage();
      ready.value = true;
      return null;
    })().finally(() => {
      inflightRotate = null;
    });
    return inflightRotate;
  }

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
 * On legacy browsers without anonymous mode, provisions an email-backed device
 * record first and then binds cleanly.
 */
export function bindCurrentDeviceToAccount(): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (inflightBind) return inflightBind;

  const nuxtApp = getActiveNuxtApp();
  const { deviceId, anonSupported } = runInNuxtContext(() => useDeviceIdentity(), nuxtApp);

  inflightBind = (async () => {
    if (!anonSupported.value || !supportsAnonymousDeviceIdentity()) {
      anonSupported.value = false;
      setAnonIdentityDisabled(true);
      if (!deviceId.value) {
        await runInNuxtContext(() => ensureEmailDeviceSession(), nuxtApp);
      }
      const res = await apiPost<{ ok: boolean; deviceId: string | null }>("/api/chats/bind", {});
      if (res?.deviceId) {
        deviceId.value = res.deviceId;
      }
    } else {
      if (!deviceId.value) {
        await runInNuxtContext(() => initDeviceIdentity(true), nuxtApp);
      }

      try {
        const res = await apiPost<{ ok: boolean; deviceId: string | null; requiresRotation?: boolean }>(
          "/api/chats/bind",
          { anonToken: getAnonToken() || undefined },
        );
        if (res?.requiresRotation) {
          const freshId = await runInNuxtContext(() => rotateDeviceIdentity(), nuxtApp);
          if (freshId) {
            const retry = await apiPost<{ ok: boolean; deviceId: string | null }>(
              "/api/chats/bind",
              { anonToken: getAnonToken() || undefined },
            );
            if (retry?.deviceId) deviceId.value = retry.deviceId;
          }
        } else if (res?.deviceId) {
          deviceId.value = res.deviceId;
        }
      } catch (err) {
        if (getErrorStatusCode(err) === 409) {
          const freshId = await runInNuxtContext(() => rotateDeviceIdentity(), nuxtApp);
          if (freshId) {
            const retry = await apiPost<{ ok: boolean; deviceId: string | null }>(
              "/api/chats/bind",
              { anonToken: getAnonToken() || undefined },
            );
            if (retry?.deviceId) deviceId.value = retry.deviceId;
          }
        } else {
          throw err;
        }
      }
    }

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

    return deviceId.value;
  })().finally(() => {
    inflightBind = null;
  });

  return inflightBind;
}
