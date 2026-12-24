import type {
  DeletePrefixOptions,
  ObjectStoragePort,
  PutObjectInput,
  StoredObject,
  StoredObjectStream,
} from "./StoragePorts";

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

  async getObjectStream(key: string): Promise<StoredObjectStream | null> {
    const item = await this.getObject(key);
    if (!item) return null;
    const body = item.body;
    return {
      stream: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(body);
          controller.close();
        },
      }),
      contentType: item.contentType,
      contentLength: body.byteLength,
      etag: item.etag,
    };
  }

  async deletePrefix(prefix: string, options?: DeletePrefixOptions): Promise<number> {
    const cleanPrefix = prefix.replace(/^\/+/, "");
    const cleanExcludeKey = options?.excludeKey?.replace(/^\/+/, "") || null;
    let deleted = 0;
    for (const key of Array.from(this.store.keys())) {
      if (cleanExcludeKey && key === cleanExcludeKey) continue;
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
