import { createHash } from "node:crypto";
import {
  DEFAULT_CHAT_RETENTION_CONFIG,
  LINK_NOT_ALLOWED_CODE,
  normalizeNoteLabel,
  toChatRetentionMs,
  validateTextNoLinks,
  type ChatArchiveInput,
  type ChatArchiveOutput,
  type ChatBatchLeaveInput,
  type ChatBatchLeaveOutput,
  type ChatDeleteMessageInput,
  type ChatDeleteMessageOutput,
  type ChatEditMessageInput,
  type ChatEditMessageOutput,
  type ChatGetInput,
  type ChatGetOutput,
  type ChatLeaveInput,
  type ChatLeaveOutput,
  type ChatListInput,
  type ChatListOutput,
  type ChatMarkReadInput,
  type ChatMarkReadOutput,
  type ChatPeerAvatarDto,
  type ChatPollInput,
  type ChatPollOutput,
  type ChatRenameInput,
  type ChatRenameOutput,
  type ChatRetentionConfig,
  type ChatSendInput,
  type ChatSendOutput,
  type ChatSummaryDto,
} from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import {
  ExpiredError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../../../kernel/errors";
import type { NotificationService } from "../../notifications";
import type { SafetyService } from "../../safety";
import {
  RECEIVER_ANON_REPLY_LIMIT,
  computeSlotArchiveState,
  countAnonReceiverReplies,
  evaluateChatRetention,
  getSlotCustomTitle,
  hasPeerAccountDeleted,
  hasPeerLeft,
  hasSlotLeft,
  isChatFrozen,
  isChatPendingUnjoined,
  isSafeFilterValue,
  normalizeOpeningMessage,
  resolveChatSlot,
  shouldDeleteNoteQrOnLeave,
  shouldHardDeleteOnLeave,
  type ChatRowRecord,
} from "../domain/ChatPolicy";
import type { ChatRepository, PeerProfileSummary } from "../ports/ChatRepository";

export interface ChatServiceDeps {
  repo: ChatRepository;
  notifications: NotificationService;
  safety?: SafetyService;
  now?: () => number;
  retention?: ChatRetentionConfig;
  onBackgroundCleanup?: () => void;
}

function buildPeerAvatar(args: {
  chatId: string;
  waitingForJoin: boolean;
  peerDeleted: boolean;
  peerUserId: string | null;
  peerProfile?: PeerProfileSummary | null;
}): ChatPeerAvatarDto | null {
  if (args.waitingForJoin || args.peerDeleted) return null;
  const p = args.peerProfile;
  if (p) {
    const mode = p.avatar_mode === "photo" && p.photo_url ? "photo" : "cartoon";
    return {
      mode,
      seed: p.avatar_seed || args.peerUserId || args.chatId,
      config: p.avatar_config ?? null,
      photo_url: mode === "photo" ? p.photo_url : null,
      anonymity: p.anonymity ?? (mode === "photo" ? 0.2 : 0),
    };
  }
  return {
    mode: "cartoon",
    seed: args.peerUserId || args.chatId,
    config: null,
    photo_url: null,
    anonymity: 0,
  };
}

function computeChatListFingerprint(chats: ChatSummaryDto[]): string {
  const hash = createHash("sha256");
  const sorted = [...chats].sort((a, b) => a.id.localeCompare(b.id));
  for (const c of sorted) {
    hash.update(
      JSON.stringify([
        c.id,
        c.kind,
        c.waiting_for_join,
        c.my_keep,
        c.their_keep,
        c.last_activity_at,
        c.bound,
        c.opener,
        c.short_id,
        c.label,
        c.doodle_hex?.length ?? 0,
        c.radius_m,
        c.location_label,
        c.claim_limit,
        c.claims_used,
        c.role,
        c.message_count,
        c.last_body,
        c.last_at,
        c.last_from_me,
        c.incoming_ats[0] ?? "",
        c.incoming_ats.length,
        c.peer_name,
        c.peer_avatar ?? null,
        c.frozen,
        c.peer_left,
        Boolean(c.peer_deleted),
        c.custom_title,
        c.archived,
        c.auto_archived,
        c.archived_at,
        c.auto_delete_at,
        c.my_last_read_at ?? null,
      ]),
    );
    hash.update("\n");
  }
  return hash.digest("hex").slice(0, 32);
}

export class ChatService {
  private readonly repo: ChatRepository;
  private readonly notifications: NotificationService;
  private readonly safety?: SafetyService;
  private readonly now: () => number;
  private readonly retention: ChatRetentionConfig;
  private readonly onBackgroundCleanup?: () => void;

  constructor(deps: ChatServiceDeps) {
    this.repo = deps.repo;
    this.notifications = deps.notifications;
    this.safety = deps.safety;
    this.now = deps.now ?? (() => Date.now());
    this.retention = deps.retention ?? DEFAULT_CHAT_RETENTION_CONFIG;
    this.onBackgroundCleanup = deps.onBackgroundCleanup;
  }

  private hasAnyActorCredential(actor: ActorIdentity): boolean {
    return (
      isSafeFilterValue(actor.deviceId) ||
      isSafeFilterValue(actor.userId)
    );
  }

  private async applyLazyRetention(
    chat: ChatRowRecord,
    nowMs: number,
  ): Promise<"active" | "hard_delete" | "anon_purged"> {
    const decision = evaluateChatRetention(chat, nowMs, this.retention);
    if (decision === "hard_delete") {
      return "hard_delete";
    }
    if (typeof decision === "object" && "purgeAnonSlot" in decision) {
      const slot = decision.purgeAnonSlot;
      const nowIso = new Date(nowMs).toISOString();
      await this.repo.purgeAnonymousSlot(chat.id, slot, nowIso).catch(() => {});
      if (slot === "a") {
        chat.left_a_at = nowIso;
        chat.device_a = null;
        chat.keep_a = false;
        chat.archived_a_at = null;
      } else {
        chat.left_b_at = nowIso;
        chat.device_b = null;
        chat.keep_b = false;
        chat.archived_b_at = null;
      }
      if (
        chat.qr_code_id &&
        shouldDeleteNoteQrOnLeave({
          slot,
          claimLimit: chat.qr_codes?.claim_limit,
          claimsUsed: chat.qr_codes?.claims_used,
          isPendingUnjoined: isChatPendingUnjoined(chat),
        })
      ) {
        await this.repo.deleteNoteQr(chat.qr_code_id).catch(() => {});
      }
      return "anon_purged";
    }
    return "active";
  }

  private async getAccessibleActiveChat(
    chatId: string,
    actor: ActorIdentity,
    missingMessage: string,
  ): Promise<{ chat: ChatRowRecord; role: "a" | "b" }> {
    const chat = await this.repo.findChatById(chatId);
    if (!chat) {
      throw new NotFoundError(missingMessage);
    }
    const nowMs = this.now();
    const retention = await this.applyLazyRetention(chat, nowMs);
    if (retention === "hard_delete") {
      await this.repo.cleanupExpiredChat(chat).catch(() => {});
      throw new ExpiredError("Chat expired.");
    }
    const role = resolveChatSlot(chat, actor);
    if (!role) {
      throw new ForbiddenError("You don't have access to this chat.");
    }
    if (hasSlotLeft(chat, role)) {
      throw new NotFoundError(missingMessage);
    }
    return { chat, role };
  }

  async list(actor: ActorIdentity, input?: ChatListInput): Promise<ChatListOutput> {
    this.onBackgroundCleanup?.();
    if (!this.hasAnyActorCredential(actor)) {
      const fingerprint = computeChatListFingerprint([]);
      if (input?.fingerprint && input.fingerprint === fingerprint) {
        return { chats: [], fingerprint, unchanged: true };
      }
      return { chats: [], fingerprint, unchanged: false };
    }

    const nowMs = this.now();
    const [rows, blockedPeers] = await Promise.all([
      this.repo.findCandidateChatsForActor(actor, new Date(nowMs).toISOString()),
      this.safety
        ? this.safety.getBlockedPeers(actor)
        : Promise.resolve({ userIds: [], deviceIds: [] }),
    ]);

    const blockedUserSet = new Set(blockedPeers.userIds);
    const blockedDeviceSet = new Set(blockedPeers.deviceIds);

    const activeList: ChatRowRecord[] = [];
    const expiredInList: ChatRowRecord[] = [];
    const accessibleCandidates: Array<{ row: ChatRowRecord; slot: "a" | "b" }> = [];
    for (const r of rows) {
      const slot = resolveChatSlot(r, actor);
      if (slot === null) continue;
      accessibleCandidates.push({ row: r, slot });
    }

    const retentions = await Promise.all(
      accessibleCandidates.map(({ row }) => this.applyLazyRetention(row, nowMs)),
    );

    for (let i = 0; i < accessibleCandidates.length; i++) {
      const { row: r, slot } = accessibleCandidates[i]!;
      const retention = retentions[i]!;
      if (retention === "hard_delete") {
        expiredInList.push(r);
        continue;
      }
      if (isChatFrozen(r)) continue;
      if (hasSlotLeft(r, slot)) continue;
      const peerUserId = slot === "a" ? r.participant_b_id : r.participant_a_id;
      const peerDeviceId = slot === "a" ? r.device_b : r.device_a;
      if (
        (peerUserId && blockedUserSet.has(peerUserId)) ||
        (peerDeviceId && blockedDeviceSet.has(peerDeviceId))
      ) {
        continue;
      }
      activeList.push(r);
    }

    if (expiredInList.length > 0) {
      void Promise.all(
        expiredInList.map((c) => this.repo.cleanupExpiredChat(c).catch(() => {})),
      );
    }
    if (activeList.length === 0) {
      const fingerprint = computeChatListFingerprint([]);
      if (input?.fingerprint && input.fingerprint === fingerprint) {
        return { chats: [], fingerprint, unchanged: true };
      }
      return { chats: [], fingerprint, unchanged: false };
    }

    const peerUserIds = activeList
      .map((c) => {
        const mine = resolveChatSlot(c, actor) ?? "b";
        return mine === "a" ? c.participant_b_id : c.participant_a_id;
      })
      .filter((id): id is string => Boolean(id));

    const [summaries, peerProfiles] = await Promise.all([
      this.repo.findChatMessageSummaries(activeList.map((c) => c.id)),
      this.repo.findPeerProfiles(peerUserIds),
    ]);

    const chats: ChatSummaryDto[] = activeList.map((c) => {
      const mine = resolveChatSlot(c, actor) ?? "b";
      const summary = summaries.get(c.id);
      const qr = c.qr_codes ?? null;
      const waitingForJoin =
        (c.kind ?? "note") === "note" && isChatPendingUnjoined(c);
      const incomingAts = summary
        ? mine === "a"
          ? summary.slot_b_ats
          : summary.slot_a_ats
        : [];
      const peerUserId = mine === "a" ? c.participant_b_id : c.participant_a_id;
      const peerProfile = peerUserId ? (peerProfiles.get(peerUserId) ?? null) : null;
      const peerName = peerProfile?.first_name ?? null;
      const peerDeleted = hasPeerAccountDeleted(c, mine);
      const peerAvatar = buildPeerAvatar({
        chatId: c.id,
        waitingForJoin,
        peerDeleted,
        peerUserId,
        peerProfile,
      });
      const archiveState = computeSlotArchiveState(c, mine, nowMs, this.retention);

      return {
        id: c.id,
        kind: (c.kind ?? "note") as "note" | "contact",
        waiting_for_join: waitingForJoin,
        my_keep: mine === "a" ? Boolean(c.keep_a) : Boolean(c.keep_b),
        their_keep: mine === "a" ? Boolean(c.keep_b) : Boolean(c.keep_a),
        last_activity_at: c.last_activity_at,
        bound: c.bound_at != null,
        opener: qr?.message ?? null,
        short_id: qr?.short_id ?? null,
        label: normalizeNoteLabel(qr?.label) ?? null,
        doodle_hex: qr?.doodle_hex ?? null,
        radius_m: qr?.radius_m ?? null,
        location_label: qr?.location_label ?? null,
        claim_limit: qr?.claim_limit ?? null,
        claims_used: qr?.claims_used ?? null,
        role: mine,
        message_count: summary?.message_count ?? 0,
        last_body: summary?.last_body ?? null,
        last_at: summary?.last_at ?? c.created_at,
        last_from_me: summary?.last_sender_slot ? summary.last_sender_slot === mine : false,
        incoming_ats: incomingAts,
        peer_name: peerName,
        peer_avatar: peerAvatar,
        frozen: isChatFrozen(c),
        peer_left: hasPeerLeft(c, mine),
        peer_deleted: peerDeleted,
        custom_title: getSlotCustomTitle(c, mine),
        my_last_read_at: mine === "a" ? (c.last_read_a_at ?? null) : (c.last_read_b_at ?? null),
        ...archiveState,
      };
    });

    chats.sort((a, b) => +new Date(b.last_at) - +new Date(a.last_at));
    const fingerprint = computeChatListFingerprint(chats);
    if (input?.fingerprint && input.fingerprint === fingerprint) {
      return { chats: [], fingerprint, unchanged: true };
    }
    return { chats, fingerprint, unchanged: false };
  }

  async get(input: ChatGetInput, actor: ActorIdentity): Promise<ChatGetOutput> {
    const { chat, role } = await this.getAccessibleActiveChat(
      input.chatId,
      actor,
      "Chat not found or expired.",
    );

    const peerUserId = role === "a" ? chat.participant_b_id : chat.participant_a_id;
    const isAnonReceiver = role === "b" && !actor.userId && chat.participant_b_id == null;
    const pageLimit = input.limit ?? 100;
    const [{ messages: dbMessages, hasMore }, peerProfiles, anonSlotCount] = await Promise.all([
      this.repo.findMessagesForChat(chat.id, {
        limit: pageLimit,
        beforeIso: input.before,
      }),
      peerUserId
        ? this.repo.findPeerProfiles([peerUserId])
        : Promise.resolve(new Map<string, PeerProfileSummary>()),
      isAnonReceiver ? this.repo.countMessagesBySlot(chat.id, "b") : Promise.resolve(null),
    ]);
    const peerProfile = peerUserId ? (peerProfiles.get(peerUserId) ?? null) : null;
    const peerName = peerProfile?.first_name ?? null;
    const qrMeta = chat.qr_codes ?? null;
    const openerText = qrMeta?.message?.trim() || null;
    const normalizedMessages =
      !input.before && !hasMore
        ? normalizeOpeningMessage(chat.id, chat.created_at, openerText, dbMessages)
        : dbMessages;

    const waitingForJoin =
      (chat.kind ?? "note") === "note" && isChatPendingUnjoined(chat);
    const peerDeleted = hasPeerAccountDeleted(chat, role);
    const peerAvatar = buildPeerAvatar({
      chatId: chat.id,
      waitingForJoin,
      peerDeleted,
      peerUserId,
      peerProfile,
    });
    const frozen = isChatFrozen(chat);
    const anonRepliesUsed =
      anonSlotCount !== null ? anonSlotCount : countAnonReceiverReplies(dbMessages);
    const anonRepliesLimit = isAnonReceiver ? RECEIVER_ANON_REPLY_LIMIT : null;
    const paywall = isAnonReceiver && anonRepliesUsed >= RECEIVER_ANON_REPLY_LIMIT;
    const archiveState = computeSlotArchiveState(chat, role, this.now(), this.retention);

    if (!input.before) {
      void this.repo
        .markSlotRead(chat.id, role, new Date(this.now()).toISOString())
        .catch(() => {});
    }

    return {
      chat: {
        id: chat.id,
        bound: chat.bound_at != null,
        waiting_for_join: waitingForJoin,
        opener_message: openerText,
        short_id: qrMeta?.short_id ?? null,
        label: normalizeNoteLabel(qrMeta?.label) ?? null,
        doodle_hex: qrMeta?.doodle_hex ?? null,
        radius_m: qrMeta?.radius_m ?? null,
        location_label: qrMeta?.location_label ?? null,
        claim_limit: qrMeta?.claim_limit ?? null,
        claims_used: qrMeta?.claims_used ?? null,
        kind: (chat.kind ?? "note") as "note" | "contact",
        my_keep: role === "a" ? Boolean(chat.keep_a) : Boolean(chat.keep_b),
        their_keep: role === "a" ? Boolean(chat.keep_b) : Boolean(chat.keep_a),
        last_activity_at: chat.last_activity_at,
        peer_name: peerName,
        peer_avatar: peerAvatar,
        frozen,
        peer_left: hasPeerLeft(chat, role),
        peer_deleted: peerDeleted,
        custom_title: getSlotCustomTitle(chat, role),
        ...archiveState,
        anon_replies_used: anonRepliesUsed,
        anon_replies_limit: anonRepliesLimit,
      },
      role,
      messages: normalizedMessages,
      hasMore,
      paywall,
      suggestSync: paywall,
    };
  }

  async send(input: ChatSendInput, actor: ActorIdentity): Promise<ChatSendOutput> {
    const { chat, role } = await this.getAccessibleActiveChat(
      input.chatId,
      actor,
      "Chat not found.",
    );

    if (isChatFrozen(chat)) {
      throw new ForbiddenError("This conversation is no longer active.", {
        code: "CHAT_FROZEN",
      });
    }

    if (hasPeerLeft(chat, role)) {
      throw new ForbiddenError("The other person has left this conversation.", {
        code: "PEER_LEFT",
      });
    }

    const peerUserId = role === "a" ? chat.participant_b_id : chat.participant_a_id;
    const peerDeviceId = role === "a" ? chat.device_b : chat.device_a;
    if (
      this.safety &&
      (await this.safety.isBlockedBetween({ actor, peerUserId, peerDeviceId }))
    ) {
      throw new ForbiddenError("You can no longer message this conversation.", {
        code: "BLOCKED",
      });
    }

    const linkCheck = validateTextNoLinks(input.body);
    if (!linkCheck.ok) {
      throw new ValidationError(linkCheck.message, { code: LINK_NOT_ALLOWED_CODE });
    }

    const isAnonReceiver = role === "b" && !actor.userId && chat.participant_b_id == null;
    if (isAnonReceiver) {
      const anonRepliesUsed = await this.repo.countMessagesBySlot(chat.id, "b");
      if (anonRepliesUsed >= RECEIVER_ANON_REPLY_LIMIT) {
        throw new ForbiddenError(
          "Sign in to keep chatting and save this conversation.",
          {
            code: "STEP_UP_VERIFICATION_REQUIRED",
            chatId: chat.id,
            anonRepliesUsed,
            anonRepliesLimit: RECEIVER_ANON_REPLY_LIMIT,
          },
        );
      }
    }

    const inserted = await this.repo.insertMessage(chat.id, role, input.body);
    const sentAtIso = new Date(this.now()).toISOString();
    await this.repo.touchChatActivity(chat.id, sentAtIso);
    void this.repo.markSlotRead(chat.id, role, sentAtIso).catch(() => {});

    const sentMessage = {
      id: inserted.id,
      sender_slot: inserted.sender_slot,
      body: inserted.body,
      created_at: inserted.created_at,
      edited_at: inserted.edited_at ?? null,
      deleted_at: inserted.deleted_at ?? null,
      updated_at: inserted.updated_at ?? inserted.created_at,
    };

    const targetDeviceId = role === "a" ? chat.device_b : chat.device_a;
    const targetUserId = role === "a" ? chat.participant_b_id : chat.participant_a_id;
    const senderDeviceId = role === "a" ? chat.device_a : chat.device_b;
    const senderUserId = role === "a" ? chat.participant_a_id : chat.participant_b_id;

    void this.notifications
      .notifyChatMessage({
        chatId: chat.id,
        message: sentMessage,
        senderSlot: role,
        targetDeviceId,
        targetUserId,
        senderDeviceId,
        senderUserId,
        actorDeviceId: actor.deviceId,
        actorUserId: actor.userId,
      })
      .catch(() => {});

    return {
      ok: true,
      paywall: false,
      message: sentMessage,
    };
  }

  async poll(input: ChatPollInput, actor: ActorIdentity): Promise<ChatPollOutput> {
    const { chat, role } = await this.getAccessibleActiveChat(
      input.chatId,
      actor,
      "Chat not found or expired.",
    );

    const isAnonReceiver = role === "b" && !actor.userId && chat.participant_b_id == null;
    const [messages, anonSlotCount] = await Promise.all([
      input.since
        ? this.repo.findMessagesAfter(chat.id, input.since)
        : this.repo
            .findMessagesForChat(chat.id)
            .then(({ messages: all }) =>
              normalizeOpeningMessage(
                chat.id,
                chat.created_at,
                chat.qr_codes?.message?.trim() || null,
                all,
              ),
            ),
      isAnonReceiver ? this.repo.countMessagesBySlot(chat.id, "b") : Promise.resolve(null),
    ]);

    const waitingForJoin =
      (chat.kind ?? "note") === "note" && isChatPendingUnjoined(chat);
    const anonRepliesUsed =
      anonSlotCount !== null ? anonSlotCount : countAnonReceiverReplies(messages);
    const anonRepliesLimit = isAnonReceiver ? RECEIVER_ANON_REPLY_LIMIT : null;
    const archiveState = computeSlotArchiveState(chat, role, this.now(), this.retention);

    return {
      chat: {
        bound: chat.bound_at != null,
        waiting_for_join: waitingForJoin,
        kind: (chat.kind ?? "note") as "note" | "contact",
        my_keep: role === "a" ? Boolean(chat.keep_a) : Boolean(chat.keep_b),
        their_keep: role === "a" ? Boolean(chat.keep_b) : Boolean(chat.keep_a),
        last_activity_at: chat.last_activity_at,
        frozen: isChatFrozen(chat),
        peer_left: hasPeerLeft(chat, role),
        peer_deleted: hasPeerAccountDeleted(chat, role),
        custom_title: getSlotCustomTitle(chat, role),
        ...archiveState,
        anon_replies_used: anonRepliesUsed,
        anon_replies_limit: anonRepliesLimit,
      },
      role,
      messages,
    };
  }

  async rename(input: ChatRenameInput, actor: ActorIdentity): Promise<ChatRenameOutput> {
    const { chat, role } = await this.getAccessibleActiveChat(
      input.chatId,
      actor,
      "Chat not found or expired.",
    );

    const trimmed = input.title?.trim() ?? "";
    const normalized = trimmed.length > 0 ? trimmed : null;
    if (normalized) {
      const check = validateTextNoLinks(normalized);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
      }
    }

    await this.repo.updateSlotTitle(chat.id, role, normalized);
    return {
      ok: true,
      custom_title: normalized,
    };
  }

  async editMessage(
    input: ChatEditMessageInput,
    actor: ActorIdentity,
  ): Promise<ChatEditMessageOutput> {
    const { chat, role } = await this.getAccessibleActiveChat(
      input.chatId,
      actor,
      "Chat not found.",
    );

    if (isChatFrozen(chat)) {
      throw new ForbiddenError("This conversation is no longer active.", {
        code: "CHAT_FROZEN",
      });
    }

    if (hasPeerLeft(chat, role)) {
      throw new ForbiddenError("The other person has left this conversation.", {
        code: "PEER_LEFT",
      });
    }

    const peerUserId = role === "a" ? chat.participant_b_id : chat.participant_a_id;
    const peerDeviceId = role === "a" ? chat.device_b : chat.device_a;
    if (
      this.safety &&
      (await this.safety.isBlockedBetween({ actor, peerUserId, peerDeviceId }))
    ) {
      throw new ForbiddenError("You can no longer message this conversation.", {
        code: "BLOCKED",
      });
    }

    const linkCheck = validateTextNoLinks(input.body);
    if (!linkCheck.ok) {
      throw new ValidationError(linkCheck.message, { code: LINK_NOT_ALLOWED_CODE });
    }

    const existing = await this.repo.findMessageById(chat.id, input.messageId);
    if (!existing) {
      throw new NotFoundError("Message not found.");
    }
    if (existing.sender_slot !== role) {
      throw new ForbiddenError("You can only edit your own messages.");
    }
    if (existing.deleted_at) {
      throw new ValidationError("Deleted messages cannot be edited.");
    }

    const editedAtIso = new Date(this.now()).toISOString();
    const updated = await this.repo.updateMessageBody(
      chat.id,
      existing.id,
      input.body,
      editedAtIso,
    );

    const messageDto = {
      id: updated.id,
      sender_slot: updated.sender_slot,
      body: updated.body,
      created_at: updated.created_at,
      edited_at: updated.edited_at ?? editedAtIso,
      deleted_at: updated.deleted_at ?? null,
      updated_at: updated.updated_at ?? editedAtIso,
    };

    await this.notifications.broadcastChatMessage(chat.id, messageDto).catch(() => {});

    return {
      ok: true,
      message: messageDto,
    };
  }

  async deleteMessage(
    input: ChatDeleteMessageInput,
    actor: ActorIdentity,
  ): Promise<ChatDeleteMessageOutput> {
    const { chat, role } = await this.getAccessibleActiveChat(
      input.chatId,
      actor,
      "Chat not found.",
    );

    if (isChatFrozen(chat)) {
      throw new ForbiddenError("This conversation is no longer active.", {
        code: "CHAT_FROZEN",
      });
    }

    if (hasPeerLeft(chat, role)) {
      throw new ForbiddenError("The other person has left this conversation.", {
        code: "PEER_LEFT",
      });
    }

    const existing = await this.repo.findMessageById(chat.id, input.messageId);
    if (!existing) {
      throw new NotFoundError("Message not found.");
    }
    if (existing.sender_slot !== role) {
      throw new ForbiddenError("You can only delete your own messages.");
    }
    if (existing.deleted_at) {
      return {
        ok: true,
        message: {
          id: existing.id,
          sender_slot: existing.sender_slot,
          body: "",
          created_at: existing.created_at,
          edited_at: existing.edited_at ?? null,
          deleted_at: existing.deleted_at,
          updated_at: existing.updated_at ?? existing.deleted_at,
        },
      };
    }

    const deletedAtIso = new Date(this.now()).toISOString();
    const deleted = await this.repo.softDeleteMessage(chat.id, existing.id, deletedAtIso);

    const messageDto = {
      id: deleted.id,
      sender_slot: deleted.sender_slot,
      body: "",
      created_at: deleted.created_at,
      edited_at: deleted.edited_at ?? null,
      deleted_at: deleted.deleted_at ?? deletedAtIso,
      updated_at: deleted.updated_at ?? deletedAtIso,
    };

    await this.notifications.broadcastChatMessage(chat.id, messageDto).catch(() => {});

    return {
      ok: true,
      message: messageDto,
    };
  }

  async archive(input: ChatArchiveInput, actor: ActorIdentity): Promise<ChatArchiveOutput> {
    const uniqueIds = Array.from(new Set(input.chatIds));
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();
    const updatedIds: string[] = [];

    for (const chatId of uniqueIds) {
      const chat = await this.repo.findChatById(chatId);
      if (!chat) continue;

      const retention = await this.applyLazyRetention(chat, nowMs);
      if (retention === "hard_delete") {
        await this.repo.cleanupExpiredChat(chat).catch(() => {});
        continue;
      }

      const role = resolveChatSlot(chat, actor);
      if (!role || hasSlotLeft(chat, role) || isChatFrozen(chat)) {
        continue;
      }

      if (input.archived) {
        await this.repo.updateSlotArchiveState(chat.id, role, { archivedAt: nowIso });
      } else {
        await this.repo.updateSlotArchiveState(chat.id, role, {
          archivedAt: null,
          unarchivedAt: nowIso,
        });
        if (
          (chat.kind ?? "note") === "note" &&
          isChatPendingUnjoined(chat) &&
          chat.qr_code_id
        ) {
          const minExpiresAtIso = new Date(
            nowMs + toChatRetentionMs(this.retention).pendingNoteDeleteMs,
          ).toISOString();
          await this.repo.extendNoteQrExpiry(chat.qr_code_id, minExpiresAtIso).catch(() => {});
        }
      }

      updatedIds.push(chat.id);
    }

    return {
      ok: true,
      updatedIds,
      archived: input.archived,
    };
  }

  private async leaveSingleChat(
    chat: ChatRowRecord,
    role: "a" | "b",
    actor: ActorIdentity,
  ): Promise<void> {
    const selfDeviceId = role === "a" ? chat.device_a : chat.device_b;
    const selfUserId = role === "a" ? chat.participant_a_id : chat.participant_b_id;
    const peerDeviceId = role === "a" ? chat.device_b : chat.device_a;
    const peerUserId = role === "a" ? chat.participant_b_id : chat.participant_a_id;
    const shouldRemoveQr = Boolean(
      chat.qr_code_id &&
        shouldDeleteNoteQrOnLeave({
          slot: role,
          claimLimit: chat.qr_codes?.claim_limit,
          claimsUsed: chat.qr_codes?.claims_used,
          isPendingUnjoined: isChatPendingUnjoined(chat),
        }),
    );

    if (shouldHardDeleteOnLeave(chat, role)) {
      await this.repo.cleanupExpiredChat({
        ...chat,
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
      return;
    }

    await this.repo.markSlotLeft(chat.id, role, new Date(this.now()).toISOString());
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
  }

  async leave(input: ChatLeaveInput, actor: ActorIdentity): Promise<ChatLeaveOutput> {
    const chat = await this.repo.findChatById(input.chatId);
    if (!chat) return { ok: true };

    const role = resolveChatSlot(chat, actor);
    if (!role) {
      throw new ForbiddenError("You don't have access to this chat.");
    }
    if (hasSlotLeft(chat, role)) {
      return { ok: true };
    }

    await this.leaveSingleChat(chat, role, actor);
    return { ok: true };
  }

  async batchLeave(
    input: ChatBatchLeaveInput,
    actor: ActorIdentity,
  ): Promise<ChatBatchLeaveOutput> {
    const uniqueIds = Array.from(new Set(input.chatIds));
    const removedIds: string[] = [];

    for (const chatId of uniqueIds) {
      const chat = await this.repo.findChatById(chatId);
      if (!chat) continue;

      const role = resolveChatSlot(chat, actor);
      if (!role || hasSlotLeft(chat, role)) continue;

      await this.leaveSingleChat(chat, role, actor);
      removedIds.push(chat.id);
    }

    return {
      ok: true,
      removedIds,
    };
  }

  async markRead(
    input: ChatMarkReadInput,
    actor: ActorIdentity,
  ): Promise<ChatMarkReadOutput> {
    const { chat, role } = await this.getAccessibleActiveChat(
      input.chatId,
      actor,
      "Chat not found or expired.",
    );
    const nowMs = this.now();
    const requestedMs = input.readAt ? Date.parse(input.readAt) : nowMs;
    const safeMs = Number.isFinite(requestedMs) ? Math.min(requestedMs, nowMs) : nowMs;
    const lastReadAt = new Date(safeMs).toISOString();
    await this.repo.markSlotRead(chat.id, role, lastReadAt);
    return {
      ok: true,
      lastReadAt,
    };
  }
}
