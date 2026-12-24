import type {
  EmailTemplateFields,
  EmailTemplateOverrideProvider,
  EmailTemplateOverrideRecord,
  ManagedEmailTemplateKey,
} from "../../../kernel/email";

export interface EmailTemplatesRepository extends EmailTemplateOverrideProvider {
  listOverrides(): Promise<EmailTemplateOverrideRecord[]>;
  upsertOverride(
    key: ManagedEmailTemplateKey,
    fields: EmailTemplateFields,
    adminEmail: string,
  ): Promise<EmailTemplateOverrideRecord>;
  deleteOverride(key: ManagedEmailTemplateKey): Promise<boolean>;
}
