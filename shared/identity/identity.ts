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
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

async function tryGenerate(algorithm: string): Promise<string | null> {
  try {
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
    registered: false,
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
      registered: false,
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

const TRUSTED_EMAIL_DOMAINS = [
  "gmail.com",
  "icloud.com",
  "me.com",
  "outlook.com",
  "hotmail.com",
  "proton.me",
  "protonmail.com",
  "fastmail.com",
  "yahoo.com",
];

export function checkRecoveryEmail(email: string): { ok: boolean; reason?: string } {
  const value = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
    return { ok: false, reason: "That doesn't look like an email address." };
  }
  const domain = value.split("@")[1]!;
  if (!TRUSTED_EMAIL_DOMAINS.includes(domain)) {
    return {
      ok: false,
      reason: "Recovery is limited to standard email providers to prevent throwaway accounts.",
    };
  }
  return { ok: true };
}
