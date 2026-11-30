import process from "node:process";
import { createEmailSenderFromConfig, type EmailSenderPort } from "@dropnote/backend";
import { resolveDropNoteRuntimeEnv } from "./runtime-env";

let _emailSender: EmailSenderPort | undefined;

export function getEmailSender(): EmailSenderPort {
  if (!_emailSender) {
    const runtimeEnv = resolveDropNoteRuntimeEnv(process.env);
    const rawPort = process.env.SMTP_PORT ? Number.parseInt(process.env.SMTP_PORT, 10) : undefined;
    const rawSecure = process.env.SMTP_SECURE?.trim().toLowerCase();
    const smtpSecure =
      rawSecure === "true" ? true : rawSecure === "false" ? false : undefined;

    _emailSender = createEmailSenderFromConfig({
      provider: runtimeEnv.emailProvider,
      smtpHost: process.env.SMTP_HOST,
      smtpPort: Number.isFinite(rawPort) ? rawPort : undefined,
      smtpSecure,
      smtpUser: process.env.SMTP_USER,
      smtpPass: process.env.SMTP_PASS,
      emailFrom: process.env.EMAIL_FROM,
      emailReplyTo: process.env.EMAIL_REPLY_TO,
    });
  }
  return _emailSender;
}
