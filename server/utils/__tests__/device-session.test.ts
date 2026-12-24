import { afterEach, describe, expect, it } from "vitest";
import {
  _resetDeviceSessionKeyCacheForTests,
  mintDeviceSession,
  verifyDeviceSession,
} from "../device-session";

const ENV_KEYS = [
  "DEVICE_SESSION_SECRET",
  "BETTER_AUTH_SECRET",
  "AUTH_SECRET",
  "NODE_ENV",
  "DROPNOTE_ENV",
] as const;

const savedEnv: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) {
  savedEnv[key] = process.env[key];
}

function restoreEnv() {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
  _resetDeviceSessionKeyCacheForTests();
}

describe("device-session signing key resolution", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("mints and verifies device sessions with DEVICE_SESSION_SECRET", async () => {
    delete process.env.BETTER_AUTH_SECRET;
    delete process.env.AUTH_SECRET;
    process.env.DEVICE_SESSION_SECRET = "test-device-secret-32chars-value!!";
    _resetDeviceSessionKeyCacheForTests();

    const token = await mintDeviceSession("device-uuid-123");
    expect(await verifyDeviceSession(token)).toBe("device-uuid-123");
    expect(await verifyDeviceSession(`${token}x`)).toBeNull();
  });

  it("falls back to AUTH_SECRET matching better-auth.ts", async () => {
    delete process.env.DEVICE_SESSION_SECRET;
    delete process.env.BETTER_AUTH_SECRET;
    process.env.AUTH_SECRET = "shared-auth-secret-32chars-value!";
    _resetDeviceSessionKeyCacheForTests();

    const token = await mintDeviceSession("device-auth-fallback");
    expect(await verifyDeviceSession(token)).toBe("device-auth-fallback");
  });

  it("uses a deterministic dev fallback when secrets are unset outside production", async () => {
    delete process.env.DEVICE_SESSION_SECRET;
    delete process.env.BETTER_AUTH_SECRET;
    delete process.env.AUTH_SECRET;
    process.env.NODE_ENV = "test";
    process.env.DROPNOTE_ENV = "local";
    _resetDeviceSessionKeyCacheForTests();

    const token = await mintDeviceSession("device-dev-reload");
    // Simulate process restart clearing the in-memory CryptoKey cache
    _resetDeviceSessionKeyCacheForTests();
    expect(await verifyDeviceSession(token)).toBe("device-dev-reload");
  });

  it("fails fast in production when no signing secret is configured", async () => {
    delete process.env.DEVICE_SESSION_SECRET;
    delete process.env.BETTER_AUTH_SECRET;
    delete process.env.AUTH_SECRET;
    process.env.NODE_ENV = "production";
    process.env.DROPNOTE_ENV = "production";
    _resetDeviceSessionKeyCacheForTests();

    await expect(mintDeviceSession("device-prod")).rejects.toThrow(
      /DEVICE_SESSION_SECRET or BETTER_AUTH_SECRET must be configured in production/i,
    );
  });
});
