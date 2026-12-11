import {
  normalizeNoteLabel,
  type ContactKeepInput,
  type ContactKeepOutput,
  type ContactListRequestsOutput,
  type ContactMyCodeOutput,
  type ContactRemoveInput,
  type ContactRemoveOutput,
  type ContactRequestInput,
  type ContactRequestOutput,
  type ContactResolveInput,
  type ContactResolveOutput,
  type ContactRespondInput,
  type ContactRespondOutput,
} from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import {
  ConflictError,
  ExpiredError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../../../kernel/errors";
import {
  hasPeerLeft,
  hasSlotLeft,
  isChatPendingUnjoined,
  isChatRecordExpired,
  resolveChatSlot,
  shouldDeleteNoteQrOnLeave,
  shouldHardDeleteOnLeave,
} from "../../chats";
import type { NotificationService } from "../../notifications";
import type { SafetyService } from "../../safety";
import {
  buildShortIdVariants,
  CONTACT_CODE_LENGTH,
  FAR_FUTURE_ISO,
  isContactQrOwner,
  isNoteQrOwner,
  isRequestRecipient,
  isRequestStale,
  makeShortId,
} from "../domain/ContactPolicy";
import type { ContactRepository } from "../ports/ContactRepository";

export interface ContactServiceDeps {
  repo: ContactRepository;
  notifications: NotificationService;
  safety?: SafetyService;
  now?: () => number;
  generateShortId?: (len?: number) => string;
}

export class ContactService {
  private readonly repo: ContactRepository;
  private readonly notifications: NotificationService;
  private readonly safety?: SafetyService;
  private readonly now: () => number;
  private readonly generateShortId: (len?: number) => string;

  constructor(deps: ContactServiceDeps) {
    this.repo = deps.repo;
    this.notifications = deps.notifications;
    this.safety = deps.safety;
    this.now = deps.now ?? (() => Date.now());
    this.generateShortId = deps.generateShortId ?? ((len) => makeShortId(len));
  }

  async getOrCreateMyCode(actor: ActorIdentity): Promise<ContactMyCodeOutput> {
    if (!actor.deviceId) {
      throw new ValidationError("This device isn't set up yet.");
    }

    if (actor.userId) {
      const userCode = await this.repo.findContactQrByUser(actor.userId);
      if (userCode) return { shortId: userCode.short_id };
    }

    const existing = await this.repo.findContactQrByDevice(actor.deviceId);
    if (existing) {
      if (actor.userId && existing.owner_id == null) {
        await this.repo.bindContactQrOwner(existing.id, actor.userId);
      }
      if (!existing.owner_id || existing.owner_id === actor.userId) {
        return { shortId: existing.short_id };
      }
    }

    let shortId = this.generateShortId(CONTACT_CODE_LENGTH);
    for (let i = 0; i < 5; i++) {
      if (!(await this.repo.shortIdExists(shortId))) break;
      shortId = this.generateShortId(CONTACT_CODE_LENGTH);
    }

    const created = await this.repo.createContactQr({
      short_id: shortId,
      owner_device_id: actor.deviceId,
      owner_anon_token: actor.anonToken,
      owner_id: actor.userId,
      expires_at: FAR_FUTURE_ISO,
    });

    return { shortId: created.short_id };
  }

  async resolve(actor: ActorIdentity, input: ContactResolveInput): Promise<ContactResolveOutput> {
    const variants = buildShortIdVariants(input.shortId);
    const qr = await this.repo.findQrByShortIdVariants(variants);
    if (!qr) {
      throw new NotFoundError("That code doesn't exist any more.");
    }

    const nowMs = this.now();
    const kind = (qr.kind ?? "note") as "note" | "contact";

    if (kind === "note") {
      if (qr.expires_at && Date.parse(qr.expires_at) <= nowMs) {
        await this.repo.cleanupExpiredNote(qr.id);
        throw new NotFoundError("That code doesn't exist any more.");
      }

      const mine = isNoteQrOwner(qr, actor);
      if (
        !mine &&
        this.safety &&
        (await this.safety.isBlockedBetween({
          actor,
          peerUserId: qr.owner_id,
          peerDeviceId: qr.owner_device_id,
        }))
      ) {
        throw new NotFoundError("That code doesn't exist any more.");
      }

      const isLocationPinned = qr.lat != null && qr.lng != null && qr.radius_m != null;

      const chats = await this.repo.findChatsByQrCodeId(qr.id);
      const activeChats = chats.filter((c) => !isChatRecordExpired(c, nowMs));

      let existingChatId: string | null = null;
      if (actor.anonToken || actor.deviceId || actor.userId) {
        for (const chat of activeChats) {
          const slot = resolveChatSlot(chat, actor);
          if (slot !== null && !hasSlotLeft(chat, slot)) {
            existingChatId = chat.id;
            break;
          }
        }
      }

      const locked = Boolean(qr.locked);
      const claimLimit = qr.claim_limit ?? 1;
      const claimsUsed = qr.claims_used ?? 0;
      const hasPending = activeChats.some((c) => isChatPendingUnjoined(c));
      const claimLimitReached =
        claimsUsed >= claimLimit || (!hasPending && activeChats.length >= claimLimit);
      const unavailableToActor = (locked || claimLimitReached) && !mine && !existingChatId;
      const canRevealContent =
        mine || Boolean(existingChatId) || (!unavailableToActor && !isLocationPinned);

      // Privacy invariant: never reveal body or doodle of a location-pinned or unavailable note to non-participants
      return {
        kind,
        message: canRevealContent ? qr.message : null,
        label: normalizeNoteLabel(qr.label) ?? null,
        doodleHex: canRevealContent ? (qr.doodle_hex ?? null) : null,
        expiresAt: qr.expires_at ?? null,
        mine,
        locationLocked: !mine && !existingChatId && !unavailableToActor && isLocationPinned,
        radiusM: isLocationPinned ? qr.radius_m : null,
        locationLabel: isLocationPinned ? (qr.location_label ?? null) : null,
        displayName: null,
        shortId: qr.short_id,
        existingChatId,
        requestPending: false,
        claimLimitReached,
        locked,
        claimLimit,
        claimsUsed: claimLimitReached ? Math.max(claimsUsed, claimLimit) : claimsUsed,
      };
    }

    const mine = isContactQrOwner(qr, actor);
    const displayName = qr.owner_id ? await this.repo.findProfileFirstName(qr.owner_id) : null;

    let existingChatId: string | null = null;
    let requestPending = false;

    if (!mine && (actor.deviceId || actor.userId) && (qr.owner_device_id || qr.owner_id)) {
      existingChatId = await this.repo.findExistingContactChat(actor.deviceId, qr.owner_device_id, {
        userX: actor.userId,
        userY: qr.owner_id,
      });

      if (!existingChatId) {
        if (actor.userId && qr.owner_id) {
          const pendingByUser = await this.repo.findPendingRequest({
            fromUser: actor.userId,
            toUser: qr.owner_id,
          });
          requestPending = Boolean(pendingByUser);
        }
        if (!requestPending && actor.deviceId && qr.owner_device_id) {
          const pendingByDevice = await this.repo.findPendingRequest({
            fromDevice: actor.deviceId,
            toDevice: qr.owner_device_id,
          });
          requestPending = Boolean(pendingByDevice);
        }
      }
    }

    return {
      kind,
      message: null,
      label: null,
      doodleHex: null,
      expiresAt: null,
      mine,
      locationLocked: false,
      radiusM: null,
      locationLabel: null,
      displayName,
      shortId: qr.short_id,
      existingChatId,
      requestPending,
      claimLimitReached: false,
      locked: false,
      claimLimit: null,
      claimsUsed: null,
    };
  }

  async sendRequest(
    actor: ActorIdentity,
    input: ContactRequestInput,
  ): Promise<ContactRequestOutput> {
    if (!actor.deviceId) {
      throw new ValidationError("This device isn't set up yet.");
    }

    const variants = buildShortIdVariants(input.shortId);
    const qr = await this.repo.findQrByShortIdVariants(variants, "contact");

    let targetDeviceId = qr?.owner_device_id ?? null;
    if (qr && !targetDeviceId && qr.owner_id) {
      targetDeviceId = await this.repo.findLatestDeviceForUser(qr.owner_id);
    }

    if (!qr || (!targetDeviceId && !qr.owner_id)) {
      throw new NotFoundError("That personal code is no longer active.");
    }

    if (
      targetDeviceId === actor.deviceId ||
      (actor.userId != null && qr.owner_id === actor.userId)
    ) {
      throw new ValidationError("That's your own code.");
    }

    if (!targetDeviceId) {
      throw new NotFoundError("That personal code is no longer active.");
    }

    if (
      this.safety &&
      (await this.safety.isBlockedBetween({
        actor,
        peerUserId: qr.owner_id,
        peerDeviceId: targetDeviceId,
      }))
    ) {
      throw new ForbiddenError("You cannot send a connect request to this person.", {
        code: "BLOCKED",
      });
    }

    const existingChat = await this.repo.findExistingContactChat(actor.deviceId, targetDeviceId, {
      userX: actor.userId,
      userY: qr.owner_id,
    });
    if (existingChat) {
      return { status: "connected", chatId: existingChat };
    }

    let reverseReq: { id: string } | null = null;
    if (actor.userId && qr.owner_id) {
      reverseReq = await this.repo.findPendingRequest({
        fromUser: qr.owner_id,
        toUser: actor.userId,
      });
    }
    if (!reverseReq) {
      reverseReq = await this.repo.findPendingRequest({
        fromDevice: targetDeviceId,
        toDevice: actor.deviceId,
      });
    }

    if (reverseReq) {
      const chatId = await this.repo.acceptRequest(reverseReq.id, {
        accepterDeviceId: actor.deviceId,
      });
      await this.notifications
        .notifyContactAccepted({
          requestId: reverseReq.id,
          chatId,
          targetDeviceId,
          targetUserId: qr.owner_id,
          actorDeviceId: actor.deviceId,
          actorUserId: actor.userId,
          sendPush: true,
        })
        .catch(() => {});
      return { status: "connected", chatId };
    }

    if (actor.userId && qr.owner_id) {
      const minePendingByUser = await this.repo.findPendingRequest({
        fromUser: actor.userId,
        toUser: qr.owner_id,
      });
      if (minePendingByUser) {
        return { status: "pending", chatId: null };
      }
    }

    const minePendingByDevice = await this.repo.findPendingRequest({
      fromDevice: actor.deviceId,
      toDevice: targetDeviceId,
    });
    if (minePendingByDevice) {
      return { status: "pending", chatId: null };
    }

    const created = await this.repo.createContactRequest({
      from_device: actor.deviceId,
      to_device: targetDeviceId,
      from_user: actor.userId,
      to_user: qr.owner_id,
    });

    await this.notifications
      .notifyContactRequest({
        requestId: created.id,
        targetDeviceId,
        targetUserId: qr.owner_id,
        actorDeviceId: actor.deviceId,
        actorUserId: actor.userId,
      })
      .catch(() => {});

    return { status: "pending", chatId: null };
  }

  async respond(actor: ActorIdentity, input: ContactRespondInput): Promise<ContactRespondOutput> {
    const req = await this.repo.findRequestById(input.requestId);
    if (!req || !isRequestRecipient(req, actor)) {
      throw new NotFoundError("Request not found.");
    }
    if (req.status !== "pending") {
      throw new ConflictError("That request was already handled.");
    }

    if (!input.accept) {
      await this.repo.updateRequestStatus(req.id, "ignored");
      return { status: "ignored", chatId: null };
    }

    const chatId = await this.repo.acceptRequest(req.id, {
      accepterDeviceId: actor.deviceId,
    });

    await this.notifications
      .notifyContactAccepted({
        requestId: req.id,
        chatId,
        targetDeviceId: req.from_device,
        targetUserId: req.from_user,
        actorDeviceId: actor.deviceId,
        actorUserId: actor.userId,
        sendPush: true,
      })
      .catch(() => {});

    return { status: "connected", chatId };
  }

  async setKeep(actor: ActorIdentity, input: ContactKeepInput): Promise<ContactKeepOutput> {
    const chat = await this.repo.findChatById(input.chatId);
    if (!chat) {
      throw new NotFoundError("Chat not found.");
    }

    const nowMs = this.now();
    if (isChatRecordExpired(chat, nowMs)) {
      await this.repo.cleanupChat({
        chatId: chat.id,
        qrCodeId: chat.qr_code_id,
        wasPendingUnjoined: isChatPendingUnjoined(chat),
        pruneExpiredDevices: true,
      });
      throw new ExpiredError("Chat expired.");
    }

    const slot = resolveChatSlot(chat, actor);
    if (!slot) {
      throw new ForbiddenError("You don't have access to this chat.");
    }
    if (hasSlotLeft(chat, slot)) {
      throw new NotFoundError("Chat not found.");
    }
    if (hasPeerLeft(chat, slot)) {
      throw new ForbiddenError("The other person has left this conversation.", {
        code: "PEER_LEFT",
      });
    }

    if (input.keep && !actor.userId) {
      throw new ForbiddenError(
        "Verify an email or Passkey to keep this conversation permanently.",
        {
          code: "STEP_UP_VERIFICATION_REQUIRED",
          chatId: chat.id,
        },
      );
    }

    const updated = await this.repo.updateChatKeep(chat.id, {
      slot,
      keep: input.keep,
      nowIso: new Date(nowMs).toISOString(),
    });

    const keepA = updated.keep_a;
    const keepB = updated.keep_b;
    const promote = keepA && keepB;
    const nextKind = updated.kind;
    const targetDeviceId = slot === "a" ? chat.device_b : chat.device_a;
    const targetUserId = slot === "a" ? chat.participant_b_id : chat.participant_a_id;

    await this.notifications
      .notifyChatKeep({
        chatId: chat.id,
        nextKind,
        keepA,
        keepB,
        actorSlot: slot,
        promoted: promote,
        keepRequested: input.keep,
        targetDeviceId,
        targetUserId,
        actorDeviceId: actor.deviceId,
        actorUserId: actor.userId,
      })
      .catch(() => {});

    return {
      my_keep: slot === "a" ? keepA : keepB,
      their_keep: slot === "a" ? keepB : keepA,
      kind: nextKind,
    };
  }

  async listRequests(actor: ActorIdentity): Promise<ContactListRequestsOutput> {
    const rows = await this.repo.findIncomingPendingRequests(actor);
    if (rows.length === 0) return { requests: [] };

    const nowMs = this.now();
    const staleRows: typeof rows = [];
    const activeRows: typeof rows = [];

    for (const row of rows) {
      if (isRequestStale(row.created_at, nowMs)) {
        staleRows.push(row);
      } else {
        activeRows.push(row);
      }
    }

    if (staleRows.length > 0) {
      void this.repo.deleteStaleRequests(staleRows).catch(() => {});
    }

    if (activeRows.length === 0) return { requests: [] };

    const blockedPeers = this.safety
      ? await this.safety.getBlockedPeers(actor)
      : { userIds: [], deviceIds: [] };
    const blockedUserSet = new Set(blockedPeers.userIds);
    const blockedDeviceSet = new Set(blockedPeers.deviceIds);
    const visibleRows = activeRows.filter(
      (r) =>
        !(r.from_user && blockedUserSet.has(r.from_user)) &&
        !(r.from_device && blockedDeviceSet.has(r.from_device)),
    );
    if (visibleRows.length === 0) return { requests: [] };

    const userIds = Array.from(
      new Set(visibleRows.map((r) => r.from_user).filter((v): v is string => Boolean(v))),
    );
    const deviceIds = Array.from(
      new Set(visibleRows.map((r) => r.from_device).filter((v): v is string => Boolean(v))),
    );

    const [profileMap, deviceMetaMap] = await Promise.all([
      this.repo.findProfilesByIds(userIds),
      this.repo.findDevicePresenceByIds(deviceIds),
    ]);

    return {
      requests: visibleRows.map((r) => {
        const prof = r.from_user ? profileMap.get(r.from_user) : undefined;
        const meta = r.from_device ? deviceMetaMap.get(r.from_device) : undefined;
        const dmEntry = meta?.dmNotes?.[r.id];
        return {
          id: r.id,
          created_at: r.created_at,
          display_name: prof?.first_name ?? meta?.displayHint ?? null,
          age: prof?.age ?? null,
          gender: prof?.gender ?? null,
          avatar_mode: prof?.avatar_mode ?? "cartoon",
          photo_url: prof?.avatar_mode === "photo" ? (prof.photo_url ?? null) : null,
          avatar_config: meta?.avatarConfig ?? null,
          avatar_seed: meta?.avatarSeed ?? r.from_device ?? r.id,
          anonymity: meta?.anonymity ?? 0.2,
          note: dmEntry?.note ?? null,
          space_name: dmEntry?.spaceName ?? null,
          kind: dmEntry?.note ? "dm" : "contact",
        };
      }),
    };
  }

  async removeChat(actor: ActorIdentity, input: ContactRemoveInput): Promise<ContactRemoveOutput> {
    const chat = await this.repo.findChatById(input.chatId);
    if (!chat) return { ok: true };

    const slot = resolveChatSlot(chat, actor);
    if (!slot) {
      throw new ForbiddenError("You don't have access to this chat.");
    }
    if (hasSlotLeft(chat, slot)) {
      return { ok: true };
    }

    const selfDeviceId = slot === "a" ? chat.device_a : chat.device_b;
    const selfUserId = slot === "a" ? chat.participant_a_id : chat.participant_b_id;
    const peerDeviceId = slot === "a" ? chat.device_b : chat.device_a;
    const peerUserId = slot === "a" ? chat.participant_b_id : chat.participant_a_id;
    const shouldRemoveQr = Boolean(
      chat.qr_code_id &&
        shouldDeleteNoteQrOnLeave({
          slot,
          claimLimit: chat.qr_codes?.claim_limit,
          claimsUsed: chat.qr_codes?.claims_used,
          isPendingUnjoined: isChatPendingUnjoined(chat),
        }),
    );

    if (shouldHardDeleteOnLeave(chat, slot)) {
      await this.repo.cleanupChat({
        chatId: chat.id,
        qrCodeId: chat.qr_code_id,
        wasPendingUnjoined: isChatPendingUnjoined(chat),
        forceDeleteQr: shouldRemoveQr,
      });

      await this.notifications
        .notifyChatRemoved({
          chatId: chat.id,
          deviceIds: [selfDeviceId],
          userIds: [selfUserId],
          actorDeviceId: actor.deviceId,
          actorUserId: actor.userId,
        })
        .catch(() => {});

      return { ok: true };
    }

    await this.repo.markChatSlotLeft(chat.id, slot, new Date(this.now()).toISOString());
    if (shouldRemoveQr && chat.qr_code_id) {
      await this.repo.deleteNoteQr(chat.qr_code_id).catch(() => {});
    }

    await Promise.allSettled([
      this.notifications.notifyChatRemoved({
        chatId: chat.id,
        deviceIds: [selfDeviceId],
        userIds: [selfUserId],
        actorDeviceId: actor.deviceId,
        actorUserId: actor.userId,
      }),
      this.notifications.notifyPeerLeft({
        chatId: chat.id,
        targetDeviceId: peerDeviceId,
        targetUserId: peerUserId,
        actorDeviceId: actor.deviceId,
        actorUserId: actor.userId,
      }),
    ]);

    return { ok: true };
  }
}
