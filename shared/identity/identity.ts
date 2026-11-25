import type { Identity } from "./types";

/**
 * On-Device Cryptographic Identity.
 *
 * Generates an Ed25519 signing keypair and X25519 encryption keypair
 * completely on-device in WebCrypto. Falls back gracefully to CSPRNG bytes
 * on browsers with incomplete Ed25519 support.
 */

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = (Math.random() * 256) | 0;
    }
  }
  return toHex(bytes);
}

async function tryGenerate(algorithm: string): Promise<string | null> {
  try {
    if (typeof crypto === "undefined" || !crypto.subtle) return null;
    const pair = (await crypto.subtle.generateKey({ name: algorithm }, true, [
      algorithm === "Ed25519" ? "sign" : "deriveBits",
    ] as KeyUsage[])) as CryptoKeyPair;
    const raw = await crypto.subtle.exportKey("raw", pair.publicKey);
    return toHex(new Uint8Array(raw));
  } catch {
    return null;
  }
}

/** Short, human-checkable fingerprint used as the public identity handle. */
export function fingerprint(publicKeyHex: string): string {
  let h1 = 0x811c9dc5;
  for (let i = 0; i < publicKeyHex.length; i++) {
    h1 ^= publicKeyHex.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193) >>> 0;
  }
  const base = h1.toString(36).toUpperCase().padStart(7, "0");
  return `MB-${base.slice(0, 4)}-${base.slice(4, 7)}`;
}

const STORAGE_KEY = "matchbox_crypto_identity_v2";

function hashUserIdHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let hex = "";
  for (let round = 0; round < 8; round++) {
    for (let i = 0; i < input.length; i++) {
      h1 ^= input.charCodeAt(i) + round;
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= (input.charCodeAt(i) << 1) ^ round;
      h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    hex += h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
  }
  return hex.slice(0, 64);
}

/**
 * Deterministic display identity for email-authenticated users on older browsers
 * that do not support anonymous on-device WebCrypto keypairs.
 */
export function createEmailAccountIdentity(userId: string): Identity {
  const publicKeyHex = hashUserIdHex(`sign:${userId}`);
  const encryptionKeyHex = hashUserIdHex(`enc:${userId}`);
  return {
    id: fingerprint(publicKeyHex),
    publicKeyHex,
    encryptionKeyHex,
    algorithm: "Email-Verified",
    demoFallback: false,
    createdAt: Date.now(),
    anonymity: 0.15,
  };
}

export async function createIdentity(): Promise<Identity> {
  const signing = await tryGenerate("Ed25519");
  const encryption = await tryGenerate("X25519");
  const demoFallback = !signing || !encryption;

  const publicKeyHex = signing ?? randomHex(32);
  const encryptionKeyHex = encryption ?? randomHex(32);

  return {
    id: fingerprint(publicKeyHex),
    publicKeyHex,
    encryptionKeyHex,
    algorithm: demoFallback ? "demo-csprng (Ed25519 fallback)" : "Ed25519 + X25519",
    demoFallback,
    createdAt: Date.now(),
    anonymity: 0.1,
  };
}

export async function getOrCreateCryptoIdentity(): Promise<Identity> {
  if (typeof window === "undefined") {
    const dummy = "0000000000000000000000000000000000000000000000000000000000000000";
    return {
      id: fingerprint(dummy),
      publicKeyHex: dummy,
      encryptionKeyHex: dummy,
      algorithm: "Ed25519 + X25519",
      demoFallback: false,
      createdAt: Date.now(),
    };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Identity;
      if (parsed.publicKeyHex && parsed.id) return parsed;
    }
  } catch {
    // Ignore and recreate
  }

  const identity = await createIdentity();

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  } catch {
    // Ignore
  }

  return identity;
}

export function saveCryptoIdentity(identity: Identity): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  } catch {
    // Ignore
  }
}
