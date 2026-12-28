import type {
  ProfileGetOutput,
  ProfileUpdateInput,
  ProfileUpdateOutput,
} from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import type { ObjectStoragePort } from "../../../kernel/storage";
import type { ProfileRepository, ProfileUpsertPatch } from "../ports/ProfileRepository";

const AVATAR_PROXY_PATH_RE =
  /^\/api\/profile\/avatar\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(avatar-\d+\.(?:jpg|png|webp))$/i;

export interface ProfileServiceDeps {
  repo: ProfileRepository;
  objectStorage?: ObjectStoragePort;
}

export class ProfileService {
  private readonly repo: ProfileRepository;
  private readonly objectStorage?: ObjectStoragePort;

  constructor(deps: ProfileServiceDeps) {
    this.repo = deps.repo;
    this.objectStorage = deps.objectStorage;
  }

  async get(userId: string): Promise<ProfileGetOutput> {
    const [row, account] = await Promise.all([
      this.repo.findProfileByUserId(userId),
      this.repo.getAccountContext(userId),
    ]);

    const avatarMode = row?.avatar_mode === "photo" && row?.photo_url ? "photo" : "cartoon";
    const defaultAnonymity = avatarMode === "photo" ? 0.2 : 0;

    return {
      id: userId,
      first_name: row?.first_name ?? null,
      age: row?.age ?? null,
      photo_url: row?.photo_url ?? null,
      gender: row?.gender ?? null,
      bio: row?.bio ?? null,
      interests: Array.isArray(row?.interests) ? row.interests : [],
      avatar_mode: avatarMode,
      avatar_config: row?.avatar_config ?? account.avatarConfig ?? null,
      anonymity: row?.anonymity ?? account.anonymity ?? defaultAnonymity,
      balance: account.balance,
      location: account.location,
      radiusKm: account.radiusKm,
      joinedSpaceIds: account.joinedSpaceIds,
      activeSpaceIds: account.activeSpaceIds,
      filters: account.filters,
      email_reminders_enabled: account.emailRemindersEnabled ?? true,
      radar_enabled: account.radarEnabled ?? false,
    };
  }

  async update(
    userId: string,
    input: ProfileUpdateInput,
    actor?: Pick<ActorIdentity, "deviceId">,
  ): Promise<ProfileUpdateOutput> {
    const patch: ProfileUpsertPatch = { id: userId };

    if (input.firstName !== undefined) {
      patch.first_name = input.firstName && input.firstName.length > 0 ? input.firstName : null;
    }
    if (input.age !== undefined) patch.age = input.age;
    if (input.photoUrl !== undefined) patch.photo_url = input.photoUrl;
    if (input.gender !== undefined) patch.gender = input.gender;
    if (input.bio !== undefined) patch.bio = input.bio;
    if (input.avatarMode !== undefined) patch.avatar_mode = input.avatarMode;
    if (input.avatarSeed !== undefined) patch.avatar_seed = input.avatarSeed || null;
    if (input.avatarConfig !== undefined) patch.avatar_config = input.avatarConfig;
    if (input.anonymity !== undefined) patch.anonymity = input.anonymity;
    if (input.interests !== undefined) patch.interests = input.interests;

    const hasProfileFields = Object.keys(patch).length > 1;
    if (hasProfileFields) {
      await this.repo.upsertProfile(patch);
    }

    if (input.emailRemindersEnabled !== undefined && this.repo.updateEmailRemindersEnabled) {
      await this.repo.updateEmailRemindersEnabled(userId, input.emailRemindersEnabled);
    }

    if (input.radarEnabled !== undefined && this.repo.updateRadarEnabled) {
      await this.repo.updateRadarEnabled(userId, input.radarEnabled);
    }

    if (input.photoUrl !== undefined && this.objectStorage && this.objectStorage.isConfigured?.() !== false) {
      const match =
        typeof input.photoUrl === "string"
          ? AVATAR_PROXY_PATH_RE.exec(input.photoUrl.trim())
          : null;
      const keepKey =
        match && match[1]?.toLowerCase() === userId.toLowerCase()
          ? `${match[1]}/${match[2]}`
          : undefined;
      void this.objectStorage
        .deletePrefix(`${userId}/`, keepKey ? { excludeKey: keepKey } : undefined)
        .catch(() => {});
    }

    if (
      actor?.deviceId &&
      (input.avatarConfig !== undefined ||
        input.anonymity !== undefined ||
        input.avatarSeed !== undefined)
    ) {
      await this.repo.syncDeviceAvatarPresence(actor.deviceId, userId, {
        ...(input.avatarConfig !== undefined ? { avatarConfig: input.avatarConfig } : {}),
        ...(input.anonymity !== undefined ? { anonymity: input.anonymity } : {}),
        ...(input.avatarSeed !== undefined ? { avatarSeed: input.avatarSeed } : {}),
      });
    }

    return { ok: true };
  }
}
