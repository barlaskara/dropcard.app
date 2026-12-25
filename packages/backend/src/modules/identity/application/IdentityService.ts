import type {
  AccountDeleteOutput,
  DeviceBindOutput,
  DeviceChallengeInput,
  DeviceChallengeOutput,
  DeviceDeleteOutput,
  DeviceLogoutOutput,
  DeviceRegisterInput,
  DeviceRegisterOutput,
  DeviceVerifyInput,
} from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from "../../../kernel/errors";
import {
  renderAccountDeletedEmail,
  resolveManagedEmailTemplate,
  type EmailSenderPort,
  type EmailTemplateOverrideProvider,
} from "../../../kernel/email";
import type { NotificationService } from "../../notifications";
import { evaluateDeviceAccess, selectDevicesToRetire } from "../domain/IdentityPolicy";
import type { DeviceCryptoPort, IdentityRepository } from "../ports/IdentityPorts";

export interface IdentityServiceDeps {
  repo: IdentityRepository;
  crypto: DeviceCryptoPort;
  notifications: NotificationService;
  emailSender?: EmailSenderPort;
  emailTemplateStore?: EmailTemplateOverrideProvider;
  appUrl?: string;
  now?: () => number;
  onBackgroundCleanup?: () => void;
}

export class IdentityService {
  private readonly repo: IdentityRepository;
  private readonly crypto: DeviceCryptoPort;
  private readonly notifications: NotificationService;
  private readonly emailSender?: EmailSenderPort;
  private readonly emailTemplateStore?: EmailTemplateOverrideProvider;
  private readonly appUrl: string;
  private readonly now: () => number;
  private readonly onBackgroundCleanup?: () => void;

  constructor(deps: IdentityServiceDeps) {
    this.repo = deps.repo;
    this.crypto = deps.crypto;
    this.notifications = deps.notifications;
    this.emailSender = deps.emailSender;
    this.emailTemplateStore = deps.emailTemplateStore;
    this.appUrl = deps.appUrl ?? "https://dropnote.ch";
    this.now = deps.now ?? (() => Date.now());
    this.onBackgroundCleanup = deps.onBackgroundCleanup;
  }

  async resolve(input: {
    sessionToken: string | null;
    authUserId: string | null;
    hasAuthHeader: boolean;
    legacyAnonToken?: string | null;
  }): Promise<ActorIdentity> {
    const cookieDeviceId = await this.crypto.verifySessionToken(input.sessionToken);
    const nowIso = new Date(this.now()).toISOString();
    if (!cookieDeviceId) {
      if (input.authUserId) {
        void this.repo.touchUserLastActive?.(input.authUserId, nowIso).catch(() => {});
      }
      return {
        deviceId: null,
        userId: input.authUserId,
        anonToken: input.legacyAnonToken ?? null,
        requiresRotation: false,
        deviceMismatch: false,
      };
    }

    const device = await this.repo.findDeviceById(cookieDeviceId);
    const access = evaluateDeviceAccess(
      device,
      input.authUserId,
      input.hasAuthHeader,
      input.legacyAnonToken,
    );

    if (access.deviceId) {
      void this.repo
        .touchDeviceLastSeen(access.deviceId, nowIso, access.userId)
        .catch(() => {});
    } else if (access.userId) {
      void this.repo.touchUserLastActive?.(access.userId, nowIso).catch(() => {});
    }

    return access;
  }

  async require(input: {
    sessionToken: string | null;
    authUserId: string | null;
    hasAuthHeader: boolean;
    legacyAnonToken?: string | null;
  }): Promise<ActorIdentity & { anonToken: string }> {
    const identity = await this.resolve(input);
    if (identity.requiresRotation) {
      throw new ConflictError(
        "Your device session needs to refresh. Reload or sign in again.",
        { requiresRotation: true, clearCookie: true },
      );
    }
    if (identity.deviceMismatch) {
      throw new UnauthorizedError("Your session has expired. Please sign in again.");
    }
    if (!identity.anonToken) {
      throw new ValidationError("Device session not ready. Reload the page and try again.");
    }
    return { ...identity, anonToken: identity.anonToken };
  }

  async register(_input: DeviceRegisterInput): Promise<DeviceRegisterOutput> {
    const legacyAnonToken = `${crypto.randomUUID()}.${crypto.randomUUID()}`;
    const nonce = `${crypto.randomUUID()}${crypto.randomUUID()}`;

    return await this.repo.createDeviceAndChallenge({
      publicKeyJwk: _input.publicKeyJwk,
      platform: _input.platform ?? null,
      legacyAnonToken,
      nonce,
    });
  }

  async challenge(input: DeviceChallengeInput): Promise<DeviceChallengeOutput> {
    this.onBackgroundCleanup?.();

    const device = await this.repo.findDeviceById(input.deviceId);
    if (!device || device.revoked_at) {
      return { nonce: null, unknown: true };
    }

    await this.repo.deleteExpiredChallenges(device.id, new Date(this.now()).toISOString());
    const nonce = `${crypto.randomUUID()}${crypto.randomUUID()}`;
    await this.repo.insertChallenge(device.id, nonce);
    return { nonce, unknown: false };
  }

  async verify(input: DeviceVerifyInput & { authUserId?: string | null }): Promise<{
    deviceId: string;
    userId: string | null;
    sessionToken: string;
  }> {
    const challenge = await this.repo.findChallengeByNonce(input.nonce);
    const nowMs = this.now();

    if (
      !challenge ||
      challenge.used_at ||
      challenge.device_id !== input.deviceId ||
      new Date(challenge.expires_at).getTime() < nowMs
    ) {
      if (challenge && new Date(challenge.expires_at).getTime() < nowMs) {
        await this.repo.deleteChallenge(input.nonce);
      }
      throw new ValidationError("Challenge expired. Try again.");
    }

    const consumed = await this.repo.consumeChallengeAtomic(
      input.nonce,
      new Date(nowMs).toISOString(),
    );
    if (!consumed) {
      throw new ValidationError("Challenge already used. Try again.");
    }

    const device = await this.repo.findDeviceById(input.deviceId);
    if (!device || device.revoked_at || !device.public_key_jwk) {
      throw new ForbiddenError("This device is no longer trusted.");
    }

    if (device.user_id != null && device.user_id !== (input.authUserId ?? null)) {
      throw new ForbiddenError(
        "This device belongs to a signed-in account. Please sign in or rotate device.",
      );
    }

    const ok = await this.crypto.verifySignature(
      device.public_key_jwk,
      `${input.deviceId}.${input.nonce}`,
      input.signature,
    );
    if (!ok) {
      throw new ForbiddenError("Device signature rejected.");
    }

    const sessionToken = await this.crypto.mintSessionToken(device.id);
    const verifiedUserId =
      device.user_id && device.user_id === input.authUserId ? device.user_id : null;
    await this.repo.touchDeviceLastSeen(device.id, new Date(nowMs).toISOString(), verifiedUserId);

    return {
      deviceId: device.id,
      userId: verifiedUserId,
      sessionToken,
    };
  }

  async bindDeviceToAccount(input: {
    userId: string;
    identity: ActorIdentity;
  }): Promise<DeviceBindOutput> {
    if (input.identity.deviceMismatch || input.identity.requiresRotation) {
      throw new ConflictError(
        "This browser device belongs to another session. Refreshing device identity…",
        { requiresRotation: true, clearCookie: true },
      );
    }

    const deviceId = input.identity.deviceId;
    if (!deviceId) {
      throw new ConflictError("Device session isn't ready yet. Refreshing device identity…", {
        requiresRotation: true,
      });
    }

    const currentDevice = await this.repo.findDeviceById(deviceId);
    if (!currentDevice) {
      throw new ConflictError("Device session expired. Refreshing device identity…", {
        requiresRotation: true,
        clearCookie: true,
      });
    }

    if (currentDevice.user_id != null && currentDevice.user_id !== input.userId) {
      throw new ConflictError("This browser device belongs to another account.", {
        requiresRotation: true,
        clearCookie: true,
      });
    }

    const nowMs = this.now();
    await this.repo.bindDeviceAndUnclaimedArtifacts({
      userId: input.userId,
      deviceId,
      anonToken: input.identity.anonToken,
      nowIso: new Date(nowMs).toISOString(),
    });

    const userDevices = await this.repo.listUserDevices(input.userId);
    const allUserDeviceIds = userDevices.map((d) => d.id);
    const { staleOrExcessIds } = selectDevicesToRetire(userDevices, deviceId, nowMs);

    let prunedDevices = 0;
    if (staleOrExcessIds.length > 0) {
      prunedDevices = await this.repo.migrateDevicesIntoTarget({
        userId: input.userId,
        targetDeviceId: deviceId,
        sourceDeviceIds: staleOrExcessIds,
      });
    } else {
      await this.repo.reconcileContactQrsForUser({
        userId: input.userId,
        targetDeviceId: deviceId,
        deviceIds: allUserDeviceIds.length > 0 ? allUserDeviceIds : [deviceId],
      });
    }

    return { ok: true, deviceId, prunedDevices };
  }

  async logoutSession(input: {
    sessionToken: string | null;
    authUserId: string | null;
  }): Promise<DeviceLogoutOutput> {
    const cookieDeviceId = await this.crypto.verifySessionToken(input.sessionToken);
    if (!cookieDeviceId) {
      return { ok: true };
    }

    const dev = await this.repo.findDeviceById(cookieDeviceId);
    if (!dev) {
      return { ok: true };
    }

    if (dev.user_id && (!input.authUserId || input.authUserId !== dev.user_id)) {
      return { ok: true };
    }

    await this.repo.detachBrowserDevicePushAndCheckins(dev.id);

    if (dev.user_id) {
      const siblingId = await this.repo.findOtherActiveUserDevice(dev.user_id, dev.id);
      if (siblingId) {
        await this.repo.migrateDevicesIntoTarget({
          userId: dev.user_id,
          targetDeviceId: siblingId,
          sourceDeviceIds: [dev.id],
        });
      }
    }

    return { ok: true };
  }

  private async notifyDeletedChats(
    targets: Array<{
      chatId: string;
      deviceIds: Array<string | null>;
      userIds: Array<string | null>;
    }>,
    actorDeviceId: string | null,
    actorUserId: string | null,
  ): Promise<void> {
    if (targets.length === 0) return;
    const nowMs = this.now();
    await Promise.allSettled(
      targets.flatMap((target) => [
        this.notifications.broadcastChatState(target.chatId, "chat_removed", {
          chatId: target.chatId,
        }),
        this.notifications.dispatchInboxAndPush({
          deviceIds: target.deviceIds,
          userIds: target.userIds,
          event: {
            id: `chat-removed-${target.chatId}-${nowMs}`,
            type: "chat_removed",
            title: "Conversation closed",
            body: "This conversation was removed.",
            url: "/chats",
            createdAt: new Date(nowMs).toISOString(),
            chatId: target.chatId,
            senderDeviceId: actorDeviceId,
            senderUserId: actorUserId,
          },
        }),
      ]),
    );
  }

  async deleteAnonymousDevice(input: {
    identity: ActorIdentity;
    fallbackAnonToken?: string | null;
  }): Promise<DeviceDeleteOutput> {
    if (input.identity.userId) {
      throw new ValidationError(
        "Signed-in accounts must use account deletion while signed in.",
      );
    }

    if (input.identity.deviceMismatch || input.identity.requiresRotation) {
      throw new ConflictError(
        "This browser device belongs to another session. Reload and try again.",
        { requiresRotation: true, clearCookie: true },
      );
    }

    let verifiedDeviceId: string | null = null;
    let verifiedAnonToken: string | null = null;

    if (input.identity.deviceId) {
      const dev = await this.repo.findDeviceById(input.identity.deviceId);
      if (dev?.user_id != null) {
        throw new ForbiddenError("This device belongs to a signed-in account. Please reload.", {
          clearCookie: true,
        });
      }
      if (dev) {
        verifiedDeviceId = dev.id;
        verifiedAnonToken = dev.legacy_anon_token ?? null;
      }
    }

    const fallbackUnboundToken =
      !verifiedAnonToken && input.fallbackAnonToken ? input.fallbackAnonToken : null;
    const anonTokensToCheck = Array.from(
      new Set([verifiedAnonToken, fallbackUnboundToken].filter((t): t is string => Boolean(t))),
    );

    const deleted = await this.repo.deleteAnonymousDeviceArtifacts({
      verifiedDeviceId,
      anonTokensToCheck,
    });

    await this.notifyDeletedChats(deleted.deletedChatTargets, verifiedDeviceId, null);

    return {
      ok: true,
      deletedChats: deleted.deletedChats,
      deletedNotes: deleted.deletedNotes,
      deletedSpaces: deleted.deletedSpaces,
    };
  }

  async deleteAccount(input: {
    userId: string;
    identity: ActorIdentity;
    fallbackAnonToken?: string | null;
  }): Promise<AccountDeleteOutput> {
    const res = await this.repo.deleteAccountAndArtifacts({
      userId: input.userId,
      activeDeviceId: input.identity.deviceId,
      fallbackAnonToken: input.fallbackAnonToken ?? null,
    });

    const nowMs = this.now();
    await Promise.allSettled([
      this.notifyDeletedChats(res.deletedChatTargets, input.identity.deviceId, input.userId),
      this.notifications.dispatchInboxAndPush({
        deviceIds: res.ownedDeviceIds.filter((id) => id !== input.identity.deviceId),
        userIds: [input.userId],
        event: {
          id: `account-deleted-${input.userId}-${nowMs}`,
          type: "account_deleted",
          title: "Account deleted",
          body: "This DropNote account was permanently deleted.",
          url: "/",
          createdAt: new Date(nowMs).toISOString(),
          senderDeviceId: input.identity.deviceId,
          senderUserId: input.userId,
        },
      }),
      ...(res.deletedEmail && this.emailSender
        ? [
            (async () => {
              const timestampIso = new Date(nowMs).toISOString();
              const rendered = await resolveManagedEmailTemplate({
                key: "account_deleted",
                variables: { timestampIso, appUrl: this.appUrl },
                templateStore: this.emailTemplateStore,
                fallback: () => renderAccountDeletedEmail({ timestampIso, appUrl: this.appUrl }),
              });
              return this.emailSender!.send({
                to: res.deletedEmail!,
                subject: rendered.subject,
                html: rendered.html,
                text: rendered.text,
                category: "account_deleted",
              });
            })(),
          ]
        : []),
    ]);

    return {
      ok: true,
      deletedChats: res.deletedChats,
      deletedSpaces: res.deletedSpaces,
      deletedNotes: res.deletedNotes,
      deletedDevices: res.deletedDevices,
    };
  }
}
