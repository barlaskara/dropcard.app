import type { AvatarStoragePort, AvatarUploadResult } from "@dropnote/app-core";
import { getSupabaseClient } from "~/utils/supabase";

export function createWebAvatarStorage(): AvatarStoragePort {
  return {
    async uploadProfilePhoto(blob: Blob): Promise<AvatarUploadResult | null> {
      const supabase = getSupabaseClient();
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) return null;

      const path = `${uid}/avatar-${Date.now()}.jpg`;
      const { error } = await supabase.storage
        .from("profile-photos")
        .upload(path, blob, { upsert: true, contentType: "image/jpeg", cacheControl: "3600" });
      if (error) throw error;

      const { data: signed } = await supabase.storage
        .from("profile-photos")
        .createSignedUrl(path, 60 * 60 * 24 * 365);

      return signed?.signedUrl ? { remoteUrl: signed.signedUrl } : null;
    },
  };
}
