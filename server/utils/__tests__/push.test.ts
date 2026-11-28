import * as webpush from "web-push";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  VapidConfigError,
  deriveVapidPublicKey,
  getVapidConfig,
  isRetryablePushNetworkError,
  isStalePushSubscriptionError,
  resetVapidConfigCache,
} from "../push";

const ENV_KEYS = [
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
  "NODE_ENV",
] as const;

const originalEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

afterEach(() => {
  resetVapidConfigCache();
  vi.restoreAllMocks();
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = originalEnv[key];
    }
  }
});

describe("VAPID push configuration", () => {
  it("derives the exact uncompressed P-256 public key matching web-push", () => {
    const generated = webpush.generateVAPIDKeys();
    expect(deriveVapidPublicKey(generated.privateKey)).toBe(generated.publicKey);
  });

  it("auto-derives VAPID_PUBLIC_KEY when only VAPID_PRIVATE_KEY is configured", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const generated = webpush.generateVAPIDKeys();
    delete process.env.VAPID_PUBLIC_KEY;
    process.env.VAPID_PRIVATE_KEY = generated.privateKey;
    process.env.VAPID_SUBJECT = "mailto:push@dropnote.ch";
    process.env.NODE_ENV = "production";

    const config = await getVapidConfig();
    expect(config).toEqual({
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject: "mailto:push@dropnote.ch",
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it("throws VapidConfigError when VAPID_PUBLIC_KEY does not match VAPID_PRIVATE_KEY", async () => {
    const pairA = webpush.generateVAPIDKeys();
    const pairB = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = pairA.publicKey;
    process.env.VAPID_PRIVATE_KEY = pairB.privateKey;

    await expect(getVapidConfig()).rejects.toThrow(VapidConfigError);
  });

  it("throws VapidConfigError when only VAPID_PUBLIC_KEY is set or production keys are absent", async () => {
    const pair = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = pair.publicKey;
    delete process.env.VAPID_PRIVATE_KEY;

    await expect(getVapidConfig()).rejects.toThrow(VapidConfigError);

    resetVapidConfigCache();
    delete process.env.VAPID_PUBLIC_KEY;
    process.env.NODE_ENV = "production";

    await expect(getVapidConfig()).rejects.toThrow(VapidConfigError);
  });

  it("rejects localhost https VAPID_SUBJECT in production for APNs compatibility", async () => {
    const pair = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = pair.publicKey;
    process.env.VAPID_PRIVATE_KEY = pair.privateKey;
    process.env.VAPID_SUBJECT = "https://localhost:3000";
    process.env.NODE_ENV = "production";

    await expect(getVapidConfig()).rejects.toThrow(VapidConfigError);

    resetVapidConfigCache();
    process.env.VAPID_SUBJECT = "https://dropnote.ch";
    await expect(getVapidConfig()).resolves.toMatchObject({ subject: "https://dropnote.ch" });
  });
});

describe("isStalePushSubscriptionError", () => {
  it("detects APNs and FCM expired/invalid endpoint errors", () => {
    expect(isStalePushSubscriptionError(410, "", "")).toBe(true);
    expect(isStalePushSubscriptionError(404, "", "")).toBe(true);
    expect(isStalePushSubscriptionError(400, '{"reason":"BadDeviceToken"}', "")).toBe(true);
    expect(isStalePushSubscriptionError(400, '{"reason":"DeviceTokenNotForTopic"}', "")).toBe(true);
    expect(isStalePushSubscriptionError(403, "VapidPkHashMismatch", "")).toBe(true);

    expect(isStalePushSubscriptionError(429, "TooManyRequests", "")).toBe(false);
    expect(isStalePushSubscriptionError(500, "InternalServerError", "")).toBe(false);
    expect(isStalePushSubscriptionError(400, '{"reason":"MissingTopic"}', "")).toBe(false);
  });
});

describe("isRetryablePushNetworkError", () => {
  it("identifies transient Node/serverless network failures as retryable", () => {
    const econnreset = Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
    const nested = new Error("fetch failed", { cause: { code: "ETIMEDOUT" } });
    const socketTimeout = new Error("Socket timeout");

    expect(isRetryablePushNetworkError(econnreset)).toBe(true);
    expect(isRetryablePushNetworkError(nested)).toBe(true);
    expect(isRetryablePushNetworkError(socketTimeout)).toBe(true);
  });

  it("does not retry HTTP status errors or local validation errors", () => {
    const gone = Object.assign(new Error("Received unexpected response code"), {
      statusCode: 410,
    });
    const invalidEndpoint = new Error("Invalid endpoint URL");

    expect(isRetryablePushNetworkError(gone)).toBe(false);
    expect(isRetryablePushNetworkError(invalidEndpoint)).toBe(false);
  });
});
