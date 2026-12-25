import { describe, expect, it } from "vitest";
import {
  buildDefaultPasskeyNickname,
  detectClientDeviceAndBrowser,
  resolvePasskeyAuthenticatorName,
  validatePasskeyNickname,
} from "../passkeyLabel";

describe("passkeyLabel", () => {
  it("resolves known password manager and hardware key AAGUIDs", () => {
    expect(resolvePasskeyAuthenticatorName("bada5566-a7aa-401f-bd96-45619a55120d")).toBe("1Password");
    expect(resolvePasskeyAuthenticatorName("D548826E-79B4-DB40-A3D8-11116F7E8349")).toBe("Bitwarden");
    expect(resolvePasskeyAuthenticatorName("ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4")).toBe(
      "Google Password Manager",
    );
    expect(resolvePasskeyAuthenticatorName("50726f74-6f6e-5061-7373-50726f746f6e")).toBe(
      "Proton Pass",
    );
    expect(resolvePasskeyAuthenticatorName("2fc0579f-8113-47ea-b116-bb5a8db9202a")).toBe(
      "YubiKey 5 NFC",
    );
    expect(resolvePasskeyAuthenticatorName("33a906b9-4e78-4469-8e7b-399c72f61890")).toBe(
      "KeePassXC",
    );
  });

  it("returns null for empty, unknown, or all-zero privacy AAGUIDs", () => {
    expect(resolvePasskeyAuthenticatorName(null)).toBeNull();
    expect(resolvePasskeyAuthenticatorName("")).toBeNull();
    expect(resolvePasskeyAuthenticatorName("00000000-0000-0000-0000-000000000000")).toBeNull();
    expect(resolvePasskeyAuthenticatorName("ffffffff-ffff-ffff-ffff-ffffffffffff")).toBeNull();
  });

  it("detects OS and browser across User-Agent and Sec-CH-UA headers", () => {
    expect(
      detectClientDeviceAndBrowser({
        "user-agent":
          "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
      }),
    ).toEqual({ os: "iPhone", browser: "Safari" });

    expect(
      detectClientDeviceAndBrowser({
        "user-agent":
          "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 CriOS/131.0.0.0 Mobile/15E148 Safari/604.1",
      }),
    ).toEqual({ os: "iPhone", browser: "Chrome" });

    expect(
      detectClientDeviceAndBrowser({
        "sec-ch-ua-platform": '"macOS"',
        "sec-ch-ua": '"Google Chrome";v="131", "Chromium";v="131"',
      }),
    ).toEqual({ os: "macOS", browser: "Chrome" });

    expect(
      detectClientDeviceAndBrowser({
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      }),
    ).toEqual({ os: "Windows", browser: "Edge" });

    expect(
      detectClientDeviceAndBrowser({
        "user-agent": "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
      }),
    ).toEqual({ os: "Linux", browser: "Firefox" });

    expect(detectClientDeviceAndBrowser(undefined)).toEqual({ os: null, browser: null });
  });

  it("formats default passkey nicknames with deterministic fallbacks", () => {
    expect(
      buildDefaultPasskeyNickname({
        aaguid: "bada5566-a7aa-401f-bd96-45619a55120d",
        backedUp: true,
        deviceType: "multiDevice",
        headers: {
          "sec-ch-ua-platform": '"macOS"',
          "sec-ch-ua": '"Google Chrome";v="131"',
        },
        email: "alex@example.com",
      }),
    ).toBe("1Password · macOS (Chrome) · alex@example.com");

    // Apple privacy all-zero AAGUID with backup sync
    expect(
      buildDefaultPasskeyNickname({
        aaguid: "00000000-0000-0000-0000-000000000000",
        backedUp: true,
        deviceType: "multiDevice",
        headers: {
          "user-agent":
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile Safari/604.1",
        },
        email: "alex@icloud.com",
      }),
    ).toBe("Synced Passkey · iPhone (Safari) · alex@icloud.com");

    // Unknown roaming security key
    expect(
      buildDefaultPasskeyNickname({
        aaguid: null,
        backedUp: false,
        deviceType: "singleDevice",
        transports: ["usb", "nfc"],
        headers: {
          "user-agent": "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
        },
        email: "admin@dropnote.ch",
      }),
    ).toBe("Security Key · Linux (Firefox) · admin@dropnote.ch");

    // Stripped headers fallback
    expect(
      buildDefaultPasskeyNickname({
        aaguid: null,
        backedUp: false,
        deviceType: "singleDevice",
        headers: {},
        email: "alex@gmail.com",
      }),
    ).toBe("Device Passkey · alex@gmail.com");
  });

  it("validates renamed passkey nicknames cleanly and rejects links or oversized text", () => {
    expect(validatePasskeyNickname("  Work   YubiKey  ")).toEqual({
      ok: true,
      name: "Work YubiKey",
    });
    expect(validatePasskeyNickname("").ok).toBe(false);
    expect(validatePasskeyNickname("   ").ok).toBe(false);
    expect(validatePasskeyNickname("a".repeat(81)).ok).toBe(false);
    expect(validatePasskeyNickname("Visit https://evil.example").ok).toBe(false);
  });
});
