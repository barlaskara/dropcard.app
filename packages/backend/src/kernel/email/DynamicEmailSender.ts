import type { EmailMessage, EmailSendResult, EmailSenderPort } from "./EmailPorts";
import {
  createEmailSenderFromConfig,
  type EmailSenderEnvConfig,
} from "./createEmailSenderFromEnv";

export interface DynamicEmailSenderOptions {
  fallbackConfig: EmailSenderEnvConfig;
  resolveConfig: () => Promise<{ config: EmailSenderEnvConfig; fingerprint: string }>;
}

/**
 * Callback-driven proxy that hot-swaps SMTP/Console adapters across multi-node
 * deployments whenever the resolved configuration fingerprint changes.
 * Always falls back to `fallbackConfig` if the config resolver throws so OTP
 * delivery stays resilient during transient DB glitches.
 */
export class DynamicEmailSender implements EmailSenderPort {
  private readonly fallbackConfig: EmailSenderEnvConfig;
  private readonly resolveConfig: () => Promise<{
    config: EmailSenderEnvConfig;
    fingerprint: string;
  }>;
  private cachedFingerprint = "__fallback__";
  private cachedAdapter: EmailSenderPort;

  constructor(options: DynamicEmailSenderOptions) {
    this.fallbackConfig = options.fallbackConfig;
    this.resolveConfig = options.resolveConfig;
    this.cachedAdapter = createEmailSenderFromConfig(options.fallbackConfig);
  }

  get providerName(): string {
    return this.cachedAdapter.providerName;
  }

  private async getActiveAdapter(): Promise<EmailSenderPort> {
    try {
      const resolved = await this.resolveConfig();
      if (resolved.fingerprint !== this.cachedFingerprint) {
        this.cachedAdapter = createEmailSenderFromConfig(resolved.config);
        this.cachedFingerprint = resolved.fingerprint;
      }
      return this.cachedAdapter;
    } catch {
      return this.cachedAdapter;
    }
  }

  async send(message: EmailMessage): Promise<EmailSendResult | void> {
    const adapter = await this.getActiveAdapter();
    return adapter.send(message);
  }
}
