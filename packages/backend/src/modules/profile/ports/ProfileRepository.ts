import type {
  AvatarConfigDto,
  AvatarModeDto,
  GenderOptionDto,
  ProfileFiltersDto,
  ProfileLocationDto,
  RadarBalanceDto,
} from "@dropnote/contracts";

export interface ProfileRow {
  id: string;
  first_name: string | null;
  age: number | null;
  photo_url: string | null;
  gender: GenderOptionDto | null;
  bio: string | null;
  avatar_mode: AvatarModeDto | null;
  avatar_seed?: string | null;
  avatar_config?: AvatarConfigDto | null;
  anonymity?: number | null;
  interests: string[];
}

export interface ProfileAccountContext {
  balance: RadarBalanceDto;
  location: ProfileLocationDto | null;
  radiusKm: number;
  joinedSpaceIds: string[];
  activeSpaceIds: string[];
  filters: ProfileFiltersDto;
  avatarConfig: AvatarConfigDto | null;
  anonymity?: number | null;
  emailRemindersEnabled?: boolean;
  radarEnabled?: boolean;
}

export interface ProfileUpsertPatch {
  id: string;
  first_name?: string | null;
  age?: number | null;
  photo_url?: string | null;
  gender?: GenderOptionDto | null;
  bio?: string | null;
  avatar_mode?: AvatarModeDto;
  avatar_seed?: string | null;
  avatar_config?: AvatarConfigDto | null;
  anonymity?: number | null;
  interests?: string[];
}

export interface DeviceAvatarSyncPatch {
  avatarConfig?: AvatarConfigDto | null;
  anonymity?: number;
  avatarSeed?: string;
}

export interface ProfileRepository {
  findProfileByUserId(userId: string): Promise<ProfileRow | null>;
  getAccountContext(userId: string): Promise<ProfileAccountContext>;
  upsertProfile(patch: ProfileUpsertPatch): Promise<void>;
  updateEmailRemindersEnabled?(userId: string, enabled: boolean): Promise<void>;
  updateRadarEnabled?(userId: string, enabled: boolean): Promise<void>;
  syncDeviceAvatarPresence(
    deviceId: string,
    userId: string,
    patch: DeviceAvatarSyncPatch,
  ): Promise<void>;
}
