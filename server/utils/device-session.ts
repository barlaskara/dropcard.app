import process from "node:process";
import type { H3Event } from "h3";
import { deleteCookie, getRequestProtocol, setCookie } from "h3";
import { resolveDropNoteRuntimeEnv } from "./runtime-env";

export const DEVICE_COOKIE = "mb_device";
export const DEVICE_SESSION_MAX_AGE = 60 * 60 * 24 * 180; // 180 days

export function isHttpsRequest(event: H3Event): boolean {
  return (
    getRequestProtocol(event, { xForwardedProto: true }) === "https" ||
    process.env.NODE_ENV === "production"
  );
}

export function setDeviceCookie(event: H3Event, sessionToken: string): void {
  setCookie(event, DEVICE_COOKIE, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(event),
    path: "/",
    maxAge: DEVICE_SESSION_MAX_AGE,
  });
}

export function clearDeviceCookie(event: H3Event): void {
  deleteCookie(event, DEVICE_COOKIE, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(event),
    path: "/",
  });
}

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

let cachedHmacKey: CryptoKey | null = null;
let cachedHmacKeyFingerprint: string | null = null;

export function _resetDeviceSessionKeyCacheForTests(): void {
  cachedHmacKey = null;
  cachedHmacKeyFingerprint = null;
}

async function hmacKey(): Promise<CryptoKey> {
  const configuredSecret = process.env.DEVICE_SESSION_SECRET?.trim() || "";
  const authSecret =
    process.env.BETTER_AUTH_SECRET?.trim() || process.env.AUTH_SECRET?.trim() || "";
  const isProd =
    process.env.NODE_ENV === "production" || resolveDropNoteRuntimeEnv(process.env).isProduction;

  const usableConfigured =
    configuredSecret && !configuredSecret.includes("placeholder") ? configuredSecret : "";
  const usableAuth = authSecret && !authSecret.includes("placeholder") ? authSecret : "";
  const fingerprint = usableConfigured
    ? `dev:${usableConfigured}`
    : usableAuth
      ? `auth:${usableAuth}`
      : isProd
        ? "prod-missing"
        : "dev-fallback";

  if (cachedHmacKey && cachedHmacKeyFingerprint === fingerprint) {
    return cachedHmacKey;
  }

  let rawBytes: Uint8Array;

  if (usableConfigured) {
    rawBytes = new TextEncoder().encode(usableConfigured);
  } else if (usableAuth) {
    // Derive a dedicated subkey from the server-only auth secret
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`matchbox:device-session:v1:${usableAuth}`),
    );
    rawBytes = new Uint8Array(digest);
  } else if (isProd) {
    throw new Error("DEVICE_SESSION_SECRET or BETTER_AUTH_SECRET must be configured in production.");
  } else {
    // Deterministic dev-only fallback so local restarts keep device cookies valid across reloads
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode("dropnote-dev-only-device-session-secret-32chars"),
    );
    rawBytes = new Uint8Array(digest);
  }

  cachedHmacKey = await crypto.subtle.importKey(
    "raw",
    rawBytes as unknown as BufferSource,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  cachedHmacKeyFingerprint = fingerprint;
  return cachedHmacKey;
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
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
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
    if (!payload.did || typeof payload.did !== "string" || payload.exp * 1000 < Date.now()) {
      return null;
    }
    return payload.did;
  } catch {
    return null;
  }
}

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
