import { createHmac, timingSafeEqual } from "node:crypto";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function computeSignature(payloadB64: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(payloadB64, "utf8").digest();
}

export function signUnsubscribeToken(userId: string, secret: string): string {
  const cleanUserId = userId.trim().toLowerCase();
  if (!UUID_RE.test(cleanUserId)) {
    throw new Error("Invalid userId for unsubscribe token.");
  }
  if (!secret || secret.trim().length < 8) {
    throw new Error("Unsubscribe signing secret must be at least 8 characters.");
  }
  const payloadB64 = Buffer.from(`u:${cleanUserId}`, "utf8").toString("base64url");
  const sigB64 = computeSignature(payloadB64, secret).toString("base64url");
  return `${payloadB64}.${sigB64}`;
}

export function verifyUnsubscribeToken(token: string, secret: string): string | null {
  if (!token || !secret || secret.trim().length < 8) return null;
  const parts = token.trim().split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const expected = computeSignature(payloadB64, secret);
    const provided = Buffer.from(sigB64, "base64url");
    if (provided.length !== expected.length) return null;
    if (!timingSafeEqual(provided, expected)) return null;

    const decoded = Buffer.from(payloadB64, "base64url").toString("utf8");
    if (!decoded.startsWith("u:")) return null;
    const userId = decoded.slice(2).trim().toLowerCase();
    return UUID_RE.test(userId) ? userId : null;
  } catch {
    return null;
  }
}
