import type { ChatRealtimeMessage, InboxRealtimeEvent } from "@dropnote/contracts";

export interface RealtimePort {
  broadcastChatMessage(chatId: string, message: ChatRealtimeMessage): Promise<void>;
  broadcastChatState(
    chatId: string,
    event: "note_claimed" | "keep_updated" | "chat_left" | "chat_removed",
    payload: Record<string, unknown>,
  ): Promise<void>;
  broadcastInboxNotification(input: {
    deviceIds?: (string | null | undefined)[];
    userIds?: (string | null | undefined)[];
    event: InboxRealtimeEvent;
  }): Promise<void>;
}
