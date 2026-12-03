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

export const DISPOSABLE_EMAIL_DOMAINS = [
  "mailinator.com",
  "mailinator.net",
  "mailinator.org",
  "guerrillamail.com",
  "guerrillamail.org",
  "guerrillamail.net",
  "guerrillamail.biz",
  "guerrillamail.de",
  "guerrillamail.info",
  "guerrillamailblock.com",
  "sharklasers.com",
  "grr.la",
  "tempmail.org",
  "tempmail.com",
  "tempmail.net",
  "temp-mail.org",
  "temp-mail.io",
  "10minutemail.com",
  "10minutemail.net",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
  "trashmail.com",
  "trashmail.de",
  "trashmail.net",
  "trashmail.me",
  "dispostable.com",
  "maildrop.cc",
  "getnada.com",
  "nada.email",
  "throwawaymail.com",
  "minutemail.com",
  "fakemail.net",
  "fakemailgenerator.com",
  "burnermail.io",
  "mohmal.com",
  "mailnesia.com",
  "spam4.me",
  "dropmail.me",
  "dropmailx.com",
  "emailondeck.com",
  "tempinbox.com",
  "fakeinbox.com",
  "mytemp.email",
  "mailcatch.com",
  "tempr.email",
  "discard.email",
  "tempail.com",
  "tmpmail.org",
  "tmpmail.net",
  "moakt.com",
  "spamgourmet.com",
  "mintemail.com",
  "mailnull.com",
  "jetable.org",
  "inboxbear.com",
] as const;

const DISPOSABLE_EMAIL_DOMAIN_SET = new Set<string>(DISPOSABLE_EMAIL_DOMAINS);

const DISPOSABLE_REGISTRABLE_LABEL_SET = new Set<string>([
  "mailinator",
  "guerrillamail",
  "tempmail",
  "temp-mail",
  "10minutemail",
  "yopmail",
  "sharklasers",
  "trashmail",
  "dispostable",
  "throwawaymail",
  "fakemail",
  "burnermail",
  "mohmal",
  "mailnesia",
  "emailondeck",
  "tempinbox",
  "fakeinbox",
  "mailcatch",
  "getnada",
  "dropmail",
  "dropmailx",
]);

/**
 * Checks whether a normalized domain belongs to a known disposable or burner email provider.
 * Uses exact/subdomain matching and exact second-level registrable label matching (never broad
 * substring matching, so legitimate business domains like `templebar.ch` or `dropcoffee.ch` pass).
 */
export function isDisposableEmailDomain(domain: string): boolean {
  const normalized = domain.trim().toLowerCase();
  if (!normalized) return false;

  if (DISPOSABLE_EMAIL_DOMAIN_SET.has(normalized)) {
    return true;
  }

  for (const entry of DISPOSABLE_EMAIL_DOMAINS) {
    if (normalized.endsWith(`.${entry}`)) {
      return true;
    }
  }

  const labels = normalized.split(".").filter(Boolean);
  if (labels.length >= 2) {
    const registrableLabel = labels[labels.length - 2]!;
    if (DISPOSABLE_REGISTRABLE_LABEL_SET.has(registrableLabel)) {
      return true;
    }
  }

  return false;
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

export type BusinessEmailValidationResult =
  | {
      ok: true;
      canonicalEmail: string;
      domain: string;
      hadAliasStripped: boolean;
    }
  | {
      ok: false;
      code: "INVALID_EMAIL" | "DISPOSABLE_DOMAIN";
      message: string;
    };

type ParsedEmailParts =
  | { ok: true; rawLocal: string; domain: string; googlemailMapped: boolean }
  | { ok: false; code: "INVALID_EMAIL"; message: string };

function parseBasicEmailParts(rawEmail: string): ParsedEmailParts {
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

  const googlemailMapped = rawDomain === "googlemail.com";
  const domain = googlemailMapped ? "gmail.com" : rawDomain;
  return { ok: true, rawLocal, domain, googlemailMapped };
}

/**
 * Strips `+tag` subaddressing (and Gmail dots) and re-validates dot placement afterwards so
 * addresses like `user.+tag@outlook.com` cannot become malformed `user.@outlook.com`.
 *
 * Multi-domain provider aliases (e.g. `me.com` vs `icloud.com`, `pm.me` vs `proton.me`) are
 * intentionally NOT rewritten in `canonicalEmail`, because OTP delivery would fail if the user
 * has not enabled the target alias on their mailbox.
 */
function normalizeLocalPart(
  rawLocal: string,
  domain: string,
  googlemailMapped: boolean,
):
  | { ok: true; local: string; hadAliasStripped: boolean }
  | { ok: false; code: "INVALID_EMAIL"; message: string } {
  let local = rawLocal;
  let hadAliasStripped = googlemailMapped;

  const plusIdx = local.indexOf("+");
  if (plusIdx !== -1) {
    local = local.slice(0, plusIdx);
    hadAliasStripped = true;
  }

  if (
    !local ||
    local.length > 64 ||
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.includes("..")
  ) {
    return {
      ok: false,
      code: "INVALID_EMAIL",
      message: "Please enter a valid email address.",
    };
  }

  if (domain === "gmail.com") {
    const withoutDots = local.replace(/\./g, "");
    if (withoutDots !== local) {
      local = withoutDots;
      hadAliasStripped = true;
    }
  }

  if (!local || local.length > 64 || !HAS_ALNUM_RE.test(local)) {
    return {
      ok: false,
      code: "INVALID_EMAIL",
      message: "Please enter a valid email address.",
    };
  }

  return { ok: true, local, hadAliasStripped };
}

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
  const parsed = parseBasicEmailParts(rawEmail);
  if (!parsed.ok) {
    return parsed;
  }

  const { rawLocal, domain, googlemailMapped } = parsed;
  if (!TRUSTED_EMAIL_DOMAIN_SET.has(domain)) {
    if (isDisposableEmailDomain(domain)) {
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

  const localRes = normalizeLocalPart(rawLocal, domain, googlemailMapped);
  if (!localRes.ok) {
    return localRes;
  }

  return {
    ok: true,
    canonicalEmail: `${localRes.local}@${domain}`,
    domain: domain as TrustedEmailDomain,
    hadAliasStripped: localRes.hadAliasStripped,
  };
}

/**
 * Validates and canonicalizes business, venue-host, or platform-admin email addresses.
 * Permits custom domains while enforcing strict ASCII syntax, `+tag`/Gmail canonicalization,
 * and disposable-domain rejection without false positives on legitimate business names.
 */
export function normalizeAndValidateBusinessEmail(
  rawEmail: string,
): BusinessEmailValidationResult {
  const parsed = parseBasicEmailParts(rawEmail);
  if (!parsed.ok) {
    return parsed;
  }

  const { rawLocal, domain, googlemailMapped } = parsed;
  if (isDisposableEmailDomain(domain)) {
    return {
      ok: false,
      code: "DISPOSABLE_DOMAIN",
      message: "Access blocked: disposable or temporary email addresses are not permitted.",
    };
  }

  const localRes = normalizeLocalPart(rawLocal, domain, googlemailMapped);
  if (!localRes.ok) {
    return localRes;
  }

  return {
    ok: true,
    canonicalEmail: `${localRes.local}@${domain}`,
    domain,
    hadAliasStripped: localRes.hadAliasStripped,
  };
}
