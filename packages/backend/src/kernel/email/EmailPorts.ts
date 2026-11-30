export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

export interface EmailSenderPort {
  readonly providerName: string;
  send(message: EmailMessage): Promise<void>;
}
