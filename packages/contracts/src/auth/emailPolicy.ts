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
const ASCII_DOMAIN_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const HAS_ALNUM_RE = /[a-z0-9]/;

const DISPOSABLE_DOMAIN_HINTS = [
  "mailinator",
  "guerrillamail",
  "tempmail",
  "temp-mail",
  "10minutemail",
  "yopmail",
  "sharklasers",
  "trashmail",
  "dispostable",
  "maildrop.cc",
  "getnada",
  "throwawaymail",
  "minutemail",
  "fakemail",
  "burnermail",
  "mohmal",
  "mailnesia",
  "grr.la",
  "spam4.me",
  "dropmail",
  "dropmailx",
  "emailondeck",
  "tempinbox",
  "fakeinbox",
  "mytemp.email",
  "mailcatch",
  "tempr.email",
  "discard.email",
] as const;

function isLikelyDisposableDomain(domain: string): boolean {
  return DISPOSABLE_DOMAIN_HINTS.some(
    (hint) => domain === hint || domain.endsWith(`.${hint}`) || domain.includes(hint),
  );
}

export type TrustedEmailValidationResult =
  | {
      ok: true;
      canonicalEmail: string;
      domain: TrustedEmailDomain;
      hadAliasStripped: boolean;
    }
  | {
      ok: false;
      code: "INVALID_EMAIL" | "UNTRUSTED_DOMAIN" | "DISPOSABLE_DOMAIN";
      message: string;
    };

/**
 * Validates and canonicalizes an email address against DropNote's strict
 * anti-abuse allowlist:
 * - Rejects non-ASCII / homograph local parts and malformed addresses
 * - Restricts sign-in/sign-up strictly to trusted personal consumer & DACH providers
 * - Explains clearly to university/Google Workspace/organization domain users why a personal email is required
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

  if (
    !rawLocal ||
    rawLocal.length > 64 ||
    !ASCII_LOCAL_PART_RE.test(rawLocal) ||
    !ASCII_DOMAIN_RE.test(rawDomain)
  ) {
    return {
      ok: false,
      code: "INVALID_EMAIL",
      message: "Please enter a valid standard email address.",
    };
  }

  const domain = rawDomain === "googlemail.com" ? "gmail.com" : rawDomain;
  if (!TRUSTED_EMAIL_DOMAIN_SET.has(domain)) {
    if (isLikelyDisposableDomain(domain)) {
      return {
        ok: false,
        code: "DISPOSABLE_DOMAIN",
        message: "Access blocked: disposable or temporary email addresses are not permitted.",
      };
    }
    return {
      ok: false,
      code: "UNTRUSTED_DOMAIN",
      message:
        "Please use a private personal email for your privacy — not an email bound to your university, school, or organization (e.g. Gmail, iCloud, Outlook, Proton, GMX, Web.de, or Bluewin).",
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
