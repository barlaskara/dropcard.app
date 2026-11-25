/**
 * On-device identity (browser / PWA).
 *
 * A non-extractable ECDSA P-256 keypair is generated on first launch and
 * kept in IndexedDB. The private key can never be read out by JS, an
 * extension, or a copied localStorage dump — it can only be *used* to sign.
 * That key, not a guessable string, is what identifies this device.
 *
 * An Android wrapper can implement the same protocol with the Keystore.
 */
import { clearAnonToken, getAnonToken } from "./anon";

const DB_NAME = "matchbox-identity";
const STORE = "keys";
const KEY_ID = "device-keypair";
const DEVICE_ID_KEY = "matchbox.device_id";

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGet<T>(key: string): Promise<T | undefined> {
  return idb().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const req = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error);
      }),
  );
}

function idbSet(key: string, value: unknown): Promise<void> {
  return idb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
  );
}

export async function clearDeviceIdentityStorage(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DEVICE_ID_KEY);
  } catch {
    // ignore
  }
  if (typeof indexedDB === "undefined") return;
  await new Promise<void>((resolve) => {
    try {
      const openReq = indexedDB.open(DB_NAME, 1);
      openReq.onupgradeneeded = () => {
        if (!openReq.result.objectStoreNames.contains(STORE)) {
          openReq.result.createObjectStore(STORE);
        }
      };
      openReq.onsuccess = () => {
        const db = openReq.result;
        try {
          if (db.objectStoreNames.contains(STORE)) {
            const tx = db.transaction(STORE, "readwrite");
            tx.objectStore(STORE).clear();
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => {
              db.close();
              resolve();
            };
          } else {
            db.close();
            resolve();
          }
        } catch {
          db.close();
          resolve();
        }
      };
      openReq.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getOrCreateKeyPair(): Promise<CryptoKeyPair> {
  const existing = await idbGet<CryptoKeyPair>(KEY_ID);
  if (existing?.privateKey) return existing;

  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    // Private key is NOT extractable; only the public half ever leaves.
    false,
    ["sign", "verify"],
  );
  await idbSet(KEY_ID, pair);
  return pair;
}

function b64url(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function signChallenge(deviceId: string, nonce: string): Promise<string> {
  const { privateKey } = await getOrCreateKeyPair();
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    new TextEncoder().encode(`${deviceId}.${nonce}`),
  );
  return b64url(sig);
}

export function getStoredDeviceId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(DEVICE_ID_KEY);
  } catch {
    return null;
  }
}

function setStoredDeviceId(id: string) {
  try {
    window.localStorage.setItem(DEVICE_ID_KEY, id);
  } catch {
    // ignore restricted storage errors
  }
}

export function detectPlatform(): string {
  if (typeof window === "undefined") return "unknown";
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone;
  return standalone ? "pwa" : "web";
}

export type DeviceApi = {
  getDeviceIdentity: () => Promise<{
    deviceId: string | null;
    hasSession: boolean;
    requiresRotation?: boolean;
    deviceMismatch?: boolean;
  }>;
  registerDevice: (args: {
    data: { publicKeyJwk: JsonWebKey; platform?: string; legacyAnonToken?: string };
  }) => Promise<{ deviceId: string; nonce: string }>;
  requestDeviceChallenge: (args: { data: { deviceId: string } }) => Promise<{
    nonce: string | null;
    unknown: boolean;
  }>;
  verifyDeviceChallenge: (args: {
    data: { deviceId: string; nonce: string; signature: string };
  }) => Promise<{ deviceId: string }>;
};

let inflight: Promise<string | null> | null = null;

/**
 * Ensures this device has a verified, httpOnly server session.
 * Safe to call repeatedly; concurrent calls share the same promise.
 */
export function ensureDeviceSession(api: DeviceApi): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (!inflight) {
    inflight = run(api).finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

/**
 * Forces rotation to a brand-new anonymous device keypair & anonymous token,
 * registering a fresh unbound device on the server.
 */
export async function rotateDeviceSession(api: DeviceApi): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (inflight) {
    await inflight.catch(() => {});
  }
  await clearDeviceIdentityStorage();
  clearAnonToken();
  getAnonToken();
  return runFresh(api);
}

async function registerAndVerifyFresh(api: DeviceApi): Promise<string | null> {
  const pair = await getOrCreateKeyPair();
  const publicKeyJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const reg = await api.registerDevice({
    data: {
      publicKeyJwk,
      platform: detectPlatform(),
      legacyAnonToken: getAnonToken() || undefined,
    },
  });
  const signature = await signChallenge(reg.deviceId, reg.nonce);
  await api.verifyDeviceChallenge({
    data: { deviceId: reg.deviceId, nonce: reg.nonce, signature },
  });
  setStoredDeviceId(reg.deviceId);
  return reg.deviceId;
}

async function runFresh(api: DeviceApi): Promise<string | null> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    try {
      await getOrCreateKeyPair();
    } catch {
      // ignore offline
    }
    return null;
  }
  try {
    return await registerAndVerifyFresh(api);
  } catch {
    return getStoredDeviceId();
  }
}

async function run(api: DeviceApi): Promise<string | null> {
  let storedId = getStoredDeviceId();
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    try {
      await getOrCreateKeyPair();
    } catch {
      // ignore offline
    }
    return storedId;
  }

  try {
    const current = await api.getDeviceIdentity();
    if (current.requiresRotation) {
      await clearDeviceIdentityStorage();
      clearAnonToken();
      getAnonToken();
      return await registerAndVerifyFresh(api);
    }

    if (current.deviceMismatch) {
      return null;
    }

    if (current.hasSession && current.deviceId) {
      setStoredDeviceId(current.deviceId);
      return current.deviceId;
    }

    // Returning device with a key but no cookie → re-prove it.
    if (storedId) {
      try {
        const challenge = await api.requestDeviceChallenge({ data: { deviceId: storedId } });
        if (challenge.nonce) {
          const signature = await signChallenge(storedId, challenge.nonce);
          await api.verifyDeviceChallenge({
            data: { deviceId: storedId, nonce: challenge.nonce, signature },
          });
          setStoredDeviceId(storedId);
          return storedId;
        }
        if (challenge.unknown) {
          // Device record was pruned or retired; mint a clean replacement
          try {
            window.localStorage.removeItem(DEVICE_ID_KEY);
          } catch {
            // ignore
          }
          storedId = null;
        }
      } catch {
        // Stale/revoked device or offline — fall through carefully.
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          return storedId;
        }
      }
    }

    // First launch (or pruned/retired device) → register this key.
    return await registerAndVerifyFresh(api);
  } catch {
    return storedId;
  }
}
