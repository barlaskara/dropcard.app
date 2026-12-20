import type { ObjectStoragePort, PutObjectInput, StoredObject } from "./StoragePorts";

export class InMemoryObjectStorageAdapter implements ObjectStoragePort {
  private readonly store = new Map<string, StoredObject>();

  isConfigured(): boolean {
    return true;
  }

  async putObject(input: PutObjectInput): Promise<void> {
    const cleanKey = input.key.replace(/^\/+/, "");
    this.store.set(cleanKey, {
      body: new Uint8Array(input.body),
      contentType: input.contentType,
      etag: `"mem-${Date.now()}"`,
    });
  }

  async getObject(key: string): Promise<StoredObject | null> {
    const cleanKey = key.replace(/^\/+/, "");
    const item = this.store.get(cleanKey);
    if (!item) return null;
    return {
      body: new Uint8Array(item.body),
      contentType: item.contentType,
      etag: item.etag,
    };
  }

  async deletePrefix(prefix: string): Promise<number> {
    const cleanPrefix = prefix.replace(/^\/+/, "");
    let deleted = 0;
    for (const key of Array.from(this.store.keys())) {
      if (key.startsWith(cleanPrefix)) {
        this.store.delete(key);
        deleted += 1;
      }
    }
    return deleted;
  }

  keys(): string[] {
    return Array.from(this.store.keys());
  }
}
