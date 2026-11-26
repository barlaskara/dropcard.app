import type {
  ProfileGetOutput,
  ProfileUpdateInput,
  ProfileUpdateOutput,
} from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import type { ProfileRepository, ProfileUpsertPatch } from "../ports/ProfileRepository";

export interface ProfileServiceDeps {
  repo: ProfileRepository;
}

export class ProfileService {
  private readonly repo: ProfileRepository;

  constructor(deps: ProfileServiceDeps) {
    this.repo = deps.repo;
  }

  async get(userId: string): Promise<ProfileGetOutput> {
    const [row, account] = await Promise.all([
      this.repo.findProfileByUserId(userId),
      this.repo.getAccountContext(userId),
    ]);

    return {
      id: userId,
      first_name: row?.first_name ?? null,
      age: row?.age ?? null,
      photo_url: row?.photo_url ?? null,
      gender: row?.gender ?? null,
      bio: row?.bio ?? null,
      cartoon_url: row?.cartoon_url ?? null,
      interests: Array.isArray(row?.interests) ? row.interests : [],
      avatar_mode: row?.avatar_mode === "photo" && row?.photo_url ? "photo" : "cartoon",
      avatar_config: account.avatarConfig ?? null,
      anonymity: account.anonymity ?? 0.2,
      balance: account.balance,
      location: account.location,
      radiusKm: account.radiusKm,
      joinedSpaceIds: account.joinedSpaceIds,
      activeSpaceIds: account.activeSpaceIds,
      filters: account.filters,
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
    if (input.interests !== undefined) patch.interests = input.interests;

    const hasProfileFields = Object.keys(patch).length > 1;
    if (hasProfileFields) {
      await this.repo.upsertProfile(patch);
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
