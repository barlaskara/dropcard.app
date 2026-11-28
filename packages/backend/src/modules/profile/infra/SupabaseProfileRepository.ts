import {
  DEFAULT_MAX_AGE,
  DEFAULT_MIN_AGE,
  DEFAULT_RADAR_RADIUS_KM,
  type AvatarConfigDto,
  type GenderOptionDto,
  type RadarBalanceDto,
} from "@dropnote/contracts";
import { InternalError } from "../../../kernel/errors";
import type {
  DeviceAvatarSyncPatch,
  ProfileAccountContext,
  ProfileRepository,
  ProfileRow,
  ProfileUpsertPatch,
} from "../ports/ProfileRepository";

export interface PresenceMetaSnapshot {
  mb_p: number;
  lat?: number;
  lng?: number;
  locationLabel?: string;
  radiusKm?: number;
  joinedSpaceIds?: string[];
  activeSpaceIds?: string[];
  filterGenders?: GenderOptionDto[];
  filterMinAge?: number;
  filterMaxAge?: number;
  avatarConfig?: AvatarConfigDto;
  avatarSeed?: string;
  anonymity?: number;
}

export interface SupabaseProfileRepositoryDeps {
  supabase: any;
  computeAccountBalances: (userId: string) => Promise<{
    balance: RadarBalanceDto;
    latestMeta: PresenceMetaSnapshot;
  }>;
  parseDevicePresence: (label: string | null | undefined) => PresenceMetaSnapshot;
  serializeDevicePresence: (meta: any) => string;
}

function normalizeGender(val: unknown): GenderOptionDto | null {
  return val === "woman" || val === "man" || val === "nonbinary" || val === "other" ? val : null;
}

export class SupabaseProfileRepository implements ProfileRepository {
  constructor(private readonly deps: SupabaseProfileRepositoryDeps) {}

  async findProfileByUserId(userId: string): Promise<ProfileRow | null> {
    const { data } = await this.deps.supabase
      .from("profiles")
      .select("id, first_name, age, photo_url, gender, bio, cartoon_url, avatar_mode, interests")
      .eq("id", userId)
      .maybeSingle();

    if (!data) return null;
    return {
      id: data.id,
      first_name: data.first_name ?? null,
      age: typeof data.age === "number" ? data.age : null,
      photo_url: data.photo_url ?? null,
      gender: normalizeGender(data.gender),
      bio: data.bio ?? null,
      cartoon_url: data.cartoon_url ?? null,
      avatar_mode: data.avatar_mode === "photo" && data.photo_url ? "photo" : "cartoon",
      interests: Array.isArray(data.interests) ? data.interests : [],
    };
  }

  async getAccountContext(userId: string): Promise<ProfileAccountContext> {
    const account = await this.deps.computeAccountBalances(userId);
    const meta = account.latestMeta;
    const location =
      typeof meta.lat === "number" && typeof meta.lng === "number"
        ? {
            lat: meta.lat,
            lng: meta.lng,
            label: meta.locationLabel || "Current area",
          }
        : null;

    return {
      balance: account.balance,
      location,
      radiusKm: meta.radiusKm ?? DEFAULT_RADAR_RADIUS_KM,
      joinedSpaceIds: meta.joinedSpaceIds ?? ["open"],
      activeSpaceIds: meta.activeSpaceIds ?? ["open"],
      filters: {
        genders: meta.filterGenders ?? [],
        minAge: meta.filterMinAge ?? DEFAULT_MIN_AGE,
        maxAge: meta.filterMaxAge ?? DEFAULT_MAX_AGE,
      },
      avatarConfig: meta.avatarConfig ?? null,
      anonymity: meta.anonymity ?? 0.2,
    };
  }

  async upsertProfile(patch: ProfileUpsertPatch): Promise<void> {
    const { error } = await this.deps.supabase
      .from("profiles")
      .upsert(patch, { onConflict: "id" });

    if (error) {
      console.error("[profile] upsertProfile failed:", error.code ?? "DB_ERROR");
      throw new InternalError("Could not save profile.");
    }
  }

  async syncDeviceAvatarPresence(
    deviceId: string,
    userId: string,
    patch: DeviceAvatarSyncPatch,
  ): Promise<void> {
    const { data: dev } = await this.deps.supabase
      .from("devices")
      .select("label, user_id")
      .eq("id", deviceId)
      .maybeSingle();

    // Strict ownership boundary: never modify a device already owned by another account
    if (!dev || (dev.user_id && dev.user_id !== userId)) {
      return;
    }

    const current = this.deps.parseDevicePresence(dev.label);
    const nextMeta = {
      ...current,
      ...(patch.anonymity !== undefined ? { anonymity: patch.anonymity } : {}),
      ...(patch.avatarSeed !== undefined ? { avatarSeed: patch.avatarSeed } : {}),
      ...(patch.avatarConfig !== undefined
        ? { avatarConfig: patch.avatarConfig ?? undefined }
        : {}),
    };

    await this.deps.supabase
      .from("devices")
      .update({
        label: this.deps.serializeDevicePresence(nextMeta),
        user_id: userId,
      })
      .eq("id", deviceId);
  }
}
