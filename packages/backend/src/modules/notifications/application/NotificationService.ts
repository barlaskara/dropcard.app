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
    event: "note_claimed" | "keep_updated" | "chat_removed",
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
  }): Promise<void> {
    if (input.notifyRoom) {
      await this.realtime
        .broadcastChatState(input.chatId, "note_claimed", {
          chatId: input.chatId,
          waiting_for_join: false,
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
}
