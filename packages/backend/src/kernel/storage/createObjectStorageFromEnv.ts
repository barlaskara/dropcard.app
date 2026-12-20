import { S3ObjectStorageAdapter, type S3ObjectStorageConfig } from "./S3ObjectStorageAdapter";
import type { ObjectStoragePort } from "./StoragePorts";

function pickEnv(env: Record<string, string | undefined>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const val = env[key]?.trim();
    if (val) return val;
  }
  return undefined;
}

export function resolveObjectStorageConfigFromEnv(
  env: Record<string, string | undefined>,
): S3ObjectStorageConfig | null {
  const endpoint = pickEnv(env, "ENDPOINT_URL_S3", "AWS_ENDPOINT_URL_S3", "S3_ENDPOINT");
  const accessKeyId = pickEnv(env, "S3_ACCESS_KEY_ID", "AWS_ACCESS_KEY_ID");
  const secretAccessKey = pickEnv(env, "S3_SECRET_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY");
  const region = pickEnv(env, "S3_REGION", "AWS_REGION") ?? "eu-central-1";
  const bucket = pickEnv(env, "S3_BUCKET", "AWS_S3_BUCKET") ?? "profile-photos";
  const forcePathStyle = pickEnv(env, "S3_FORCE_PATH_STYLE")?.toLowerCase() !== "false";

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    return null;
  }

  return {
    endpoint,
    accessKeyId,
    secretAccessKey,
    region,
    bucket,
    forcePathStyle,
  };
}

class UnconfiguredObjectStorageAdapter implements ObjectStoragePort {
  isConfigured(): boolean {
    return false;
  }

  async putObject(): Promise<void> {
    throw new Error("Object storage is not configured.");
  }

  async getObject(): Promise<null> {
    return null;
  }

  async deletePrefix(): Promise<number> {
    return 0;
  }
}

export function createObjectStorageFromEnv(
  env: Record<string, string | undefined>,
  options?: { fetchImpl?: typeof fetch },
): ObjectStoragePort {
  const config = resolveObjectStorageConfigFromEnv(env);
  if (!config) {
    return new UnconfiguredObjectStorageAdapter();
  }
  return new S3ObjectStorageAdapter({
    ...config,
    fetchImpl: options?.fetchImpl,
  });
}
