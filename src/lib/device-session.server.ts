/**
 * Device session cookie: an HMAC-signed, httpOnly token that proves which
 * device is making the request. Server-only — never reaches the browser
 * bundle (the .server.ts suffix is enforced by the bundler).
 */
import process from "node:process";

export const DEVICE_COOKIE = "mb_device";
export const DEVICE_SESSION_MAX_AGE = 60 * 60 * 24 * 180; // 180 days

function b64url(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(input: string) {
  const s = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
  const bin = atob(s + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacKey() {
  const secret = process.env.DEVICE_SESSION_SECRET || "matchbox-dev-device-secret-key-salt-seed";
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export type DeviceSessionPayload = { did: string; exp: number };

export async function mintDeviceSession(deviceId: string): Promise<string> {
  const payload: DeviceSessionPayload = {
    did: deviceId,
    exp: Math.floor(Date.now() / 1000) + DEVICE_SESSION_MAX_AGE,
  };
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(), new TextEncoder().encode(body));
  return `${body}.${b64url(new Uint8Array(sig))}`;
}

export async function verifyDeviceSession(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(),
      fromB64url(sig),
      new TextEncoder().encode(body),
    );
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(body))) as DeviceSessionPayload;
    if (!payload.did || payload.exp * 1000 < Date.now()) return null;
    return payload.did;
  } catch {
    return null;
  }
}

/**
 * Verify an ECDSA P-256 signature made by a device's private key over
 * `${deviceId}.${nonce}`.
 */
export async function verifyDeviceSignature(
  publicKeyJwk: JsonWebKey,
  message: string,
  signatureB64Url: string,
): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      publicKeyJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    return await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      fromB64url(signatureB64Url),
      new TextEncoder().encode(message),
    );
  } catch {
    return false;
  }
}
