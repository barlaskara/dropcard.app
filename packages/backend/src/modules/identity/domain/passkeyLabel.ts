import { getAuthenticatorName } from "@better-auth/passkey";
import { PASSKEY_NAME_MAX_LENGTH, validateTextNoLinks } from "@dropnote/contracts";

const ANONYMOUS_AAGUID = "00000000-0000-0000-0000-000000000000";

/**
 * Curated supplemental AAGUID map for common hardware security keys and
 * password managers not included in `@better-auth/passkey`'s starter map.
 * Source: community-maintained passkey-authenticator-aaguids list.
 */
const EXTRA_AUTHENTICATOR_AAGUIDS: Record<string, string> = {
  // YubiKey 5 Series & Security Keys
  "cb69481e-8ff7-4039-93ec-0a2729a154a8": "YubiKey 5 Series",
  "ee882879-721c-4913-9775-3dfcce97072a": "YubiKey 5 NFC",
  "2fc0579f-8113-47ea-b116-bb5a8db9202a": "YubiKey 5 NFC",
  "c5ef55ff-ad9a-4b9f-b580-adebafe026d0": "YubiKey 5Ci",
  "85203421-48f9-4355-9bc8-8a53846e5083": "YubiKey 5 FIPS",
  "73bb0cd4-e502-49b8-9c6f-b59445bf720b": "YubiKey 5 FIPS",
  "f8a011f3-8c0a-4d15-8006-17111f9edc7d": "Security Key by Yubico",
  "b92fd961-f770-4625-a791-403f0e93d293": "Security Key NFC",
  "d8522d9f-575b-4866-88a9-ba99fa02f35b": "YubiKey Bio",
  "6d44ba9b-f6ec-2e49-b930-0c8fe920cb73": "Security Key NFC",
  "a4e9fc6d-4cbe-4758-b8ba-37598bb5bbaa": "YubiKey 5",
  // Google Titan Security Key
  "42b4fb4a-2866-43b2-9bf7-6c6669c2e5d3": "Google Titan Security Key",
  "b781d08e-2a7a-4b28-a11d-a49e17b0d601": "Google Titan Security Key",
  // SoloKeys
  "8876631b-d4a0-427f-5773-0ec71c9e0279": "SoloKey",
  "1d034b65-c6b7-4a76-b2c8-2f0893d7f63a": "SoloKey",
  // Desktop browsers & additional managers
  "adce0002-35bc-c60a-648b-0b25f1f05503": "Chrome on macOS",
  "f4a53d10-2e2f-4e6a-8c34-9a4e73c64c7d": "Edge on macOS",
  "3b1adb99-0a2e-4f08-9e1d-8d5e5f6a7b8c": "Enpass",
  "33a906b9-4e78-4469-8e7b-399c72f61890": "KeePassXC",
  "ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4": "Google Password Manager",
  "dd4ec289-e01d-41c9-bb89-70fa845d4bf2": "iCloud Keychain",
  "fbfc3007-154e-4ecc-8c0b-6e020557d7bd": "iCloud Keychain",
  "50726f74-6f6e-5061-7373-50726f746f6e": "Proton Pass",
  "9ddd1817-af5a-4672-a2b9-3e3dd95000a9": "Windows Hello",
  "08987058-cadc-4b81-b6e1-30de50dcbe96": "Windows Hello",
  "6028b017-b1d4-4c02-b4b3-afcdafc96bb2": "Windows Hello",
  "17290f1e-c212-34d0-1423-365d729f09d9": "Bitwarden",
  "d548826e-79b4-db40-a3d8-11116f7e8349": "Bitwarden",
  "bada5566-a7aa-401f-bd96-45619a55120d": "1Password",
  "f3809540-7f14-49d7-a8b5-127b114d6321": "NordPass",
  "b84e4048-15dc-4dd0-8640-f4f60813c8af": "NordPass",
};

type HeaderSource = Headers | Record<string, string | string[] | undefined> | undefined;

function readHeader(headers: HeaderSource, name: string): string {
  if (!headers) return "";
  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    return (headers.get(name) ?? "").trim();
  }
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() !== target) continue;
    if (typeof v === "string") return v.trim();
    if (Array.isArray(v) && typeof v[0] === "string") return v[0].trim();
  }
  return "";
}

function unquoteHint(raw: string): string {
  return raw.replace(/^"+|"+$/g, "").trim();
}

export function resolvePasskeyAuthenticatorName(
  aaguid: string | null | undefined,
): string | null {
  const normalized = aaguid?.trim().toLowerCase();
  if (!normalized || normalized === ANONYMOUS_AAGUID) return null;

  const builtIn = getAuthenticatorName(normalized);
  if (builtIn) return builtIn;

  return EXTRA_AUTHENTICATOR_AAGUIDS[normalized] ?? null;
}

export function detectClientDeviceAndBrowser(headers: HeaderSource): {
  os: string | null;
  browser: string | null;
} {
  const ua = readHeader(headers, "user-agent");
  const chPlatform = unquoteHint(readHeader(headers, "sec-ch-ua-platform")).toLowerCase();
  const chBrands = readHeader(headers, "sec-ch-ua").toLowerCase();

  let os: string | null = null;
  if (/iPhone/i.test(ua)) {
    os = "iPhone";
  } else if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && /\bMobile\b/i.test(ua))) {
    os = "iPad";
  } else if (/Android/i.test(ua) || chPlatform === "android") {
    os = "Android";
  } else if (/CrOS/i.test(ua) || chPlatform === "chrome os" || chPlatform === "chromeos") {
    os = "ChromeOS";
  } else if (/Windows/i.test(ua) || chPlatform === "windows") {
    os = "Windows";
  } else if (/Macintosh|Mac OS X/i.test(ua) || chPlatform === "macos") {
    os = "macOS";
  } else if (/Linux/i.test(ua) || chPlatform === "linux") {
    os = "Linux";
  }

  let browser: string | null = null;
  if (/\bEdg(?:e|iOS|A)?\//i.test(ua) || chBrands.includes("microsoft edge")) {
    browser = "Edge";
  } else if (/\b(?:OPR|OPiOS|Opera)\//i.test(ua) || chBrands.includes("opera")) {
    browser = "Opera";
  } else if (/\b(?:Firefox|FxiOS)\//i.test(ua)) {
    browser = "Firefox";
  } else if (
    /\b(?:CriOS|Chrome)\//i.test(ua) ||
    chBrands.includes("google chrome") ||
    chBrands.includes("chromium")
  ) {
    browser = "Chrome";
  } else if (/\bSafari\//i.test(ua) && !/\b(?:Chrome|Chromium|Android)\b/i.test(ua)) {
    browser = "Safari";
  } else if (/\bSafari\//i.test(ua) && (os === "iPhone" || os === "iPad")) {
    browser = "Safari";
  }

  return { os, browser };
}

export interface BuildPasskeyNicknameInput {
  aaguid?: string | null;
  backedUp?: boolean;
  deviceType?: string | null;
  transports?: readonly string[] | null;
  headers?: HeaderSource;
  email?: string | null;
}

const MAX_AUTO_NICKNAME_LENGTH = 120;

export function buildDefaultPasskeyNickname(input: BuildPasskeyNicknameInput): string {
  const knownAuth = resolvePasskeyAuthenticatorName(input.aaguid);
  const isRoaming =
    input.deviceType === "singleDevice" &&
    Boolean(
      input.transports?.some((t) => {
        const lower = t.toLowerCase();
        return lower === "usb" || lower === "nfc" || lower === "ble";
      }),
    );

  const authenticator =
    knownAuth ??
    (input.backedUp === true
      ? "Synced Passkey"
      : isRoaming
        ? "Security Key"
        : input.deviceType === "singleDevice"
          ? "Device Passkey"
          : "Passkey");

  const { os, browser } = detectClientDeviceAndBrowser(input.headers);
  const devicePart =
    os && browser ? `${os} (${browser})` : os ? os : browser ? browser : null;

  const emailPart = input.email?.trim() || null;

  const joined = [authenticator, devicePart, emailPart].filter(Boolean).join(" · ");
  if (joined.length <= MAX_AUTO_NICKNAME_LENGTH) {
    return joined;
  }
  return joined.slice(0, MAX_AUTO_NICKNAME_LENGTH - 1).trimEnd() + "…";
}

export function validatePasskeyNickname(
  raw: unknown,
): { ok: true; name: string } | { ok: false; message: string } {
  if (typeof raw !== "string") {
    return { ok: false, message: "Passkey name must be text." };
  }
  const normalized = raw.trim().replace(/\s+/g, " ");
  if (normalized.length < 1) {
    return { ok: false, message: "Passkey name cannot be empty." };
  }
  if (normalized.length > PASSKEY_NAME_MAX_LENGTH) {
    return {
      ok: false,
      message: `Passkey name must be ${PASSKEY_NAME_MAX_LENGTH} characters or fewer.`,
    };
  }
  const linkCheck = validateTextNoLinks(normalized);
  if (!linkCheck.ok) {
    return { ok: false, message: linkCheck.message };
  }
  return { ok: true, name: normalized };
}
