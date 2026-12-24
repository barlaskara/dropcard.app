import type {
  EmailTemplateFields,
  EmailTemplateOverrideRecord,
  ManagedEmailTemplateKey,
} from "../../../kernel/email";
import type { EmailTemplatesRepository } from "../ports/EmailTemplatesRepository";

export class InMemoryEmailTemplatesRepository implements EmailTemplatesRepository {
  overrides = new Map<ManagedEmailTemplateKey, EmailTemplateOverrideRecord>();

  async getOverride(key: ManagedEmailTemplateKey): Promise<EmailTemplateOverrideRecord | null> {
    const row = this.overrides.get(key);
    return row ? { ...row } : null;
  }

  async listOverrides(): Promise<EmailTemplateOverrideRecord[]> {
    return Array.from(this.overrides.values()).map((row) => ({ ...row }));
  }

  async upsertOverride(
    key: ManagedEmailTemplateKey,
    fields: EmailTemplateFields,
    adminEmail: string,
  ): Promise<EmailTemplateOverrideRecord> {
    const record: EmailTemplateOverrideRecord = {
      templateKey: key,
      subject: fields.subject,
      eyebrow: fields.eyebrow,
      heading: fields.heading,
      bodyText: fields.bodyText,
      footerNote: fields.footerNote,
      updatedByEmail: adminEmail,
      updatedAt: new Date().toISOString(),
    };
    this.overrides.set(key, record);
    return { ...record };
  }

  async deleteOverride(key: ManagedEmailTemplateKey): Promise<boolean> {
    return this.overrides.delete(key);
  }
}
