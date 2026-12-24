import type { EmailMessage, EmailSendResult, EmailSenderPort } from "./EmailPorts";

export class ConsoleEmailAdapter implements EmailSenderPort {
  readonly providerName = "console";
  readonly sentMessages: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<EmailSendResult> {
    this.sentMessages.push(message);
    const messageId = `console-${Date.now()}-${this.sentMessages.length}`;
    if (process.env.NODE_ENV !== "test") {
      const cat = message.category ? ` category=${message.category}` : "";
      console.info(
        `[dropnote:email:console] to=${message.to}${cat} subject="${message.subject}"\n${message.text}`,
      );
    }
    return { messageId };
  }
}
