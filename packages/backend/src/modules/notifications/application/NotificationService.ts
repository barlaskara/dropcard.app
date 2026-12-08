import type {
  ChatRealtimeMessage,
  InboxRealtimeEvent,
  PushNotificationPayload,
} from "@dropnote/contracts";
import type { PushChannelPort } from "../ports/PushChannelPort";
import type { RealtimePort } from "../ports/RealtimePort";

export interface NotificationServiceDeps {
  realtime: RealtimePort;
  pushChannels?: PushChannelPort[];
  now?: () => number;
}

function cleanTargetIds(ids?: (string | null | undefined)[]): string[] {
  if (!ids) return [];
  const out = new Set<string>();
  for (const id of ids) {
    if (typeof id === "string" && id.trim().length > 0) {
      out.add(id.trim());
    }
  }
  return Array.from(out);
}

export class NotificationService {
  private readonly realtime: RealtimePort;
  private readonly pushChannels: PushChannelPort[];
  private readonly now: () => number;

  constructor(deps: NotificationServiceDeps) {
    this.realtime = deps.realtime;
    this.pushChannels = deps.pushChannels ?? [];
    this.now = deps.now ?? (() => Date.now());
  }

  async broadcastChatMessage(chatId: string, message: ChatRealtimeMessage): Promise<void> {
    await this.realtime.broadcastChatMessage(chatId, message);
  }

  async broadcastChatState(
    chatId: string,
    event: "note_claimed" | "keep_updated" | "chat_left" | "chat_removed",
    payload: Record<string, unknown>,
  ): Promise<void> {
    await this.realtime.broadcastChatState(chatId, event, payload);
  }

  async dispatchInboxAndPush(input: {
    deviceIds?: (string | null | undefined)[];
    userIds?: (string | null | undefined)[];
    event: InboxRealtimeEvent;
    pushPayload?: PushNotificationPayload;
  }): Promise<void> {
    const deviceIds = cleanTargetIds(input.deviceIds);
    const userIds = cleanTargetIds(input.userIds);
    if (deviceIds.length === 0 && userIds.length === 0) return;

    const tasks: Promise<unknown>[] = [
      this.realtime.broadcastInboxNotification({
        deviceIds,
        userIds,
        event: input.event,
      }),
    ];

    if (input.pushPayload) {
      for (const channel of this.pushChannels) {
        tasks.push(
          channel.send({
            deviceIds,
            userIds,
            payload: input.pushPayload,
          }),
        );
      }
    }

    await Promise.allSettled(tasks);
  }

  async notifyNoteClaimed(input: {
    chatId: string;
    noteLabel: string;
    ownerDeviceId: string | null | undefined;
    ownerUserId: string | null | undefined;
    actorDeviceId: string | null;
    actorUserId: string | null;
    notifyRoom?: boolean;
    expiresAt?: string | null;
  }): Promise<void> {
    if (input.notifyRoom) {
      await this.realtime
        .broadcastChatState(input.chatId, "note_claimed", {
          chatId: input.chatId,
          waiting_for_join: false,
          ...(input.expiresAt !== undefined ? { expires_at: input.expiresAt } : {}),
        })
        .catch(() => {});
    }

    if (!input.ownerDeviceId && !input.ownerUserId) return;

    const nowMs = this.now();
    await this.dispatchInboxAndPush({
      deviceIds: [input.ownerDeviceId],
      userIds: [input.ownerUserId],
      event: {
        id: `note-claim-${input.chatId}-${nowMs}`,
        type: "note_claimed",
        title: "Someone joined your Note!",
        body: `Your Note "${input.noteLabel}" just opened a 48h chat.`,
        url: `/chat/${input.chatId}`,
        createdAt: new Date(nowMs).toISOString(),
        chatId: input.chatId,
        senderDeviceId: input.actorDeviceId,
        senderUserId: input.actorUserId,
      },
      pushPayload: {
        title: "Someone joined your Note!",
        body: `Your Note "${input.noteLabel}" just opened a 48h chat.`,
        url: `/chat/${input.chatId}`,
        tag: `chat-${input.chatId}`,
      },
    });
  }

  async notifyChatMessage(input: {
    chatId: string;
    message: ChatRealtimeMessage;
    senderSlot: "a" | "b";
    targetDeviceId: string | null;
    targetUserId: string | null;
    senderDeviceId: string | null;
    senderUserId: string | null;
    actorDeviceId: string | null;
    actorUserId: string | null;
  }): Promise<void> {
    const tasks: Promise<unknown>[] = [
      this.realtime.broadcastChatMessage(input.chatId, input.message),
    ];

    const inboxDevices = cleanTargetIds([input.targetDeviceId, input.senderDeviceId]);
    const inboxUsers = cleanTargetIds([input.targetUserId, input.senderUserId]);
    if (inboxDevices.length > 0 || inboxUsers.length > 0) {
      tasks.push(
        this.realtime.broadcastInboxNotification({
          deviceIds: inboxDevices,
          userIds: inboxUsers,
          event: {
            id: `msg-${input.message.id}`,
            type: "chat_message",
            title: "New message on DropNote",
            body: input.message.body.slice(0, 140),
            url: `/chat/${input.chatId}`,
            createdAt: input.message.created_at,
            chatId: input.chatId,
            messageId: input.message.id,
            senderSlot: input.senderSlot,
            senderDeviceId: input.actorDeviceId,
            senderUserId: input.actorUserId,
          },
        }),
      );
    }

    const pushDevices = cleanTargetIds([input.targetDeviceId]);
    const pushUsers = cleanTargetIds([input.targetUserId]);
    if (pushDevices.length > 0 || pushUsers.length > 0) {
      for (const channel of this.pushChannels) {
        tasks.push(
          channel.send({
            deviceIds: pushDevices,
            userIds: pushUsers,
            payload: {
              title: "New message on DropNote",
              body: "You received a new private message — tap to open.",
              url: `/chat/${input.chatId}`,
              tag: `chat-${input.chatId}`,
            },
          }),
        );
      }
    }

    await Promise.allSettled(tasks);
  }

  async notifyContactRequest(input: {
    requestId: string;
    targetDeviceId: string | null;
    targetUserId: string | null;
    actorDeviceId: string | null;
    actorUserId: string | null;
  }): Promise<void> {
    if (!input.targetDeviceId && !input.targetUserId) return;
    const nowMs = this.now();
    await this.dispatchInboxAndPush({
      deviceIds: [input.targetDeviceId],
      userIds: [input.targetUserId],
      event: {
        id: `contact-req-${input.requestId}`,
        type: "contact_request",
        title: "New contact request",
        body: "Someone scanned your personal QR and wants to connect.",
        url: "/chats",
        createdAt: new Date(nowMs).toISOString(),
        requestId: input.requestId,
        kind: "contact",
        senderDeviceId: input.actorDeviceId,
        senderUserId: input.actorUserId,
      },
      pushPayload: {
        title: "New contact request",
        body: "Someone scanned your personal QR and wants to connect.",
        url: "/chats",
        tag: `contact-req-${input.actorDeviceId ?? "unknown"}`,
      },
    });
  }

  async notifyContactAccepted(input: {
    requestId: string;
    chatId: string;
    targetDeviceId: string | null;
    targetUserId: string | null;
    actorDeviceId: string | null;
    actorUserId: string | null;
    sendPush: boolean;
  }): Promise<void> {
    if (!input.targetDeviceId && !input.targetUserId) return;
    const nowMs = this.now();
    await this.dispatchInboxAndPush({
      deviceIds: [input.targetDeviceId],
      userIds: [input.targetUserId],
      event: {
        id: `contact-accepted-${input.requestId}`,
        type: "contact_accepted",
        title: "Contact request accepted",
        body: "You're now connected — tap to start chatting.",
        url: `/chat/${input.chatId}`,
        createdAt: new Date(nowMs).toISOString(),
        chatId: input.chatId,
        requestId: input.requestId,
        senderDeviceId: input.actorDeviceId,
        senderUserId: input.actorUserId,
      },
      ...(input.sendPush
        ? {
            pushPayload: {
              title: "Contact request accepted",
              body: "You're now connected — tap to start chatting.",
              url: `/chat/${input.chatId}`,
              tag: `chat-${input.chatId}`,
            },
          }
        : {}),
    });
  }

  async notifyChatKeep(input: {
    chatId: string;
    nextKind: "note" | "contact";
    keepA: boolean;
    keepB: boolean;
    actorSlot: "a" | "b";
    promoted: boolean;
    keepRequested: boolean;
    targetDeviceId: string | null;
    targetUserId: string | null;
    actorDeviceId: string | null;
    actorUserId: string | null;
  }): Promise<void> {
    const tasks: Promise<unknown>[] = [
      this.realtime.broadcastChatState(input.chatId, "keep_updated", {
        chatId: input.chatId,
        kind: input.nextKind,
        keep_a: input.keepA,
        keep_b: input.keepB,
        actorSlot: input.actorSlot,
      }),
    ];

    if (input.keepRequested && (input.targetDeviceId || input.targetUserId)) {
      const nowMs = this.now();
      const title = input.promoted ? "Chat saved as Contact!" : "Keep request received";
      const body = input.promoted
        ? "Both of you tapped Keep — this conversation is now permanent."
        : "They tapped Keep on your 48h chat. Tap Keep to save it permanently.";
      const url = `/chat/${input.chatId}`;

      tasks.push(
        this.dispatchInboxAndPush({
          deviceIds: cleanTargetIds([input.targetDeviceId]),
          userIds: cleanTargetIds([input.targetUserId]),
          event: {
            id: `keep-${input.chatId}-${input.actorSlot}-${nowMs}`,
            type: "chat_keep",
            title,
            body,
            url,
            createdAt: new Date(nowMs).toISOString(),
            chatId: input.chatId,
            promoted: input.promoted,
            senderDeviceId: input.actorDeviceId,
            senderUserId: input.actorUserId,
          },
          pushPayload: {
            title,
            body,
            url,
            tag: `chat-${input.chatId}`,
          },
        }),
      );
    }

    await Promise.allSettled(tasks);
  }

  async notifyPeerLeft(input: {
    chatId: string;
    targetDeviceId: string | null | undefined;
    targetUserId: string | null | undefined;
    actorDeviceId: string | null;
    actorUserId: string | null;
  }): Promise<void> {
    const nowMs = this.now();
    const deviceIds = cleanTargetIds([input.targetDeviceId]);
    const userIds = cleanTargetIds([input.targetUserId]);
    const tasks: Promise<unknown>[] = [
      this.realtime.broadcastChatState(input.chatId, "chat_left", { chatId: input.chatId }),
    ];
    if (deviceIds.length > 0 || userIds.length > 0) {
      tasks.push(
        this.realtime.broadcastInboxNotification({
          deviceIds,
          userIds,
          event: {
            id: `chat-left-${input.chatId}-${nowMs}`,
            type: "chat_left",
            title: "Conversation ended",
            body: "The other person left this conversation.",
            url: `/chat/${input.chatId}`,
            createdAt: new Date(nowMs).toISOString(),
            chatId: input.chatId,
            senderDeviceId: input.actorDeviceId,
            senderUserId: input.actorUserId,
          },
        }),
      );
    }
    await Promise.allSettled(tasks);
  }

  async notifyChatRemoved(input: {
    chatId: string;
    deviceIds: Array<string | null | undefined>;
    userIds: Array<string | null | undefined>;
    actorDeviceId: string | null;
    actorUserId: string | null;
  }): Promise<void> {
    const nowMs = this.now();
    const deviceIds = cleanTargetIds(input.deviceIds);
    const userIds = cleanTargetIds(input.userIds);
    const tasks: Promise<unknown>[] = [
      this.realtime.broadcastChatState(input.chatId, "chat_removed", { chatId: input.chatId }),
    ];
    if (deviceIds.length > 0 || userIds.length > 0) {
      tasks.push(
        this.realtime.broadcastInboxNotification({
          deviceIds,
          userIds,
          event: {
            id: `chat-removed-${input.chatId}-${nowMs}`,
            type: "chat_removed",
            title: "Conversation closed",
            body: "This conversation was removed.",
            url: "/chats",
            createdAt: new Date(nowMs).toISOString(),
            chatId: input.chatId,
            senderDeviceId: input.actorDeviceId,
            senderUserId: input.actorUserId,
          },
        }),
      );
    }
    await Promise.allSettled(tasks);
  }

  async notifyMutualWave(input: {
    chatId: string;
    targetDeviceId: string | null;
    targetUserId: string | null;
    actorDeviceId: string | null;
    actorUserId: string | null;
  }): Promise<void> {
    if (!input.targetDeviceId && !input.targetUserId) return;
    const nowMs = this.now();
    await this.dispatchInboxAndPush({
      deviceIds: [input.targetDeviceId],
      userIds: [input.targetUserId],
      event: {
        id: `mutual-wave-${input.chatId}`,
        type: "mutual_wave",
        title: "It's a mutual Wave!",
        body: "Someone nearby waved back — tap to open your 48h chat.",
        url: `/chat/${input.chatId}`,
        createdAt: new Date(nowMs).toISOString(),
        chatId: input.chatId,
        senderDeviceId: input.actorDeviceId,
        senderUserId: input.actorUserId,
      },
      pushPayload: {
        title: "It's a mutual Wave!",
        body: "Someone nearby waved back — tap to open your 48h chat.",
        url: `/chat/${input.chatId}`,
        tag: `chat-${input.chatId}`,
      },
    });
  }

  async notifyDmRequest(input: {
    requestId: string;
    senderLabel: string;
    note: string;
    targetDeviceId: string | null;
    targetUserId: string | null;
    actorDeviceId: string | null;
    actorUserId: string | null;
  }): Promise<void> {
    if (!input.targetDeviceId && !input.targetUserId) return;
    const nowMs = this.now();
    const body = input.note.slice(0, 120);
    await this.dispatchInboxAndPush({
      deviceIds: [input.targetDeviceId],
      userIds: [input.targetUserId],
      event: {
        id: `dm-req-${input.requestId}`,
        type: "contact_request",
        title: `Message request from ${input.senderLabel}`,
        body,
        url: "/chats",
        createdAt: new Date(nowMs).toISOString(),
        requestId: input.requestId,
        kind: "dm",
        senderDeviceId: input.actorDeviceId,
        senderUserId: input.actorUserId,
      },
      pushPayload: {
        title: `Message request from ${input.senderLabel}`,
        body,
        url: "/chats",
        tag: `dm-${input.requestId}`,
      },
    });
  }

  async notifyDmAccepted(input: {
    requestId: string;
    chatId: string;
    note: string;
    message?: ChatRealtimeMessage | null;
    targetDeviceId: string | null;
    targetUserId: string | null;
    actorDeviceId: string | null;
    actorUserId: string | null;
  }): Promise<void> {
    const tasks: Promise<unknown>[] = [];
    if (input.message) {
      tasks.push(this.realtime.broadcastChatMessage(input.chatId, input.message));
    }
    if (input.targetDeviceId || input.targetUserId) {
      const nowMs = this.now();
      const body = input.note.slice(0, 120);
      tasks.push(
        this.dispatchInboxAndPush({
          deviceIds: [input.targetDeviceId],
          userIds: [input.targetUserId],
          event: {
            id: `dm-accepted-${input.requestId}`,
            type: "contact_accepted",
            title: "You're connected!",
            body,
            url: `/chat/${input.chatId}`,
            createdAt: new Date(nowMs).toISOString(),
            chatId: input.chatId,
            requestId: input.requestId,
            kind: "dm",
            senderDeviceId: input.actorDeviceId,
            senderUserId: input.actorUserId,
          },
          pushPayload: {
            title: "You're connected on DropNote!",
            body,
            url: `/chat/${input.chatId}`,
            tag: `chat-${input.chatId}`,
          },
        }),
      );
    }
    await Promise.allSettled(tasks);
  }
}
