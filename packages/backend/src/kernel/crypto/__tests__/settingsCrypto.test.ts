import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decryptSettingSecret,
  encryptSettingSecret,
  parseSettingsEncryptionKey,
} from "../settingsCrypto";

describe("settingsCrypto (AES-256-GCM)", () => {
  it("parses hex, base64, and long passphrases while rejecting weak/placeholder keys", () => {
    const hexKey = randomBytes(32).toString("hex");
    expect(parseSettingsEncryptionKey(hexKey)?.length).toBe(32);

    const b64Key = randomBytes(32).toString("base64");
    expect(parseSettingsEncryptionKey(b64Key)?.length).toBe(32);

    const passKey = "a-very-long-production-passphrase-for-settings-encryption";
    expect(parseSettingsEncryptionKey(passKey)?.length).toBe(32);

    expect(parseSettingsEncryptionKey("")).toBeNull();
    expect(parseSettingsEncryptionKey("too-short")).toBeNull();
    expect(parseSettingsEncryptionKey("placeholder-secret-value-over-32-characters")).toBeNull();
  });

  it("encrypts and decrypts secrets with AAD bound to setting_key", () => {
    const key = randomBytes(32);
    const enc = encryptSettingSecret("smtp-super-secret", "smtp_pass", key);
    expect(enc.startsWith("v1:")).toBe(true);
    expect(enc).not.toContain("smtp-super-secret");

    expect(decryptSettingSecret(enc, "smtp_pass", [key])).toBe("smtp-super-secret");
    expect(() => decryptSettingSecret(enc, "other_key", [key])).toThrow();
  });

  it("supports zero-downtime key rotation via fallback keys", () => {
    const oldKey = randomBytes(32);
    const newKey = randomBytes(32);
    const enc = encryptSettingSecret("rotated-secret", "smtp_pass", oldKey);

    expect(() => decryptSettingSecret(enc, "smtp_pass", [newKey])).toThrow();
    expect(decryptSettingSecret(enc, "smtp_pass", [newKey, oldKey])).toBe("rotated-secret");
  });

  it("rejects tampered ciphertext envelopes", () => {
    const key = randomBytes(32);
    const enc = encryptSettingSecret("secret-value", "smtp_pass", key);
    const parts = enc.split(":");
    parts[3] = Buffer.from("tampered-bytes").toString("base64");
    expect(() => decryptSettingSecret(parts.join(":"), "smtp_pass", [key])).toThrow();
  });
});
