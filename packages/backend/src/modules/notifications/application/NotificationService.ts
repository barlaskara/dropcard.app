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
}
