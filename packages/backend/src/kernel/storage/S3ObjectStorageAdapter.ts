import { createHash, createHmac } from "node:crypto";
import type {
  DeletePrefixOptions,
  ObjectStoragePort,
  PutObjectInput,
  StoredObject,
  StoredObjectStream,
} from "./StoragePorts";

export interface S3ObjectStorageConfig {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  bucket: string;
  forcePathStyle?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function encodeObjectKey(key: string): string {
  return key
    .replace(/^\/+/, "")
    .split("/")
    .map((segment) => encodeRfc3986(segment))
    .join("/");
}

function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function unescapeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function parseListObjectsXml(xml: string): {
  keys: string[];
  isTruncated: boolean;
  nextContinuationToken: string | null;
} {
  const keys: string[] = [];
  for (const match of xml.matchAll(/<Key>([\s\S]*?)<\/Key>/g)) {
    if (match[1] !== undefined) {
      keys.push(unescapeXml(match[1]));
    }
  }
  const truncatedMatch = xml.match(/<IsTruncated>\s*(true|false)\s*<\/IsTruncated>/i);
  const isTruncated = truncatedMatch?.[1]?.toLowerCase() === "true";
  const tokenMatch = xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/);
  const nextContinuationToken = tokenMatch?.[1] ? unescapeXml(tokenMatch[1]) : null;
  return { keys, isTruncated, nextContinuationToken };
}

function isNoSuchBucket(status: number, bodyText: string): boolean {
  return status === 404 && /NoSuchBucket/i.test(bodyText);
}

function isNoSuchKey(status: number, bodyText: string): boolean {
  return status === 404 && (!bodyText || /NoSuchKey|NoSuchBucket|NotFound/i.test(bodyText));
}

function isBucketAlreadyExists(status: number, bodyText: string): boolean {
  return (
    status === 409 ||
    /BucketAlreadyOwnedByYou|BucketAlreadyExists/i.test(bodyText)
  );
}

export class S3ObjectStorageAdapter implements ObjectStoragePort {
  private readonly endpointUrl: URL;
  private readonly accessKeyId: string;
  private readonly secretAccessKey: string;
  private readonly region: string;
  private readonly bucket: string;
  private readonly forcePathStyle: boolean;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(config: S3ObjectStorageConfig) {
    this.endpointUrl = new URL(config.endpoint.trim().replace(/\/+$/, ""));
    this.accessKeyId = config.accessKeyId.trim();
    this.secretAccessKey = config.secretAccessKey.trim();
    this.region = config.region.trim() || "eu-central-1";
    this.bucket = config.bucket.trim();
    this.forcePathStyle = config.forcePathStyle ?? true;
    this.timeoutMs = config.timeoutMs ?? 15_000;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  isConfigured(): boolean {
    return Boolean(this.endpointUrl.hostname && this.accessKeyId && this.secretAccessKey && this.bucket);
  }

  private buildTarget(objectKey?: string): { url: URL; canonicalUri: string; host: string } {
    const basePath = this.endpointUrl.pathname.replace(/\/+$/, "");
    const encodedKey = objectKey ? encodeObjectKey(objectKey) : "";

    if (this.forcePathStyle) {
      const encodedBucket = encodeRfc3986(this.bucket);
      const canonicalUri = encodedKey
        ? `${basePath}/${encodedBucket}/${encodedKey}`
        : `${basePath}/${encodedBucket}`;
      const url = new URL(this.endpointUrl.origin);
      url.pathname = canonicalUri;
      return { url, canonicalUri, host: this.endpointUrl.host };
    }

    const host = `${this.bucket}.${this.endpointUrl.host}`;
    const canonicalUri = encodedKey ? `${basePath}/${encodedKey}` : `${basePath || "/"}`;
    const url = new URL(`${this.endpointUrl.protocol}//${host}`);
    url.pathname = canonicalUri;
    return { url, canonicalUri, host };
  }

  private signRequest(input: {
    method: string;
    canonicalUri: string;
    host: string;
    queryParams?: Array<[string, string]>;
    extraHeaders?: Record<string, string>;
    body?: Uint8Array;
    now?: Date;
  }): { headers: Record<string, string>; queryString: string } {
    const now = input.now ?? new Date();
    const { amzDate, dateStamp } = formatAmzDate(now);
    const payloadHash = input.body && input.body.byteLength > 0 ? sha256Hex(input.body) : EMPTY_SHA256;

    const encodedQuery = (input.queryParams ?? [])
      .map(([k, v]) => [encodeRfc3986(k), encodeRfc3986(v)] as const)
      .sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])))
      .map(([k, v]) => `${k}=${v}`)
      .join("&");

    const canonicalHeadersMap: Record<string, string> = {
      host: input.host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
    };

    const requestHeaders: Record<string, string> = {
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
    };

    for (const [rawKey, rawVal] of Object.entries(input.extraHeaders ?? {})) {
      if (!rawVal) continue;
      const lowerKey = rawKey.toLowerCase();
      const trimmedVal = rawVal.trim().replace(/\s+/g, " ");
      canonicalHeadersMap[lowerKey] = trimmedVal;
      requestHeaders[lowerKey] = trimmedVal;
    }

    const sortedHeaderNames = Object.keys(canonicalHeadersMap).sort();
    const canonicalHeaders = sortedHeaderNames
      .map((name) => `${name}:${canonicalHeadersMap[name]}\n`)
      .join("");
    const signedHeaders = sortedHeaderNames.join(";");

    const canonicalRequest = [
      input.method.toUpperCase(),
      input.canonicalUri,
      encodedQuery,
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join("\n");

    const scope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      scope,
      sha256Hex(canonicalRequest),
    ].join("\n");

    const kDate = hmacSha256(`AWS4${this.secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, this.region);
    const kService = hmacSha256(kRegion, "s3");
    const kSigning = hmacSha256(kService, "aws4_request");
    const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

    requestHeaders.authorization =
      `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${scope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`;

    return { headers: requestHeaders, queryString: encodedQuery };
  }

  private async createBucket(): Promise<void> {
    const { url, canonicalUri, host } = this.buildTarget();
    const { headers } = this.signRequest({
      method: "PUT",
      canonicalUri,
      host,
    });
    const res = await this.fetchImpl(url.toString(), {
      method: "PUT",
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (res.ok) return;
    const text = await res.text().catch(() => "");
    if (isBucketAlreadyExists(res.status, text)) return;
    throw new Error(`S3 createBucket failed (${res.status}): ${text.slice(0, 300)}`);
  }

  private async sendPutObject(input: PutObjectInput): Promise<Response> {
    const cleanKey = input.key.replace(/^\/+/, "");
    const { url, canonicalUri, host } = this.buildTarget(cleanKey);
    const extraHeaders: Record<string, string> = {
      "content-type": input.contentType,
    };
    if (input.cacheControl) {
      extraHeaders["cache-control"] = input.cacheControl;
    }
    const { headers } = this.signRequest({
      method: "PUT",
      canonicalUri,
      host,
      extraHeaders,
      body: input.body,
    });
    return this.fetchImpl(url.toString(), {
      method: "PUT",
      headers,
      body: input.body as unknown as BodyInit,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
  }

  async putObject(input: PutObjectInput): Promise<void> {
    let res = await this.sendPutObject(input);
    if (res.ok) return;

    const firstError = await res.text().catch(() => "");
    if (isNoSuchBucket(res.status, firstError)) {
      await this.createBucket();
      res = await this.sendPutObject(input);
      if (res.ok) return;
      const retryError = await res.text().catch(() => "");
      throw new Error(`S3 putObject failed after bucket creation (${res.status}): ${retryError.slice(0, 300)}`);
    }

    throw new Error(`S3 putObject failed (${res.status}): ${firstError.slice(0, 300)}`);
  }

  async getObject(key: string): Promise<StoredObject | null> {
    const cleanKey = key.replace(/^\/+/, "");
    const { url, canonicalUri, host } = this.buildTarget(cleanKey);
    const { headers } = this.signRequest({
      method: "GET",
      canonicalUri,
      host,
    });
    const res = await this.fetchImpl(url.toString(), {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (res.status === 404) {
      const text = await res.text().catch(() => "");
      if (isNoSuchKey(res.status, text)) return null;
      return null;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`S3 getObject failed (${res.status}): ${text.slice(0, 300)}`);
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    return {
      body: buf,
      contentType: res.headers.get("content-type") || "application/octet-stream",
      etag: res.headers.get("etag") ?? undefined,
    };
  }

  async getObjectStream(key: string): Promise<StoredObjectStream | null> {
    const cleanKey = key.replace(/^\/+/, "");
    const { url, canonicalUri, host } = this.buildTarget(cleanKey);
    const { headers } = this.signRequest({
      method: "GET",
      canonicalUri,
      host,
    });
    const res = await this.fetchImpl(url.toString(), {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (res.status === 404) {
      const text = await res.text().catch(() => "");
      if (isNoSuchKey(res.status, text)) return null;
      return null;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`S3 getObjectStream failed (${res.status}): ${text.slice(0, 300)}`);
    }
    const rawLen = res.headers.get("content-length");
    const parsedLen = rawLen ? Number.parseInt(rawLen, 10) : NaN;
    const contentLength = Number.isFinite(parsedLen) && parsedLen >= 0 ? parsedLen : undefined;

    let stream: ReadableStream<Uint8Array>;
    if (res.body) {
      stream = res.body;
    } else {
      const buf = new Uint8Array(await res.arrayBuffer());
      stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(buf);
          controller.close();
        },
      });
    }

    return {
      stream,
      contentType: res.headers.get("content-type") || "application/octet-stream",
      contentLength,
      etag: res.headers.get("etag") ?? undefined,
    };
  }

  private async deleteObject(key: string): Promise<void> {
    const cleanKey = key.replace(/^\/+/, "");
    const { url, canonicalUri, host } = this.buildTarget(cleanKey);
    const { headers } = this.signRequest({
      method: "DELETE",
      canonicalUri,
      host,
    });
    const res = await this.fetchImpl(url.toString(), {
      method: "DELETE",
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (res.ok || res.status === 404) return;
    const text = await res.text().catch(() => "");
    throw new Error(`S3 deleteObject failed (${res.status}): ${text.slice(0, 300)}`);
  }

  async deletePrefix(prefix: string, options?: DeletePrefixOptions): Promise<number> {
    const cleanPrefix = prefix.replace(/^\/+/, "");
    const cleanExcludeKey = options?.excludeKey?.replace(/^\/+/, "") || null;
    let continuationToken: string | null = null;
    let deletedCount = 0;

    do {
      const { url, canonicalUri, host } = this.buildTarget();
      const queryParams: Array<[string, string]> = [
        ["list-type", "2"],
        ["prefix", cleanPrefix],
      ];
      if (continuationToken) {
        queryParams.push(["continuation-token", continuationToken]);
      }

      const { headers, queryString } = this.signRequest({
        method: "GET",
        canonicalUri,
        host,
        queryParams,
      });
      url.search = queryString;

      const res = await this.fetchImpl(url.toString(), {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (res.status === 404) {
        const text = await res.text().catch(() => "");
        if (isNoSuchBucket(res.status, text)) return deletedCount;
        return deletedCount;
      }
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`S3 listObjectsV2 failed (${res.status}): ${text.slice(0, 300)}`);
      }

      const xml = await res.text();
      const parsed = parseListObjectsXml(xml);
      for (const key of parsed.keys) {
        if (cleanExcludeKey && key === cleanExcludeKey) continue;
        await this.deleteObject(key);
        deletedCount += 1;
      }
      continuationToken = parsed.isTruncated ? parsed.nextContinuationToken : null;
    } while (continuationToken);

    return deletedCount;
  }
}
