export const TRUSTED_EMAIL_DOMAINS = [
  // Google
  "gmail.com",
  "googlemail.com",
  // DACH & Swiss
  "gmx.de",
  "gmx.net",
  "gmx.ch",
  "gmx.at",
  "web.de",
  "t-online.de",
  "posteo.de",
  "posteo.ch",
  "posteo.net",
  "mailbox.org",
  "bluewin.ch",
  "hispeed.ch",
  "sunrise.ch",
  "freenet.de",
  "telekom.de",
  // Apple
  "icloud.com",
  "me.com",
  "mac.com",
  // Microsoft
  "outlook.com",
  "outlook.de",
  "outlook.ch",
  "outlook.at",
  "hotmail.com",
  "hotmail.de",
  "hotmail.ch",
  "live.com",
  "live.de",
  // Yahoo
  "yahoo.com",
  "yahoo.de",
  "yahoo.ch",
  // Proton
  "proton.me",
  "protonmail.com",
  "protonmail.ch",
  "pm.me",
] as const;

export type TrustedEmailDomain = (typeof TRUSTED_EMAIL_DOMAINS)[number];

const TRUSTED_EMAIL_DOMAIN_SET = new Set<string>(TRUSTED_EMAIL_DOMAINS);
const ASCII_LOCAL_PART_RE = /^[a-z0-9][a-z0-9._+-]{0,62}[a-z0-9]$|^[a-z0-9]$/;
const HAS_ALNUM_RE = /[a-z0-9]/;

export type TrustedEmailValidationResult =
  | {
      ok: true;
      canonicalEmail: string;
      domain: TrustedEmailDomain;
      hadAliasStripped: boolean;
    }
  | {
      ok: false;
      code: "INVALID_EMAIL" | "UNTRUSTED_DOMAIN";
      message: string;
    };

/**
 * Validates and canonicalizes an email address against DropNote's strict
 * anti-abuse allowlist:
 * - Rejects non-ASCII / homograph local parts and malformed addresses
 * - Restricts sign-in/sign-up strictly to trusted consumer & DACH providers
 * - Maps `googlemail.com` -> `gmail.com`
 * - Strips `+tag` subaddressing on all allowlisted providers
 * - Strips `.` dots in the local part on `gmail.com`
 */
export function normalizeAndValidateTrustedEmail(
  rawEmail: string,
): TrustedEmailValidationResult {
  const trimmed = rawEmail.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254) {
    return {
      ok: false,
      code: "INVALID_EMAIL",
      message: "Please enter a valid email address.",
    };
  }

  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0 || atIndex !== trimmed.lastIndexOf("@")) {
    return {
      ok: false,
      code: "INVALID_EMAIL",
      message: "Please enter a valid email address.",
    };
  }

  const rawLocal = trimmed.slice(0, atIndex);
  const rawDomain = trimmed.slice(atIndex + 1);

  if (!rawLocal || rawLocal.length > 64 || !ASCII_LOCAL_PART_RE.test(rawLocal)) {
    return {
      ok: false,
      code: "INVALID_EMAIL",
      message: "Please enter a valid standard email address.",
    };
  }

  const domain = rawDomain === "googlemail.com" ? "gmail.com" : rawDomain;
  if (!TRUSTED_EMAIL_DOMAIN_SET.has(domain)) {
    return {
      ok: false,
      code: "UNTRUSTED_DOMAIN",
      message:
        "Please use a supported email provider (such as Gmail, iCloud, Outlook, Proton, GMX, Web.de, Bluewin, Posteo, or Mailbox.org).",
    };
  }

  let local = rawLocal;
  let hadAliasStripped = rawDomain === "googlemail.com";

  const plusIdx = local.indexOf("+");
  if (plusIdx !== -1) {
    local = local.slice(0, plusIdx);
    hadAliasStripped = true;
  }

  if (domain === "gmail.com") {
    const withoutDots = local.replace(/\./g, "");
    if (withoutDots !== local) {
      local = withoutDots;
      hadAliasStripped = true;
    }
  } else if (local.includes("..")) {
    return {
      ok: false,
      code: "INVALID_EMAIL",
      message: "Please enter a valid email address.",
    };
  }

  if (!local || local.length > 64 || !HAS_ALNUM_RE.test(local)) {
    return {
      ok: false,
      code: "INVALID_EMAIL",
      message: "Please enter a valid email address.",
    };
  }

  return {
    ok: true,
    canonicalEmail: `${local}@${domain}`,
    domain: domain as TrustedEmailDomain,
    hadAliasStripped,
  };
}
