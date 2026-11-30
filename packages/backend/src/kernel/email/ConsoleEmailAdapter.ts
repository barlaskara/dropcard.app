import type { EmailMessage, EmailSenderPort } from "./EmailPorts";

export class ConsoleEmailAdapter implements EmailSenderPort {
  readonly providerName = "console";
  readonly sentMessages: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.sentMessages.push(message);
    if (process.env.NODE_ENV === "test") return;
    console.info(
      `[dropnote:email:console] to=${message.to} subject="${message.subject}"\n${message.text}`,
    );
  }
}
