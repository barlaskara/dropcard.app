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

export interface StoredObjectStream {
  stream: ReadableStream<Uint8Array>;
  contentType: string;
  contentLength?: number;
  etag?: string;
}

export interface DeletePrefixOptions {
  excludeKey?: string;
}

export interface ObjectStoragePort {
  putObject(input: PutObjectInput): Promise<void>;
  getObject(key: string): Promise<StoredObject | null>;
  getObjectStream?(key: string): Promise<StoredObjectStream | null>;
  deletePrefix(prefix: string, options?: DeletePrefixOptions): Promise<number>;
  isConfigured?(): boolean;
}
