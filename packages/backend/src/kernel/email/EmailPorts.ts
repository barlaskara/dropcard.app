export type EmailCategory =
  | "otp"
  | "welcome"
  | "passkey"
  | "account_deleted"
  | "enforcement"
  | "unread_reminder"
  | "admin_manual";

export interface EmailSendResult {
  messageId?: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  category?: EmailCategory;
  headers?: Record<string, string>;
  skipAuditBcc?: boolean;
}

export interface EmailSenderPort {
  readonly providerName: string;
  send(message: EmailMessage): Promise<EmailSendResult | void>;
}
