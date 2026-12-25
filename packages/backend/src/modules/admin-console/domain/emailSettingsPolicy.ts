import { createHash } from "node:crypto";
import type {
  ConsoleEmailSettingItemDto,
  ConsoleEmailSettingKey,
  ConsoleEmailSettingSource,
  ConsoleEmailSettingsGetOutput,
} from "@dropnote/contracts";
import { decryptSettingSecret } from "../../../kernel/crypto";
import type { EmailSenderEnvConfig } from "../../../kernel/email";
import type { EmailSettingRecord } from "../ports/EmailSettingsRepository";

export const DEFAULT_SAFETY_APPEAL_EMAIL = "safety@dropnote.ch";

export interface EmailSettingSpec {
  key: ConsoleEmailSettingKey;
  label: string;
  description: string;
  isSecret: boolean;
  defaultValue: string | null;
}

export const EMAIL_SETTING_SPECS: readonly EmailSettingSpec[] = [
  {
    key: "provider",
    label: "Delivery Mode",
    description: "Leave blank for automatic (SMTP when host is set, otherwise console).",
    isSecret: false,
    defaultValue: null,
  },
  {
    key: "smtp_host",
    label: "SMTP Host",
    description: "Outbound SMTP server hostname (e.g., mail.infomaniak.com or smtp-relay.brevo.com).",
    isSecret: false,
    defaultValue: null,
  },
  {
    key: "smtp_port",
    label: "SMTP Port",
    description: "465 for implicit TLS, 587 for STARTTLS.",
    isSecret: false,
    defaultValue: "587",
  },
  {
    key: "smtp_secure",
    label: "Implicit TLS",
    description: "Use implicit TLS (auto-forced true on port 465 and STARTTLS on port 587).",
    isSecret: false,
    defaultValue: null,
  },
  {
    key: "smtp_user",
    label: "SMTP Username",
    description: "Authentication username or API key identifier for the SMTP relay.",
    isSecret: false,
    defaultValue: null,
  },
  {
    key: "smtp_pass",
    label: "SMTP Password / Key",
    description: "Encrypted at rest with AES-256-GCM. Write-only — never returned to the browser.",
    isSecret: true,
    defaultValue: null,
  },
  {
    key: "email_from",
    label: "From Header",
    description: "Sender header, e.g., DropNote <info@dropnote.ch>.",
    isSecret: false,
    defaultValue: "DropNote <no-reply@dropnote.ch>",
  },
  {
    key: "email_reply_to",
    label: "Reply-To Address",
    description: "Default reply-to mailbox for transactional and manual emails.",
    isSecret: false,
    defaultValue: null,
  },
  {
    key: "email_audit_bcc",
    label: "Audit BCC (Non-OTP)",
    description: "Optional mailbox receiving copies of operational emails (NEVER login OTP codes).",
    isSecret: false,
    defaultValue: null,
  },
  {
    key: "safety_appeal_email",
    label: "Safety Appeal Email",
    description: "Contact email displayed in enforcement notices and ban appeals.",
    isSecret: false,
    defaultValue: DEFAULT_SAFETY_APPEAL_EMAIL,
  },
] as const;

export interface EffectiveEmailEnvConfig extends EmailSenderEnvConfig {
  safetyAppealEmail?: string;
}

const CRLF_OR_CTRL_RE = /[\r\n\0]/;
const SIMPLE_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const DISPLAY_FROM_RE = /^[^<>]+<([^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)>$/;

function isPrivateOrLoopbackIpv4(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  const c = Number(m[3]);
  const d = Number(m[4]);
  if ([a, b, c, d].some((n) => n < 0 || n > 255)) return true;
  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function isPrivateOrLoopbackIpv6(host: string): boolean {
  const normalized = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (!normalized.includes(":")) return false;
  return (
    normalized === "::1" ||
    normalized === "::" ||
    normalized.startsWith("fe80:") ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("::ffff:127.") ||
    normalized.startsWith("::ffff:169.254.") ||
    normalized.startsWith("::ffff:10.") ||
    normalized.startsWith("::ffff:192.168.")
  );
}

/**
 * Validates an SMTP hostname and blocks SSRF targets (loopback, link-local,
 * cloud metadata, RFC1918 private IPs) in production.
 */
export function validateSmtpHost(
  raw: string,
  isProduction: boolean,
): { ok: true; value: string } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: "" };
  if (CRLF_OR_CTRL_RE.test(trimmed) || /\s/.test(trimmed)) {
    return { ok: false, message: "SMTP host must not contain spaces or control characters." };
  }
  if (trimmed.includes("://") || trimmed.includes("/") || trimmed.includes("@")) {
    return { ok: false, message: "Enter a hostname only (without protocol, path, or credentials)." };
  }
  const lower = trimmed.toLowerCase();
  if (isProduction) {
    if (
      lower === "localhost" ||
      lower.endsWith(".localhost") ||
      lower.endsWith(".local") ||
      lower === "metadata.google.internal" ||
      lower === "metadata.internal" ||
      isPrivateOrLoopbackIpv4(lower) ||
      isPrivateOrLoopbackIpv6(lower)
    ) {
      return {
        ok: false,
        message: "SMTP host cannot point to localhost, private networks, or link-local metadata addresses in production.",
      };
    }
  }
  return { ok: true, value: trimmed };
}

export function validateEmailAddressField(
  raw: string,
  label: string,
): { ok: true; value: string } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: "" };
  if (CRLF_OR_CTRL_RE.test(trimmed) || !SIMPLE_EMAIL_RE.test(trimmed)) {
    return { ok: false, message: `${label} must be a valid email address.` };
  }
  return { ok: true, value: trimmed };
}

export function validateEmailFromField(
  raw: string,
): { ok: true; value: string } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: "" };
  if (CRLF_OR_CTRL_RE.test(trimmed)) {
    return { ok: false, message: "From header must not contain line breaks." };
  }
  if (SIMPLE_EMAIL_RE.test(trimmed)) {
    return { ok: true, value: trimmed };
  }
  const match = trimmed.match(DISPLAY_FROM_RE);
  if (match?.[1] && SIMPLE_EMAIL_RE.test(match[1])) {
    return { ok: true, value: trimmed };
  }
  return {
    ok: false,
    message: 'From header must be an email or "Name <email@domain>".',
  };
}

function resolveEnvValue(
  key: ConsoleEmailSettingKey,
  env: EffectiveEmailEnvConfig,
): string | null {
  switch (key) {
    case "provider":
      return env.provider?.trim() || null;
    case "smtp_host":
      return env.smtpHost?.trim() || null;
    case "smtp_port":
      return Number.isFinite(env.smtpPort) && (env.smtpPort ?? 0) > 0
        ? String(env.smtpPort)
        : null;
    case "smtp_secure":
      return env.smtpSecure === true ? "true" : env.smtpSecure === false ? "false" : null;
    case "smtp_user":
      return env.smtpUser?.trim() || null;
    case "smtp_pass":
      return env.smtpPass && env.smtpPass.length > 0 ? env.smtpPass : null;
    case "email_from":
      return env.emailFrom?.trim() || null;
    case "email_reply_to":
      return env.emailReplyTo?.trim() || null;
    case "email_audit_bcc":
      return env.auditBcc?.trim() || null;
    case "safety_appeal_email":
      return env.safetyAppealEmail?.trim() || null;
  }
}

export interface ResolvedEmailSettingsResult {
  config: EmailSenderEnvConfig & { safetyAppealEmail: string };
  fingerprint: string;
  view: ConsoleEmailSettingsGetOutput;
}

export function resolveEffectiveEmailSettings(input: {
  rows: readonly EmailSettingRecord[];
  envFallback: EffectiveEmailEnvConfig;
  decryptKeys: readonly Buffer[];
  encryptionKeyConfigured: boolean;
}): ResolvedEmailSettingsResult {
  const byKey = new Map(input.rows.map((r) => [r.settingKey, r]));
  const effectiveValues = new Map<ConsoleEmailSettingKey, string | null>();
  const items: ConsoleEmailSettingItemDto[] = [];

  for (const spec of EMAIL_SETTING_SPECS) {
    const dbRow = byKey.get(spec.key) ?? null;
    const envVal = resolveEnvValue(spec.key, input.envFallback);

    let resolved: string | null = null;
    let source: ConsoleEmailSettingSource = "default";

    if (dbRow) {
      if (spec.isSecret) {
        if (dbRow.encryptedValue) {
          try {
            resolved = decryptSettingSecret(
              dbRow.encryptedValue,
              spec.key,
              input.decryptKeys,
            );
            source = "db";
          } catch {
            // Fall back safely to env if key rotation mismatch occurs
            resolved = envVal;
            source = envVal ? "env" : "default";
          }
        }
      } else if (dbRow.valueText !== null) {
        resolved = dbRow.valueText.trim() || null;
        source = "db";
      }
    } else if (envVal !== null) {
      resolved = envVal;
      source = "env";
    } else {
      resolved = spec.defaultValue;
      source = "default";
    }

    effectiveValues.set(spec.key, resolved);

    const hasValue = Boolean(resolved && resolved.length > 0);
    items.push({
      key: spec.key,
      label: spec.label,
      description: spec.description,
      isSecret: spec.isSecret,
      // Security invariant: secrets are NEVER returned to the browser
      value: spec.isSecret ? null : resolved,
      hasValue,
      maskedPreview: spec.isSecret && hasValue ? "••••••••" : null,
      source,
      updatedByEmail: dbRow?.updatedByEmail ?? null,
      updatedAt: dbRow?.updatedAt ?? null,
    });
  }

  const rawPort = effectiveValues.get("smtp_port");
  const parsedPort = rawPort ? Number.parseInt(rawPort, 10) : NaN;
  const rawSecure = effectiveValues.get("smtp_secure")?.toLowerCase();
  const smtpSecure =
    rawSecure === "true" ? true : rawSecure === "false" ? false : undefined;

  const config: EmailSenderEnvConfig & { safetyAppealEmail: string } = {
    provider: effectiveValues.get("provider") ?? "",
    smtpHost: effectiveValues.get("smtp_host") ?? "",
    smtpPort: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : undefined,
    smtpSecure,
    smtpUser: effectiveValues.get("smtp_user") ?? "",
    smtpPass: effectiveValues.get("smtp_pass") ?? "",
    emailFrom: effectiveValues.get("email_from") ?? "",
    emailReplyTo: effectiveValues.get("email_reply_to") ?? "",
    auditBcc: effectiveValues.get("email_audit_bcc") ?? "",
    safetyAppealEmail:
      effectiveValues.get("safety_appeal_email")?.trim() || DEFAULT_SAFETY_APPEAL_EMAIL,
  };

  const providerLower = (config.provider ?? "").trim().toLowerCase();
  const useSmtp =
    providerLower === "smtp" ||
    (providerLower !== "console" && (config.smtpHost ?? "").trim().length > 0);

  const fingerprint = createHash("sha256")
    .update(JSON.stringify(config))
    .digest("hex");

  return {
    config,
    fingerprint,
    view: {
      encryptionKeyConfigured: input.encryptionKeyConfigured,
      effectiveProvider: useSmtp ? "smtp" : "console",
      items,
    },
  };
}
