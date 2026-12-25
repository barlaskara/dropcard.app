import type { ConsoleEmailSettingKey } from "@dropnote/contracts";
import type {
  EmailSettingRecord,
  EmailSettingsRepository,
  EmailSettingUpsertEntry,
} from "../ports/EmailSettingsRepository";

export class InMemoryEmailSettingsRepository implements EmailSettingsRepository {
  records = new Map<ConsoleEmailSettingKey, EmailSettingRecord>();

  invalidate(): void {
    // no-op for in-memory fake
  }

  async listAll(): Promise<EmailSettingRecord[]> {
    return [...this.records.values()].sort((a, b) =>
      a.settingKey.localeCompare(b.settingKey),
    );
  }

  async upsertMany(entries: EmailSettingUpsertEntry[], adminEmail: string): Promise<void> {
    const nowIso = new Date().toISOString();
    for (const entry of entries) {
      this.records.set(entry.settingKey, {
        settingKey: entry.settingKey,
        valueText: entry.valueText,
        encryptedValue: entry.encryptedValue,
        isSecret: entry.isSecret,
        keyVersion: entry.keyVersion,
        updatedByEmail: adminEmail,
        updatedAt: nowIso,
      });
    }
  }

  async deleteKeys(keys?: ConsoleEmailSettingKey[]): Promise<number> {
    if (!keys || keys.length === 0) {
      const count = this.records.size;
      this.records.clear();
      return count;
    }
    let deleted = 0;
    for (const key of keys) {
      if (this.records.delete(key)) {
        deleted += 1;
      }
    }
    return deleted;
  }
}
