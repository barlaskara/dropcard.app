import type { EmailSenderPort } from "./EmailPorts";
import { ConsoleEmailAdapter } from "./ConsoleEmailAdapter";
import { NodemailerEmailAdapter } from "./NodemailerEmailAdapter";

export interface EmailSenderEnvConfig {
  provider?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  smtpPass?: string;
  emailFrom?: string;
  emailReplyTo?: string;
  auditBcc?: string;
}

/**
 * Prevents `ERR_SSL_WRONG_VERSION_NUMBER` when port 587 (STARTTLS) or port 465 (implicit TLS)
 * is paired with an ambiguous `SMTP_SECURE` flag.
 */
export function resolveSmtpTlsOptions(
  port: number,
  smtpSecure?: boolean,
): { secure: boolean; requireTLS: boolean } {
  if (port === 465) {
    return { secure: true, requireTLS: false };
  }
  if (port === 587) {
    return { secure: false, requireTLS: true };
  }
  return { secure: Boolean(smtpSecure), requireTLS: false };
}

export function createEmailSenderFromConfig(config: EmailSenderEnvConfig): EmailSenderPort {
  const provider = (config.provider ?? "").trim().toLowerCase();
  const host = (config.smtpHost ?? "").trim();
  const useSmtp = provider === "smtp" || (provider !== "console" && host.length > 0);

  if (useSmtp) {
    if (!host) {
      throw new Error("SMTP_HOST is required when EMAIL_PROVIDER=smtp.");
    }
    const port = Number.isFinite(config.smtpPort) && (config.smtpPort ?? 0) > 0 ? config.smtpPort! : 587;
    const { secure, requireTLS } = resolveSmtpTlsOptions(port, config.smtpSecure);
    const user = (config.smtpUser ?? "").trim();
    const pass = config.smtpPass ?? "";
    const from = (config.emailFrom ?? "").trim() || (user ? `DropNote <${user}>` : "DropNote <no-reply@dropnote.ch>");

    return new NodemailerEmailAdapter({
      host,
      port,
      secure,
      requireTLS,
      user,
      pass,
      from,
      replyTo: config.emailReplyTo?.trim() || undefined,
      auditBcc: config.auditBcc?.trim() || undefined,
    });
  }

  return new ConsoleEmailAdapter();
}
