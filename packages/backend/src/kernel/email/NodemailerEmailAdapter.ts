import nodemailer, { type Transporter } from "nodemailer";
import type { EmailMessage, EmailSendResult, EmailSenderPort } from "./EmailPorts";

export interface NodemailerSmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  requireTLS?: boolean;
  user: string;
  pass: string;
  from: string;
  replyTo?: string;
  auditBcc?: string;
}

/**
 * Resolves whether audit BCC should be applied for an outgoing email.
 * Security invariant: login OTP codes are NEVER BCC'd into a shared inbox.
 */
export function resolveAuditBcc(
  auditBcc: string | undefined,
  message: Pick<EmailMessage, "category" | "skipAuditBcc">,
): string | undefined {
  const cleaned = auditBcc?.trim();
  if (!cleaned) return undefined;
  if (message.category === "otp" || message.skipAuditBcc) return undefined;
  return cleaned;
}

export class NodemailerEmailAdapter implements EmailSenderPort {
  readonly providerName = "nodemailer-smtp";
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly defaultReplyTo?: string;
  private readonly auditBcc?: string;

  constructor(config: NodemailerSmtpConfig) {
    this.from = config.from;
    this.defaultReplyTo = config.replyTo;
    this.auditBcc = config.auditBcc?.trim() || undefined;
    this.transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      requireTLS: config.requireTLS,
      auth:
        config.user || config.pass
          ? {
              user: config.user,
              pass: config.pass,
            }
          : undefined,
      // Serverless-safe transport: close cleanly after each message
      pool: false,
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
    });
  }

  async verifyConnection(): Promise<void> {
    await this.transporter.verify();
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const bcc = resolveAuditBcc(this.auditBcc, message);
    const info = await this.transporter.sendMail({
      from: this.from,
      to: message.to,
      bcc,
      replyTo: message.replyTo ?? this.defaultReplyTo,
      subject: message.subject,
      text: message.text,
      html: message.html,
      headers: message.headers,
    });
    const messageId =
      info && typeof info === "object" && "messageId" in info && typeof info.messageId === "string"
        ? info.messageId
        : undefined;
    return { messageId };
  }
}
