import type { ConsoleEmailSettingKey } from "@dropnote/contracts";

export interface EmailSettingRecord {
  settingKey: ConsoleEmailSettingKey;
  valueText: string | null;
  encryptedValue: string | null;
  isSecret: boolean;
  keyVersion: number;
  updatedByEmail: string | null;
  updatedAt: string;
}

export interface EmailSettingUpsertEntry {
  settingKey: ConsoleEmailSettingKey;
  valueText: string | null;
  encryptedValue: string | null;
  isSecret: boolean;
  keyVersion: number;
}

export interface EmailSettingsRepository {
  listAll(): Promise<EmailSettingRecord[]>;
  upsertMany(entries: EmailSettingUpsertEntry[], adminEmail: string): Promise<void>;
  deleteKeys(keys?: ConsoleEmailSettingKey[]): Promise<number>;
  invalidate?(): void;
}
