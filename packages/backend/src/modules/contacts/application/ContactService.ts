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
  isChatPendingUnjoined,
  isChatRecordExpired,
  resolveChatSlot,
} from "../../chats";
import type { NotificationService } from "../../notifications";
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
  now?: () => number;
  generateShortId?: (len?: number) => string;
}

export class ContactService {
  private readonly repo: ContactRepository;
  private readonly notifications: NotificationService;
  private readonly now: () => number;
  private readonly generateShortId: (len?: number) => string;

  constructor(deps: ContactServiceDeps) {
    this.repo = deps.repo;
    this.notifications = deps.notifications;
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
      const isLocationPinned = qr.lat != null && qr.lng != null && qr.radius_m != null;

      let existingChatId: string | null = null;
      if (actor.anonToken || actor.deviceId || actor.userId) {
        const chats = await this.repo.findChatsByQrCodeId(qr.id);
        for (const chat of chats) {
          if (isChatRecordExpired(chat, nowMs)) continue;
          if (resolveChatSlot(chat, actor) !== null) {
            existingChatId = chat.id;
            break;
          }
        }
      }

      // Privacy invariant: never reveal body or doodle of a location-pinned note to non-owners before GPS unlock
      return {
        kind,
        message: mine || !isLocationPinned ? qr.message : null,
        label: normalizeNoteLabel(qr.label) ?? null,
        doodleHex: mine || !isLocationPinned ? (qr.doodle_hex ?? null) : null,
        expiresAt: qr.expires_at ?? null,
        mine,
        locationLocked: !mine && isLocationPinned,
        radiusM: isLocationPinned ? qr.radius_m : null,
        locationLabel: isLocationPinned ? (qr.location_label ?? null) : null,
        displayName: null,
        shortId: qr.short_id,
        existingChatId,
        requestPending: false,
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
      void this.notifications
        .notifyContactAccepted({
          requestId: reverseReq.id,
          chatId,
          targetDeviceId,
          targetUserId: qr.owner_id,
          actorDeviceId: actor.deviceId,
          actorUserId: actor.userId,
          sendPush: false,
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

    void this.notifications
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

    void this.notifications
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

    const keepA = slot === "a" ? input.keep : Boolean(chat.keep_a);
    const keepB = slot === "b" ? input.keep : Boolean(chat.keep_b);
    const promote = keepA && keepB;

    await this.repo.updateChatKeep(chat.id, {
      keep_a: keepA,
      keep_b: keepB,
      promoteToContact: promote,
      lastActivityIso: promote ? new Date(nowMs).toISOString() : undefined,
    });

    const nextKind = (promote ? "contact" : (chat.kind ?? "note")) as "note" | "contact";
    const targetDeviceId = slot === "a" ? chat.device_b : chat.device_a;
    const targetUserId = slot === "a" ? chat.participant_b_id : chat.participant_a_id;

    void this.notifications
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
      my_keep: input.keep,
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

    const userIds = Array.from(
      new Set(activeRows.map((r) => r.from_user).filter((v): v is string => Boolean(v))),
    );
    const deviceIds = Array.from(
      new Set(activeRows.map((r) => r.from_device).filter((v): v is string => Boolean(v))),
    );

    const [profileMap, deviceMetaMap] = await Promise.all([
      this.repo.findProfilesByIds(userIds),
      this.repo.findDevicePresenceByIds(deviceIds),
    ]);

    return {
      requests: activeRows.map((r) => {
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

    await this.repo.cleanupChat({
      chatId: chat.id,
      qrCodeId: chat.qr_code_id,
      wasPendingUnjoined: isChatPendingUnjoined(chat),
    });

    void this.notifications
      .notifyChatRemoved({
        chatId: chat.id,
        deviceIds: [chat.device_a, chat.device_b],
        userIds: [chat.participant_a_id, chat.participant_b_id],
        actorDeviceId: actor.deviceId,
        actorUserId: actor.userId,
      })
      .catch(() => {});

    return { ok: true };
  }
}
