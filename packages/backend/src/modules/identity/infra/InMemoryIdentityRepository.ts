import type {
  DeviceChallengeRecord,
  DeviceRecord,
} from "../domain/IdentityPolicy";
import type {
  DeletedChatTarget,
  DeviceCryptoPort,
  IdentityRepository,
} from "../ports/IdentityPorts";

export class InMemoryDeviceCryptoAdapter implements DeviceCryptoPort {
  public validSignatures = true;

  async verifySessionToken(token: string | null | undefined): Promise<string | null> {
    if (!token || !token.startsWith("sess:")) return null;
    return token.slice("sess:".length) || null;
  }

  async mintSessionToken(deviceId: string): Promise<string> {
    return `sess:${deviceId}`;
  }

  async verifySignature(
    _publicKeyJwk: Record<string, unknown>,
    _message: string,
    _signatureB64Url: string,
  ): Promise<boolean> {
    return this.validSignatures;
  }
}

export class InMemoryIdentityRepository implements IdentityRepository {
  readonly devices = new Map<string, DeviceRecord>();
  readonly challenges = new Map<string, DeviceChallengeRecord>();
  readonly migratedCalls: Array<{
    userId: string;
    targetDeviceId: string;
    sourceDeviceIds: string[];
  }> = [];
  readonly reconciledCalls: Array<{
    userId: string;
    targetDeviceId: string;
    deviceIds: string[];
  }> = [];
  readonly detachedDeviceIds: string[] = [];
  readonly deletedAccounts: string[] = [];
  readonly userLastActive = new Map<string, string>();
  private seq = 1;

  seedDevice(dev: DeviceRecord): void {
    this.devices.set(dev.id, dev);
  }

  async findDeviceById(deviceId: string): Promise<DeviceRecord | null> {
    return this.devices.get(deviceId) ?? null;
  }

  async touchUserLastActive(userId: string, nowIso: string): Promise<void> {
    this.userLastActive.set(userId, nowIso);
  }

  async touchDeviceLastSeen(
    deviceId: string,
    nowIso: string,
    userId?: string | null,
  ): Promise<void> {
    const dev = this.devices.get(deviceId);
    if (dev) dev.last_seen_at = nowIso;
    const targetUserId = userId ?? dev?.user_id;
    if (targetUserId) {
      this.userLastActive.set(targetUserId, nowIso);
    }
  }

  async createDeviceAndChallenge(input: {
    publicKeyJwk: Record<string, unknown>;
    platform: string | null;
    legacyAnonToken: string;
    nonce: string;
  }): Promise<{ deviceId: string; nonce: string }> {
    const deviceId = `dev-${this.seq++}`;
    this.devices.set(deviceId, {
      id: deviceId,
      user_id: null,
      legacy_anon_token: input.legacyAnonToken,
      revoked_at: null,
      public_key_jwk: input.publicKeyJwk,
      last_seen_at: new Date().toISOString(),
    });
    await this.insertChallenge(deviceId, input.nonce);
    return { deviceId, nonce: input.nonce };
  }

  async deleteExpiredChallenges(deviceId: string, nowIso: string): Promise<void> {
    const nowMs = Date.parse(nowIso);
    for (const [nonce, ch] of this.challenges.entries()) {
      if (ch.device_id === deviceId && Date.parse(ch.expires_at) < nowMs) {
        this.challenges.delete(nonce);
      }
    }
  }

  async insertChallenge(deviceId: string, nonce: string): Promise<void> {
    this.challenges.set(nonce, {
      nonce,
      device_id: deviceId,
      expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
      used_at: null,
    });
  }

  async findChallengeByNonce(nonce: string): Promise<DeviceChallengeRecord | null> {
    return this.challenges.get(nonce) ?? null;
  }

  async consumeChallengeAtomic(nonce: string, nowIso: string): Promise<boolean> {
    const ch = this.challenges.get(nonce);
    if (!ch || ch.used_at != null) return false;
    ch.used_at = nowIso;
    return true;
  }

  async deleteChallenge(nonce: string): Promise<void> {
    this.challenges.delete(nonce);
  }

  async bindDeviceAndUnclaimedArtifacts(input: {
    userId: string;
    deviceId: string;
    anonToken: string | null;
    nowIso: string;
  }): Promise<void> {
    const dev = this.devices.get(input.deviceId);
    if (dev) {
      dev.user_id = input.userId;
      dev.last_seen_at = input.nowIso;
    }
    this.userLastActive.set(input.userId, input.nowIso);
  }

  async listUserDevices(
    userId: string,
  ): Promise<Array<{ id: string; last_seen_at: string | null }>> {
    return Array.from(this.devices.values())
      .filter((d) => d.user_id === userId)
      .sort(
        (a, b) =>
          Date.parse(b.last_seen_at ?? "1970-01-01") -
          Date.parse(a.last_seen_at ?? "1970-01-01"),
      )
      .map((d) => ({ id: d.id, last_seen_at: d.last_seen_at ?? null }));
  }

  async migrateDevicesIntoTarget(input: {
    userId: string;
    targetDeviceId: string;
    sourceDeviceIds: string[];
  }): Promise<number> {
    this.migratedCalls.push(input);
    for (const id of input.sourceDeviceIds) {
      this.devices.delete(id);
    }
    return input.sourceDeviceIds.length;
  }

  async reconcileContactQrsForUser(input: {
    userId: string;
    targetDeviceId: string;
    deviceIds: string[];
  }): Promise<void> {
    this.reconciledCalls.push(input);
  }

  async detachBrowserDevicePushAndCheckins(deviceId: string): Promise<void> {
    this.detachedDeviceIds.push(deviceId);
  }

  async findOtherActiveUserDevice(
    userId: string,
    excludeDeviceId: string,
  ): Promise<string | null> {
    const others = await this.listUserDevices(userId);
    const match = others.find((d) => d.id !== excludeDeviceId);
    return match?.id ?? null;
  }

  async deleteAnonymousDeviceArtifacts(input: {
    verifiedDeviceId: string | null;
    anonTokensToCheck: string[];
  }): Promise<{
    deletedChatTargets: DeletedChatTarget[];
    deletedChats: number;
    deletedNotes: number;
    deletedSpaces: number;
  }> {
    if (input.verifiedDeviceId) {
      const dev = this.devices.get(input.verifiedDeviceId);
      if (dev && dev.user_id === null) {
        this.devices.delete(input.verifiedDeviceId);
      }
    }
    return {
      deletedChatTargets: [],
      deletedChats: 0,
      deletedNotes: 0,
      deletedSpaces: 0,
    };
  }

  readonly deletedChatTargets: DeletedChatTarget[] = [];

  async deleteAccountAndArtifacts(input: {
    userId: string;
    activeDeviceId: string | null;
    fallbackAnonToken: string | null;
  }): Promise<{
    ownedDeviceIds: string[];
    deletedChatTargets: DeletedChatTarget[];
    deletedChats: number;
    deletedSpaces: number;
    deletedNotes: number;
    deletedDevices: number;
  }> {
    const ownedDeviceIds = Array.from(this.devices.values())
      .filter((d) => d.user_id === input.userId || d.id === input.activeDeviceId)
      .map((d) => d.id);
    for (const id of ownedDeviceIds) {
      this.devices.delete(id);
    }
    this.deletedAccounts.push(input.userId);
    return {
      ownedDeviceIds,
      deletedChatTargets: [...this.deletedChatTargets],
      deletedChats: 0,
      deletedSpaces: 0,
      deletedNotes: 0,
      deletedDevices: ownedDeviceIds.length,
    };
  }
}
