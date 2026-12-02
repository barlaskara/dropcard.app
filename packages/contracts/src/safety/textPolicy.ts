export const LINK_NOT_ALLOWED_CODE = "LINK_NOT_ALLOWED" as const;

export const LINK_NOT_ALLOWED_MESSAGE =
  "Links, URLs, and website addresses are not allowed. Keep messages text-only.";

// Explicit schemes or protocol-like prefixes (allows obfuscated spaces like "http : //")
const SCHEME_REGEX =
  /\b(?:https?|ftp|ftps|mailto|tel|sms|tg|whatsapp|signal)\s*:\s*(?:\/\/|[a-z0-9_@])/i;

// Markdown links: [label](target)
const MARKDOWN_LINK_REGEX = /\[[^\]\n]{1,120}\]\(\s*[^\s)\n]+\s*\)/i;

// www.<domain>
const WWW_DOMAIN_REGEX = /\bwww\.[a-z0-9-]+(?:\.[a-z0-9-]+)+/i;

// Obfuscated dot patterns: example[.]com, example(.)com, example{.}com, example[dot]com, example(dot)com
const OBFUSCATED_LINK_REGEX =
  /\b[a-z0-9][a-z0-9-]{0,62}(?:\[\.\]|\[dot\]|\(\.\)|\(dot\)|\{\.\}|\{dot\})[a-z]{2,12}\b/i;

// IPv4 address with optional port or path (ignores plain decimals like 3.5 or 10.20.1)
const IPV4_URL_REGEX =
  /(?<![\w.])(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?::\d{2,5}|\/[^\s]*)?(?![\w.])/i;

// Known unambiguous TLDs (bare domain triggers even without scheme/path)
const UNAMBIGUOUS_TLDS = new Set([
  "com",
  "org",
  "net",
  "edu",
  "gov",
  "mil",
  "int",
  "io",
  "co",
  "ch",
  "de",
  "fr",
  "uk",
  "eu",
  "ca",
  "au",
  "nl",
  "es",
  "pt",
  "pl",
  "jp",
  "kr",
  "ru",
  "br",
  "cz",
  "dk",
  "fi",
  "se",
  "hu",
  "ro",
  "gr",
  "tr",
  "nz",
  "za",
  "mx",
  "ar",
  "cl",
  "hk",
  "tw",
  "sg",
  "il",
  "ae",
  "sa",
  "ua",
  "kz",
  "ly",
  "gg",
  "gl",
  "gd",
  "ai",
  "app",
  "dev",
  "xyz",
  "info",
  "biz",
  "pro",
  "shop",
  "site",
  "online",
  "store",
  "tech",
  "club",
  "live",
  "link",
  "click",
  "page",
  "bio",
  "cloud",
  "blog",
  "world",
  "work",
  "space",
  "top",
  "vip",
  "icu",
  "cc",
  "sh",
  "fm",
  "vc",
  "ws",
  "tv",
  "bz",
  "nu",
  "cx",
  "gs",
  "li",
  "onion",
  "mobi",
  "name",
]);

// Known 1-letter second-level shorteners + ambiguous-ccTLD famous shortlink domains
const SHORTENER_HOSTS = new Set([
  "t.me",
  "wa.me",
  "fb.me",
  "m.me",
  "wp.me",
  "g.co",
  "t.co",
  "x.co",
  "x.com",
  "a.co",
  "bit.ly",
  "rb.gy",
  "is.gd",
  "v.gd",
  "goo.gl",
  "ow.ly",
  "youtu.be",
  "instagr.am",
  "lnkd.in",
  "redd.it",
  "aka.ms",
  "spoti.fi",
  "amzn.to",
  "s.id",
  "tiny.cc",
  "short.io",
]);

// General candidate domain pattern:
// - Not preceded by `@` (unless followed by an email/domain pattern, wait: plain @handles have NO dot)
// - Requires host label + "." + 2..12 alpha TLD + optional port/path/query/fragment
const CANDIDATE_DOMAIN_REGEX =
  /(?<![a-z0-9_@.-])([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*)\.([a-z]{2,12})([:/?#][^\s]*)?(?![a-z0-9.-])/gi;

/**
 * Checks whether free text contains a URL, shortlink, domain, IP link, Markdown link,
 * or obfuscated link. Allows plain `@handles`, decimals (`3.5 km`), and abbreviations (`e.g.`).
 */
export function containsDisallowedLink(input: string): boolean {
  const text = input.trim();
  if (!text) return false;

  if (
    SCHEME_REGEX.test(text) ||
    MARKDOWN_LINK_REGEX.test(text) ||
    WWW_DOMAIN_REGEX.test(text) ||
    OBFUSCATED_LINK_REGEX.test(text) ||
    IPV4_URL_REGEX.test(text)
  ) {
    return true;
  }

  CANDIDATE_DOMAIN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CANDIDATE_DOMAIN_REGEX.exec(text)) !== null) {
    const rawHostPrefix = match[1] ?? "";
    const rawTld = match[2] ?? "";
    const trailing = match[3] ?? "";

    const hostPrefix = rawHostPrefix.toLowerCase();
    const tld = rawTld.toLowerCase();
    const fullHost = `${hostPrefix}.${tld}`;

    if (SHORTENER_HOSTS.has(fullHost)) {
      return true;
    }

    // Require at least 2 characters in the immediate left label (avoids `e.g.`, `i.e.`, `u.s.`)
    const lastLabel = hostPrefix.split(".").pop() ?? "";
    if (lastLabel.length < 2) {
      continue;
    }

    if (UNAMBIGUOUS_TLDS.has(tld)) {
      return true;
    }

    // Ambiguous 2-letter ccTLDs (like .in, .at, .to, .me, .is, .it) trigger when paired with a path/port/query
    // or a multi-label subdomain (e.g. "portal.uni.at" or "site.me/profile")
    if (trailing.startsWith("/") || trailing.startsWith("?") || trailing.startsWith(":")) {
      return true;
    }
    if (hostPrefix.includes(".")) {
      return true;
    }
  }

  return false;
}

export function validateTextNoLinks(input: string): { ok: true } | { ok: false; message: string } {
  if (containsDisallowedLink(input)) {
    return { ok: false, message: LINK_NOT_ALLOWED_MESSAGE };
  }
  return { ok: true };
}
