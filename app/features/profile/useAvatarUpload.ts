import type { AvatarStoragePort } from "@dropnote/app-core";
import { createWebAvatarStorage } from "~/adapters/web/avatarStorage";

export function useAvatarUpload(storage: AvatarStoragePort = createWebAvatarStorage()) {
  async function uploadPhoto(blob: Blob): Promise<string | null> {
    const res = await storage.uploadProfilePhoto(blob);
    return res?.remoteUrl ?? null;
  }

  return { uploadPhoto };
}
