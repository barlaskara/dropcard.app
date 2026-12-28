import { describe, expect, it, vi } from "vitest";
import {
  S3ObjectStorageAdapter,
  createObjectStorageFromEnv,
  resolveObjectStorageConfigFromEnv,
} from "../index";

describe("resolveObjectStorageConfigFromEnv", () => {
  it("reads canonical ENDPOINT_URL_S3 / S3_* variables and optional flags", () => {
    const cfg = resolveObjectStorageConfigFromEnv({
      ENDPOINT_URL_S3: "https://custom.s3.example",
      S3_ACCESS_KEY_ID: "s3-key",
      S3_SECRET_ACCESS_KEY: "s3-secret",
      S3_REGION: "ch-dk-2",
      S3_BUCKET: "avatars",
      S3_FORCE_PATH_STYLE: "false",
    });
    expect(cfg).toEqual({
      endpoint: "https://custom.s3.example",
      accessKeyId: "s3-key",
      secretAccessKey: "s3-secret",
      region: "ch-dk-2",
      bucket: "avatars",
      forcePathStyle: false,
    });
  });

  it("defaults region, bucket, and forcePathStyle when omitted", () => {
    const cfg = resolveObjectStorageConfigFromEnv({
      ENDPOINT_URL_S3: "https://br-test.storage.c-10.eu-central-1.aws.neon.tech",
      S3_ACCESS_KEY_ID: "neon-key",
      S3_SECRET_ACCESS_KEY: "neon-secret",
    });
    expect(cfg).toEqual({
      endpoint: "https://br-test.storage.c-10.eu-central-1.aws.neon.tech",
      accessKeyId: "neon-key",
      secretAccessKey: "neon-secret",
      region: "eu-central-1",
      bucket: "profile-photos",
      forcePathStyle: true,
    });
  });

  it("ignores legacy AWS_* and S3_ENDPOINT variable names", () => {
    const cfg = resolveObjectStorageConfigFromEnv({
      AWS_ENDPOINT_URL_S3: "https://aws.s3.example",
      S3_ENDPOINT: "https://legacy.s3.example",
      AWS_ACCESS_KEY_ID: "aws-key",
      AWS_SECRET_ACCESS_KEY: "aws-secret",
      AWS_REGION: "eu-west-1",
      AWS_S3_BUCKET: "legacy-bucket",
    });
    expect(cfg).toBeNull();
  });

  it("returns unconfigured adapter when credentials are missing", async () => {
    const adapter = createObjectStorageFromEnv({});
    expect(adapter.isConfigured?.()).toBe(false);
    await expect(adapter.getObject("a/b.jpg")).resolves.toBeNull();
    await expect(adapter.deletePrefix("a/")).resolves.toBe(0);
    await expect(
      adapter.putObject({ key: "a/b.jpg", body: new Uint8Array([1]), contentType: "image/jpeg" }),
    ).rejects.toThrow("not configured");
  });
});

describe("S3ObjectStorageAdapter", () => {
  it("uses path-style URLs, SigV4 headers, and auto-creates missing bucket on putObject", async () => {
    const calls: Array<{ url: string; method: string; headers: Record<string, string> }> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method ?? "GET").toUpperCase();
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url, method, headers });

      if (calls.length === 1) {
        return new Response("<Error><Code>NoSuchBucket</Code></Error>", { status: 404 });
      }
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;

    const adapter = new S3ObjectStorageAdapter({
      endpoint: "https://storage.example.test/",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "SECRETEXAMPLE",
      region: "eu-central-1",
      bucket: "profile-photos",
      fetchImpl: fetchMock,
    });

    await adapter.putObject({
      key: "user-1/avatar-123.webp",
      body: new Uint8Array([1, 2, 3, 4]),
      contentType: "image/webp",
      cacheControl: "public, max-age=31536000, immutable",
    });

    expect(calls).toHaveLength(3);
    expect(calls[0]!.url).toBe("https://storage.example.test/profile-photos/user-1/avatar-123.webp");
    expect(calls[0]!.method).toBe("PUT");
    expect(calls[0]!.headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\/\d{8}\/eu-central-1\/s3\/aws4_request, SignedHeaders=cache-control;content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
    expect(calls[1]!.url).toBe("https://storage.example.test/profile-photos");
    expect(calls[1]!.method).toBe("PUT");
    expect(calls[2]!.url).toBe("https://storage.example.test/profile-photos/user-1/avatar-123.webp");
    expect(calls[2]!.method).toBe("PUT");
  });

  it("handles getObject 200 and 404 cleanly", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(new Uint8Array([9, 8, 7]), {
          status: 200,
          headers: { "content-type": "image/png", etag: '"abc"' },
        }),
      )
      .mockResolvedValueOnce(new Response("<Error><Code>NoSuchKey</Code></Error>", { status: 404 })) as unknown as typeof fetch;

    const adapter = new S3ObjectStorageAdapter({
      endpoint: "https://storage.example.test",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "SECRETEXAMPLE",
      region: "eu-central-1",
      bucket: "profile-photos",
      fetchImpl: fetchMock,
    });

    const found = await adapter.getObject("u/avatar-1.png");
    expect(found).not.toBeNull();
    expect(Array.from(found!.body)).toEqual([9, 8, 7]);
    expect(found!.contentType).toBe("image/png");
    expect(found!.etag).toBe('"abc"');

    const missing = await adapter.getObject("u/missing.png");
    expect(missing).toBeNull();
  });

  it("paginates list-type=2 and deletes all objects matching prefix", async () => {
    const deletedUrls: string[] = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method ?? "GET").toUpperCase();
      if (method === "DELETE") {
        deletedUrls.push(url);
        return new Response(null, { status: 204 });
      }
      if (url.includes("continuation-token=tok1")) {
        return new Response(
          `<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>u1/avatar-2.jpg</Key></Contents></ListBucketResult>`,
          { status: 200 },
        );
      }
      return new Response(
        `<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>tok1</NextContinuationToken><Contents><Key>u1/avatar-1.jpg</Key></Contents></ListBucketResult>`,
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const adapter = new S3ObjectStorageAdapter({
      endpoint: "https://storage.example.test",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "SECRETEXAMPLE",
      region: "eu-central-1",
      bucket: "profile-photos",
      fetchImpl: fetchMock,
    });

    const count = await adapter.deletePrefix("u1/");
    expect(count).toBe(2);
    expect(deletedUrls).toEqual([
      "https://storage.example.test/profile-photos/u1/avatar-1.jpg",
      "https://storage.example.test/profile-photos/u1/avatar-2.jpg",
    ]);
  });

  it("streams objects via getObjectStream and honors excludeKey in deletePrefix", async () => {
    const deletedUrls: string[] = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method ?? "GET").toUpperCase();
      if (method === "DELETE") {
        deletedUrls.push(url);
        return new Response(null, { status: 204 });
      }
      if (url.includes("list-type=2")) {
        return new Response(
          `<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>u1/avatar-1.jpg</Key></Contents><Contents><Key>u1/avatar-2.jpg</Key></Contents></ListBucketResult>`,
          { status: 200 },
        );
      }
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: {
          "content-type": "image/jpeg",
          "content-length": "4",
          etag: '"stream-etag"',
        },
      });
    }) as unknown as typeof fetch;

    const adapter = new S3ObjectStorageAdapter({
      endpoint: "https://storage.example.test",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "SECRETEXAMPLE",
      region: "eu-central-1",
      bucket: "profile-photos",
      fetchImpl: fetchMock,
    });

    const streamed = await adapter.getObjectStream("u1/avatar-2.jpg");
    expect(streamed).not.toBeNull();
    expect(streamed!.contentType).toBe("image/jpeg");
    expect(streamed!.contentLength).toBe(4);
    expect(streamed!.etag).toBe('"stream-etag"');
    const reader = streamed!.stream.getReader();
    const { value } = await reader.read();
    expect(Array.from(value ?? [])).toEqual([1, 2, 3, 4]);

    const deletedCount = await adapter.deletePrefix("u1/", { excludeKey: "u1/avatar-2.jpg" });
    expect(deletedCount).toBe(1);
    expect(deletedUrls).toEqual(["https://storage.example.test/profile-photos/u1/avatar-1.jpg"]);
  });
});
