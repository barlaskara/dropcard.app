import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const AES_ALGO = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION_PREFIX = "v1";

/**
 * Parses a master key for encrypting sensitive DB-backed settings:
 * - 64 hex chars -> raw 32-byte key
 * - base64 encoding 32 bytes -> raw 32-byte key
 * - arbitrary passphrase >= 32 chars -> domain-separated SHA-256 digest
 */
export function parseSettingsEncryptionKey(raw: string | null | undefined): Buffer | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || trimmed.toLowerCase().includes("placeholder")) {
    return null;
  }

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }

  if (/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) {
    const decoded = Buffer.from(trimmed, "base64");
    if (decoded.length === 32) {
      return decoded;
    }
  }

  if (trimmed.length >= 32) {
    return createHash("sha256").update(`dropnote:settings-key:v1:${trimmed}`).digest();
  }

  return null;
}

function buildAad(settingKey: string): Buffer {
  return Buffer.from(`email_settings:${settingKey}`, "utf8");
}

/**
 * Encrypts a secret setting value with AES-256-GCM, a fresh 12-byte IV,
 * and AAD bound to the row's `setting_key` to prevent cross-row ciphertext swapping.
 */
export function encryptSettingSecret(
  plaintext: string,
  settingKey: string,
  key: Buffer,
): string {
  if (key.length !== 32) {
    throw new Error("Settings encryption key must be exactly 32 bytes.");
  }
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(AES_ALGO, key, iv);
  cipher.setAAD(buildAad(settingKey));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${VERSION_PREFIX}:${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`;
}

/**
 * Decrypts a secret setting encrypted by `encryptSettingSecret`.
 * Accepts multiple candidate keys in priority order to support zero-downtime key rotation.
 */
export function decryptSettingSecret(
  encoded: string,
  settingKey: string,
  keys: readonly Buffer[],
): string {
  if (keys.length === 0) {
    throw new Error("No settings encryption key available for decryption.");
  }
  const parts = encoded.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION_PREFIX) {
    throw new Error("Invalid encrypted setting envelope.");
  }
  const iv = Buffer.from(parts[1]!, "base64");
  const tag = Buffer.from(parts[2]!, "base64");
  const ciphertext = Buffer.from(parts[3]!, "base64");
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new Error("Invalid encrypted setting parameters.");
  }

  const aad = buildAad(settingKey);
  let lastError: unknown;
  for (const key of keys) {
    if (key.length !== 32) continue;
    try {
      const decipher = createDecipheriv(AES_ALGO, key, iv);
      decipher.setAAD(aad);
      decipher.setAuthTag(tag);
      const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return plain.toString("utf8");
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Failed to decrypt setting secret.");
}
