import {
  DEFAULT_MAX_AGE,
  DEFAULT_MIN_AGE,
  DEFAULT_RADAR_RADIUS_KM,
  type AvatarConfigDto,
} from "@dropnote/contracts";
import type {
  DeviceAvatarSyncPatch,
  ProfileAccountContext,
  ProfileRepository,
  ProfileRow,
  ProfileUpsertPatch,
} from "../ports/ProfileRepository";

function defaultAccountContext(): ProfileAccountContext {
  return {
    balance: {
      waveRemaining: 10,
      waveTotal: 10,
      nextWaveRefundAt: null,
      dmRemaining: 3,
      dmTotal: 3,
      nextDmRefundAt: null,
      activeMatchCount: 0,
    },
    location: null,
    radiusKm: DEFAULT_RADAR_RADIUS_KM,
    joinedSpaceIds: ["open"],
    activeSpaceIds: ["open"],
    filters: {
      genders: [],
      minAge: DEFAULT_MIN_AGE,
      maxAge: DEFAULT_MAX_AGE,
    },
    avatarConfig: null,
    anonymity: null,
    emailRemindersEnabled: true,
    radarEnabled: false,
  };
}

export class InMemoryProfileRepository implements ProfileRepository {
  profiles = new Map<string, ProfileRow>();
  contexts = new Map<string, ProfileAccountContext>();
  devices = new Map<
    string,
    {
      user_id: string | null;
      avatarConfig?: AvatarConfigDto;
      anonymity?: number;
      avatarSeed?: string;
    }
  >();
  upsertCalls = 0;

  async findProfileByUserId(userId: string): Promise<ProfileRow | null> {
    const row = this.profiles.get(userId);
    return row ? { ...row, interests: [...row.interests] } : null;
  }

  async getAccountContext(userId: string): Promise<ProfileAccountContext> {
    return this.contexts.get(userId) ?? defaultAccountContext();
  }

  async updateEmailRemindersEnabled(userId: string, enabled: boolean): Promise<void> {
    const current = this.contexts.get(userId) ?? defaultAccountContext();
    this.contexts.set(userId, { ...current, emailRemindersEnabled: enabled });
  }

  async updateRadarEnabled(userId: string, enabled: boolean): Promise<void> {
    const current = this.contexts.get(userId) ?? defaultAccountContext();
    this.contexts.set(userId, { ...current, radarEnabled: enabled });
  }

  async upsertProfile(patch: ProfileUpsertPatch): Promise<void> {
    this.upsertCalls += 1;
    const prev = this.profiles.get(patch.id) ?? {
      id: patch.id,
      first_name: null,
      age: null,
      photo_url: null,
      gender: null,
      bio: null,
      avatar_mode: "cartoon" as const,
      avatar_seed: null,
      avatar_config: null,
      anonymity: null,
      interests: [],
    };
    this.profiles.set(patch.id, {
      ...prev,
      ...(patch.first_name !== undefined ? { first_name: patch.first_name } : {}),
      ...(patch.age !== undefined ? { age: patch.age } : {}),
      ...(patch.photo_url !== undefined ? { photo_url: patch.photo_url } : {}),
      ...(patch.gender !== undefined ? { gender: patch.gender } : {}),
      ...(patch.bio !== undefined ? { bio: patch.bio } : {}),
      ...(patch.avatar_mode !== undefined ? { avatar_mode: patch.avatar_mode } : {}),
      ...(patch.avatar_seed !== undefined ? { avatar_seed: patch.avatar_seed } : {}),
      ...(patch.avatar_config !== undefined ? { avatar_config: patch.avatar_config } : {}),
      ...(patch.anonymity !== undefined ? { anonymity: patch.anonymity } : {}),
      ...(patch.interests !== undefined ? { interests: [...patch.interests] } : {}),
    });
  }

  async syncDeviceAvatarPresence(
    deviceId: string,
    userId: string,
    patch: DeviceAvatarSyncPatch,
  ): Promise<void> {
    const dev = this.devices.get(deviceId);
    if (!dev || (dev.user_id && dev.user_id !== userId)) return;

    dev.user_id = userId;
    if (patch.anonymity !== undefined) dev.anonymity = patch.anonymity;
    if (patch.avatarSeed !== undefined) dev.avatarSeed = patch.avatarSeed;
    if (patch.avatarConfig !== undefined) {
      dev.avatarConfig = patch.avatarConfig ?? undefined;
    }
  }
}
