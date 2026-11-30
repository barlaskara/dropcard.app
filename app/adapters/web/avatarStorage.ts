import type { AvatarStoragePort, AvatarUploadResult } from "@dropnote/app-core";

export function createWebAvatarStorage(): AvatarStoragePort {
  return {
    async uploadProfilePhoto(blob: Blob): Promise<AvatarUploadResult | null> {
      const formData = new FormData();
      const ext =
        blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
      formData.append("file", blob, `avatar.${ext}`);

      const res = await $fetch<{ remoteUrl: string }>("/api/profile/avatar", {
        method: "POST",
        body: formData,
        credentials: "include",
        timeout: 15_000,
      });

      return res?.remoteUrl ? { remoteUrl: res.remoteUrl } : null;
    },
  };
}
