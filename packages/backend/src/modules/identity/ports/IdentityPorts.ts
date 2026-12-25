import type { DeviceChallengeRecord, DeviceRecord } from "../domain/IdentityPolicy";

export interface DeviceCryptoPort {
  verifySessionToken(token: string | null | undefined): Promise<string | null>;
  mintSessionToken(deviceId: string): Promise<string>;
  verifySignature(
    publicKeyJwk: Record<string, unknown>,
    message: string,
    signatureB64Url: string,
  ): Promise<boolean>;
}

export interface DeletedChatTarget {
  chatId: string;
  deviceIds: Array<string | null>;
  userIds: Array<string | null>;
}

export interface IdentityRepository {
  findDeviceById(deviceId: string): Promise<DeviceRecord | null>;
  touchDeviceLastSeen(deviceId: string, nowIso: string, userId?: string | null): Promise<void>;
  touchUserLastActive?(userId: string, nowIso: string): Promise<void>;
  createDeviceAndChallenge(input: {
    publicKeyJwk: Record<string, unknown>;
    platform: string | null;
    legacyAnonToken: string;
    nonce: string;
  }): Promise<{ deviceId: string; nonce: string }>;
  deleteExpiredChallenges(deviceId: string, nowIso: string): Promise<void>;
  insertChallenge(deviceId: string, nonce: string): Promise<void>;
  findChallengeByNonce(nonce: string): Promise<DeviceChallengeRecord | null>;
  consumeChallengeAtomic(nonce: string, nowIso: string): Promise<boolean>;
  deleteChallenge(nonce: string): Promise<void>;
  bindDeviceAndUnclaimedArtifacts(input: {
    userId: string;
    deviceId: string;
    anonToken: string | null;
    nowIso: string;
  }): Promise<void>;
  listUserDevices(userId: string): Promise<Array<{ id: string; last_seen_at: string | null }>>;
  migrateDevicesIntoTarget(input: {
    userId: string;
    targetDeviceId: string;
    sourceDeviceIds: string[];
  }): Promise<number>;
  reconcileContactQrsForUser(input: {
    userId: string;
    targetDeviceId: string;
    deviceIds: string[];
  }): Promise<void>;
  detachBrowserDevicePushAndCheckins(deviceId: string): Promise<void>;
  findOtherActiveUserDevice(userId: string, excludeDeviceId: string): Promise<string | null>;
  deleteAnonymousDeviceArtifacts(input: {
    verifiedDeviceId: string | null;
    anonTokensToCheck: string[];
  }): Promise<{
    deletedChatTargets: DeletedChatTarget[];
    deletedChats: number;
    deletedNotes: number;
    deletedSpaces: number;
  }>;
  deleteAccountAndArtifacts(input: {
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
    deletedEmail?: string | null;
  }>;
}
