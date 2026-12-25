import process from "node:process";
import {
  DynamicEmailSender,
  PostgresEmailSettingsRepository,
  PostgresEmailTemplatesRepository,
  createEmailSenderFromConfig,
  parseSettingsEncryptionKey,
  resolveEffectiveEmailSettings,
  type EffectiveEmailEnvConfig,
  type EmailSenderPort,
} from "@dropnote/backend";
import { getDbPool, hasConfiguredDatabase } from "./db";
import { resolveDropNoteRuntimeEnv } from "./runtime-env";

let _emailSender: EmailSenderPort | undefined;
let _emailTemplatesRepo: PostgresEmailTemplatesRepository | undefined;
let _emailSettingsRepo: PostgresEmailSettingsRepository | undefined;

export function getEmailEnvFallback(): EffectiveEmailEnvConfig {
  const runtimeEnv = resolveDropNoteRuntimeEnv(process.env);
  const rawPort = process.env.SMTP_PORT ? Number.parseInt(process.env.SMTP_PORT, 10) : undefined;
  const rawSecure = process.env.SMTP_SECURE?.trim().toLowerCase();
  const smtpSecure = rawSecure === "true" ? true : rawSecure === "false" ? false : undefined;

  return {
    provider: runtimeEnv.emailProvider,
    smtpHost: process.env.SMTP_HOST,
    smtpPort: Number.isFinite(rawPort) ? rawPort : undefined,
    smtpSecure,
    smtpUser: process.env.SMTP_USER,
    smtpPass: process.env.SMTP_PASS,
    emailFrom: process.env.EMAIL_FROM,
    emailReplyTo: process.env.EMAIL_REPLY_TO,
    auditBcc: process.env.EMAIL_AUDIT_BCC,
    safetyAppealEmail: process.env.SAFETY_APPEAL_EMAIL?.trim() || undefined,
  };
}

export function getSettingsEncryptionKeys(): { keys: Buffer[]; configured: boolean } {
  const primary = parseSettingsEncryptionKey(process.env.SETTINGS_ENCRYPTION_KEY);
  const prev = parseSettingsEncryptionKey(process.env.SETTINGS_ENCRYPTION_KEY_PREV);

  if (primary) {
    return {
      keys: prev ? [primary, prev] : [primary],
      configured: true,
    };
  }

  const { isProduction } = resolveDropNoteRuntimeEnv(process.env);
  if (!isProduction) {
    const devFallback = parseSettingsEncryptionKey(
      process.env.BETTER_AUTH_SECRET || "dropnote-dev-only-settings-encryption-key-32",
    );
    return {
      keys: devFallback ? (prev ? [devFallback, prev] : [devFallback]) : prev ? [prev] : [],
      configured: false,
    };
  }

  return {
    keys: prev ? [prev] : [],
    configured: false,
  };
}

export function getEmailSettingsRepository(): PostgresEmailSettingsRepository {
  if (!_emailSettingsRepo) {
    _emailSettingsRepo = new PostgresEmailSettingsRepository(() => getDbPool());
  }
  return _emailSettingsRepo;
}

export function getEmailSender(): EmailSenderPort {
  if (!_emailSender) {
    const fallbackConfig = getEmailEnvFallback();
    if (!hasConfiguredDatabase()) {
      _emailSender = createEmailSenderFromConfig(fallbackConfig);
      return _emailSender;
    }

    _emailSender = new DynamicEmailSender({
      fallbackConfig,
      resolveConfig: async () => {
        if (!hasConfiguredDatabase()) {
          return { config: fallbackConfig, fingerprint: "__env__" };
        }
        const rows = await getEmailSettingsRepository().listAll();
        const enc = getSettingsEncryptionKeys();
        const resolved = resolveEffectiveEmailSettings({
          rows,
          envFallback: getEmailEnvFallback(),
          decryptKeys: enc.keys,
          encryptionKeyConfigured: enc.configured,
        });
        return {
          config: resolved.config,
          fingerprint: resolved.fingerprint,
        };
      },
    });
  }
  return _emailSender;
}

export function getEmailTemplatesRepository(): PostgresEmailTemplatesRepository {
  if (!_emailTemplatesRepo) {
    _emailTemplatesRepo = new PostgresEmailTemplatesRepository(() => getDbPool());
  }
  return _emailTemplatesRepo;
}
