import process from "node:process";
import { createObjectStorageFromEnv, type ObjectStoragePort } from "@dropnote/backend";

let _storage: ObjectStoragePort | undefined;

export function getObjectStorage(): ObjectStoragePort {
  if (!_storage) {
    _storage = createObjectStorageFromEnv(process.env);
  }
  return _storage;
}

export function hasConfiguredObjectStorage(): boolean {
  return getObjectStorage().isConfigured?.() ?? false;
}
