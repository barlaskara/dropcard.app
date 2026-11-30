import { createHmac } from "node:crypto";

/**
 * Computes a deterministic, non-reversible HMAC-SHA256 digest of a canonical
 * email address using a server-only pepper. Used for anti-Sybil uniqueness and
 * persistent ban enforcement without exposing raw email addresses.
 */
export function computeEmailHmac(canonicalEmail: string, pepper: string): string {
  return createHmac("sha256", pepper)
    .update(canonicalEmail.trim().toLowerCase())
    .digest("hex");
}
