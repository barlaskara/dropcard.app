import type { ConsoleEmailSettingKey } from "@dropnote/contracts";
import type { Pool } from "pg";
import { toIso } from "../../../kernel/pgHelpers";
import type {
  EmailSettingRecord,
  EmailSettingsRepository,
  EmailSettingUpsertEntry,
} from "../ports/EmailSettingsRepository";

const CACHE_TTL_MS = 30_000;

function mapRow(raw: Record<string, unknown>): EmailSettingRecord {
  return {
    settingKey: raw.setting_key as ConsoleEmailSettingKey,
    valueText: (raw.value_text as string | null) ?? null,
    encryptedValue: (raw.encrypted_value as string | null) ?? null,
    isSecret: Boolean(raw.is_secret),
    keyVersion: Number(raw.key_version ?? 1),
    updatedByEmail: (raw.updated_by_email as string | null) ?? null,
    updatedAt: toIso(raw.updated_at as string | Date),
  };
}

export class PostgresEmailSettingsRepository implements EmailSettingsRepository {
  private cache: { expiresAt: number; rows: EmailSettingRecord[] } | null = null;

  constructor(private readonly getPool: () => Pool) {}

  invalidate(): void {
    this.cache = null;
  }

  async listAll(): Promise<EmailSettingRecord[]> {
    const now = Date.now();
    if (this.cache && this.cache.expiresAt > now) {
      return this.cache.rows;
    }

    const res = await this.getPool().query(
      `SELECT setting_key, value_text, encrypted_value, is_secret, key_version, updated_by_email, updated_at
       FROM public.email_settings
       ORDER BY setting_key ASC`,
    );
    const rows = res.rows.map((r) => mapRow(r as Record<string, unknown>));
    this.cache = { expiresAt: now + CACHE_TTL_MS, rows };
    return rows;
  }

  async upsertMany(entries: EmailSettingUpsertEntry[], adminEmail: string): Promise<void> {
    if (entries.length === 0) return;
    const pool = this.getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const entry of entries) {
        await client.query(
          `INSERT INTO public.email_settings (
             setting_key, value_text, encrypted_value, is_secret, key_version, updated_by_email
           )
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (setting_key) DO UPDATE SET
             value_text = EXCLUDED.value_text,
             encrypted_value = EXCLUDED.encrypted_value,
             is_secret = EXCLUDED.is_secret,
             key_version = EXCLUDED.key_version,
             updated_by_email = EXCLUDED.updated_by_email`,
          [
            entry.settingKey,
            entry.valueText,
            entry.encryptedValue,
            entry.isSecret,
            entry.keyVersion,
            adminEmail,
          ],
        );
      }
      await client.query("COMMIT");
      this.invalidate();
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteKeys(keys?: ConsoleEmailSettingKey[]): Promise<number> {
    const pool = this.getPool();
    const res =
      keys && keys.length > 0
        ? await pool.query(
            `DELETE FROM public.email_settings WHERE setting_key = ANY($1::text[])`,
            [keys],
          )
        : await pool.query(`DELETE FROM public.email_settings`);
    this.invalidate();
    return res.rowCount ?? 0;
  }
}
