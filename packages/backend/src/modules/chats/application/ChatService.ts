import {
  normalizeNoteLabel,
  type ChatGetInput,
  type ChatGetOutput,
  type ChatListOutput,
  type ChatPollInput,
  type ChatPollOutput,
  type ChatSendInput,
  type ChatSendOutput,
  type ChatSummaryDto,
} from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import { ExpiredError, ForbiddenError, NotFoundError } from "../../../kernel/errors";
import type { NotificationService } from "../../notifications";
import {
  ANON_PREVIEW_LIMIT,
  isChatPendingUnjoined,
  isChatRecordExpired,
  isSafeFilterValue,
  normalizeOpeningMessage,
  resolveChatSlot,
  type ChatRowRecord,
} from "../domain/ChatPolicy";
import type { ChatRepository } from "../ports/ChatRepository";

export interface ChatServiceDeps {
  repo: ChatRepository;
  notifications: NotificationService;
  now?: () => number;
  onBackgroundCleanup?: () => void;
}

export class ChatService {
  private readonly repo: ChatRepository;
  private readonly notifications: NotificationService;
  private readonly now: () => number;
  private readonly onBackgroundCleanup?: () => void;

  constructor(deps: ChatServiceDeps) {
    this.repo = deps.repo;
    this.notifications = deps.notifications;
    this.now = deps.now ?? (() => Date.now());
    this.onBackgroundCleanup = deps.onBackgroundCleanup;
  }

  private hasAnyActorCredential(actor: ActorIdentity): boolean {
    return (
      isSafeFilterValue(actor.deviceId) ||
      isSafeFilterValue(actor.userId) ||
      isSafeFilterValue(actor.anonToken)
    );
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
    if (isChatRecordExpired(chat, this.now())) {
      await this.repo.cleanupExpiredChat(chat).catch(() => {});
      throw new ExpiredError("Chat expired.");
    }
    const role = resolveChatSlot(chat, actor);
    if (!role) {
      throw new ForbiddenError("You don't have access to this chat.");
    }
    return { chat, role };
  }

  async list(actor: ActorIdentity): Promise<ChatListOutput> {
    this.onBackgroundCleanup?.();
    if (!this.hasAnyActorCredential(actor)) {
      return { chats: [] };
    }

    const nowMs = this.now();
    const rows = await this.repo.findCandidateChatsForActor(actor, new Date(nowMs).toISOString());

    const activeList: ChatRowRecord[] = [];
    const expiredInList: ChatRowRecord[] = [];
    for (const r of rows) {
      if (resolveChatSlot(r, actor) === null) continue;
      if (isChatRecordExpired(r, nowMs)) {
        expiredInList.push(r);
      } else {
        activeList.push(r);
      }
    }

    if (expiredInList.length > 0) {
      void Promise.all(
        expiredInList.map((c) => this.repo.cleanupExpiredChat(c).catch(() => {})),
      );
    }
    if (activeList.length === 0) {
      return { chats: [] };
    }

    const peerUserIds = activeList
      .map((c) => {
        const mine = resolveChatSlot(c, actor) ?? "b";
        return mine === "a" ? c.participant_b_id : c.participant_a_id;
      })
      .filter((id): id is string => Boolean(id));

    const [summaries, peerNames] = await Promise.all([
      this.repo.findChatMessageSummaries(activeList.map((c) => c.id)),
      this.repo.findPeerNames(peerUserIds),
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
      const peerName = peerUserId ? (peerNames.get(peerUserId) ?? null) : null;

      return {
        id: c.id,
        kind: (c.kind ?? "note") as "note" | "contact",
        waiting_for_join: waitingForJoin,
        my_keep: mine === "a" ? Boolean(c.keep_a) : Boolean(c.keep_b),
        their_keep: mine === "a" ? Boolean(c.keep_b) : Boolean(c.keep_a),
        last_activity_at: c.last_activity_at,
        expires_at: c.expires_at,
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
      };
    });

    chats.sort((a, b) => +new Date(b.last_at) - +new Date(a.last_at));
    return { chats };
  }

  async get(input: ChatGetInput, actor: ActorIdentity): Promise<ChatGetOutput> {
    const { chat, role } = await this.getAccessibleActiveChat(
      input.chatId,
      actor,
      "Chat not found or expired.",
    );

    const peerUserId = role === "a" ? chat.participant_b_id : chat.participant_a_id;
    const [dbMessages, peerNames] = await Promise.all([
      this.repo.findMessagesForChat(chat.id),
      peerUserId ? this.repo.findPeerNames([peerUserId]) : Promise.resolve(new Map<string, string | null>()),
    ]);
    const peerName = peerUserId ? (peerNames.get(peerUserId) ?? null) : null;
    const qrMeta = chat.qr_codes ?? null;
    const openerText = qrMeta?.message?.trim() || null;
    const normalizedMessages = normalizeOpeningMessage(
      chat.id,
      chat.created_at,
      openerText,
      dbMessages,
    );

    const waitingForJoin =
      (chat.kind ?? "note") === "note" && isChatPendingUnjoined(chat);
    const mySlotLinked =
      role === "a" ? chat.participant_a_id != null : chat.participant_b_id != null;

    return {
      chat: {
        id: chat.id,
        expires_at: chat.expires_at,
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
      },
      role,
      messages: normalizedMessages,
      paywall: false,
      suggestSync: !mySlotLinked && normalizedMessages.length > ANON_PREVIEW_LIMIT,
    };
  }

  async send(input: ChatSendInput, actor: ActorIdentity): Promise<ChatSendOutput> {
    const { chat, role } = await this.getAccessibleActiveChat(
      input.chatId,
      actor,
      "Chat not found.",
    );

    const inserted = await this.repo.insertMessage(chat.id, role, input.body);
    await this.repo.touchChatActivity(chat.id, new Date(this.now()).toISOString());

    const sentMessage = {
      id: inserted.id,
      sender_slot: inserted.sender_slot,
      body: inserted.body,
      created_at: inserted.created_at,
    };

    const targetDeviceId = role === "a" ? chat.device_b : chat.device_a;
    const targetUserId = role === "a" ? chat.participant_b_id : chat.participant_a_id;
    const senderDeviceId = role === "a" ? chat.device_a : chat.device_b;
    const senderUserId = role === "a" ? chat.participant_a_id : chat.participant_b_id;

    await this.notifications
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

    const messages = input.since
      ? await this.repo.findMessagesAfter(chat.id, input.since)
      : normalizeOpeningMessage(
          chat.id,
          chat.created_at,
          chat.qr_codes?.message?.trim() || null,
          await this.repo.findMessagesForChat(chat.id),
        );

    const waitingForJoin =
      (chat.kind ?? "note") === "note" && isChatPendingUnjoined(chat);

    return {
      chat: {
        expires_at: chat.expires_at,
        bound: chat.bound_at != null,
        waiting_for_join: waitingForJoin,
        kind: (chat.kind ?? "note") as "note" | "contact",
        my_keep: role === "a" ? Boolean(chat.keep_a) : Boolean(chat.keep_b),
        their_keep: role === "a" ? Boolean(chat.keep_b) : Boolean(chat.keep_a),
        last_activity_at: chat.last_activity_at,
      },
      role,
      messages,
    };
  }
}
