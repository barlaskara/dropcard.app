import nodemailer, { type Transporter } from "nodemailer";
import type { EmailMessage, EmailSenderPort } from "./EmailPorts";

export interface NodemailerSmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  requireTLS?: boolean;
  user: string;
  pass: string;
  from: string;
  replyTo?: string;
}

export class NodemailerEmailAdapter implements EmailSenderPort {
  readonly providerName = "nodemailer-smtp";
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly defaultReplyTo?: string;

  constructor(config: NodemailerSmtpConfig) {
    this.from = config.from;
    this.defaultReplyTo = config.replyTo;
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

  async send(message: EmailMessage): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: message.to,
      replyTo: message.replyTo ?? this.defaultReplyTo,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  }
}
