export interface PutObjectInput {
  key: string;
  body: Uint8Array;
  contentType: string;
  cacheControl?: string;
}

export interface StoredObject {
  body: Uint8Array;
  contentType: string;
  etag?: string;
}

export interface ObjectStoragePort {
  putObject(input: PutObjectInput): Promise<void>;
  getObject(key: string): Promise<StoredObject | null>;
  deletePrefix(prefix: string): Promise<number>;
  isConfigured?(): boolean;
}
