import type {
  ChatRealtimeMessage,
  InboxRealtimeEvent,
  PushChannelProvider,
  PushNotificationPayload,
} from "@dropnote/contracts";
import type { PushChannelPort } from "../ports/PushChannelPort";
import type { RealtimePort } from "../ports/RealtimePort";

export class InMemoryRealtimeAdapter implements RealtimePort {
  readonly chatMessages: Array<{ chatId: string; message: ChatRealtimeMessage }> = [];
  readonly chatStates: Array<{
    chatId: string;
    event: "note_claimed" | "keep_updated" | "chat_left" | "chat_removed";
    payload: Record<string, unknown>;
  }> = [];
  readonly inboxEvents: Array<{
    deviceIds: string[];
    userIds: string[];
    event: InboxRealtimeEvent;
  }> = [];

  async broadcastChatMessage(chatId: string, message: ChatRealtimeMessage): Promise<void> {
    this.chatMessages.push({ chatId, message });
  }

  async broadcastChatState(
    chatId: string,
    event: "note_claimed" | "keep_updated" | "chat_left" | "chat_removed",
    payload: Record<string, unknown>,
  ): Promise<void> {
    this.chatStates.push({ chatId, event, payload });
  }

  async broadcastInboxNotification(input: {
    deviceIds?: (string | null | undefined)[];
    userIds?: (string | null | undefined)[];
    event: InboxRealtimeEvent;
  }): Promise<void> {
    this.inboxEvents.push({
      deviceIds: (input.deviceIds ?? []).filter((x): x is string => Boolean(x)),
      userIds: (input.userIds ?? []).filter((x): x is string => Boolean(x)),
      event: input.event,
    });
  }
}

export class InMemoryPushChannelAdapter implements PushChannelPort {
  readonly deliveries: Array<{
    provider: PushChannelProvider;
    deviceIds: string[];
    userIds: string[];
    payload: PushNotificationPayload;
  }> = [];

  constructor(readonly provider: PushChannelProvider = "webpush") {}

  async send(input: {
    deviceIds?: (string | null | undefined)[];
    userIds?: (string | null | undefined)[];
    payload: PushNotificationPayload;
  }): Promise<{ sent: number }> {
    const deviceIds = (input.deviceIds ?? []).filter((x): x is string => Boolean(x));
    const userIds = (input.userIds ?? []).filter((x): x is string => Boolean(x));
    this.deliveries.push({
      provider: this.provider,
      deviceIds,
      userIds,
      payload: input.payload,
    });
    return { sent: deviceIds.length + userIds.length };
  }
}
