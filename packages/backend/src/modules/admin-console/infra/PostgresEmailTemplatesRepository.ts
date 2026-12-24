import type { Pool } from "pg";
import type {
  EmailTemplateFields,
  EmailTemplateOverrideRecord,
  ManagedEmailTemplateKey,
} from "../../../kernel/email";
import { toIso } from "../../../kernel/pgHelpers";
import type { EmailTemplatesRepository } from "../ports/EmailTemplatesRepository";

const CACHE_TTL_MS = 30_000;

function mapRow(raw: Record<string, unknown>): EmailTemplateOverrideRecord {
  return {
    templateKey: raw.template_key as ManagedEmailTemplateKey,
    subject: String(raw.subject ?? ""),
    eyebrow: String(raw.eyebrow ?? ""),
    heading: String(raw.heading ?? ""),
    bodyText: String(raw.body_text ?? ""),
    footerNote: (raw.footer_note as string | null) ?? null,
    updatedByEmail: (raw.updated_by_email as string | null) ?? null,
    updatedAt: toIso(raw.updated_at as string | Date),
  };
}

export class PostgresEmailTemplatesRepository implements EmailTemplatesRepository {
  private readonly cache = new Map<
    ManagedEmailTemplateKey,
    { expiresAt: number; value: EmailTemplateOverrideRecord | null }
  >();

  constructor(private readonly getPool: () => Pool) {}

  invalidate(key?: ManagedEmailTemplateKey): void {
    if (key) {
      this.cache.delete(key);
    } else {
      this.cache.clear();
    }
  }

  async getOverride(key: ManagedEmailTemplateKey): Promise<EmailTemplateOverrideRecord | null> {
    const now = Date.now();
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }

    const res = await this.getPool().query(
      `SELECT template_key, subject, eyebrow, heading, body_text, footer_note, updated_by_email, updated_at
       FROM public.email_templates
       WHERE template_key = $1
       LIMIT 1`,
      [key],
    );
    const value = res.rows[0] ? mapRow(res.rows[0] as Record<string, unknown>) : null;
    this.cache.set(key, { expiresAt: now + CACHE_TTL_MS, value });
    return value;
  }

  async listOverrides(): Promise<EmailTemplateOverrideRecord[]> {
    const res = await this.getPool().query(
      `SELECT template_key, subject, eyebrow, heading, body_text, footer_note, updated_by_email, updated_at
       FROM public.email_templates
       ORDER BY template_key ASC`,
    );
    return res.rows.map((r) => mapRow(r as Record<string, unknown>));
  }

  async upsertOverride(
    key: ManagedEmailTemplateKey,
    fields: EmailTemplateFields,
    adminEmail: string,
  ): Promise<EmailTemplateOverrideRecord> {
    const res = await this.getPool().query(
      `INSERT INTO public.email_templates (
         template_key, subject, eyebrow, heading, body_text, footer_note, updated_by_email
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (template_key) DO UPDATE SET
         subject = EXCLUDED.subject,
         eyebrow = EXCLUDED.eyebrow,
         heading = EXCLUDED.heading,
         body_text = EXCLUDED.body_text,
         footer_note = EXCLUDED.footer_note,
         updated_by_email = EXCLUDED.updated_by_email
       RETURNING template_key, subject, eyebrow, heading, body_text, footer_note, updated_by_email, updated_at`,
      [
        key,
        fields.subject,
        fields.eyebrow,
        fields.heading,
        fields.bodyText,
        fields.footerNote,
        adminEmail,
      ],
    );
    const record = mapRow(res.rows[0] as Record<string, unknown>);
    this.cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value: record });
    return record;
  }

  async deleteOverride(key: ManagedEmailTemplateKey): Promise<boolean> {
    const res = await this.getPool().query(
      `DELETE FROM public.email_templates WHERE template_key = $1`,
      [key],
    );
    this.cache.delete(key);
    return (res.rowCount ?? 0) > 0;
  }
}
