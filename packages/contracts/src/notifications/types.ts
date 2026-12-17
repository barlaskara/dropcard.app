export type NotificationEventType =
  | "chat_message"
  | "note_claimed"
  | "contact_request"
  | "contact_accepted"
  | "mutual_wave"
  | "chat_keep"
  | "chat_left"
  | "chat_removed"
  | "space_removed"
  | "account_deleted";

export type PushChannelProvider = "webpush" | "fcm" | "apns";

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface ChatRealtimeMessage {
  id: string;
  sender_slot: string;
  body: string;
  created_at: string;
  edited_at?: string | null;
  deleted_at?: string | null;
  updated_at?: string;
}

export interface ChatKeepEventPayload {
  chatId: string;
  kind: "note" | "contact";
  keep_a: boolean;
  keep_b: boolean;
  actorSlot: "a" | "b";
}

export interface NoteClaimedEventPayload {
  chatId: string;
  waiting_for_join: boolean;
  expires_at?: string | null;
}

export interface ChatRemovedEventPayload {
  chatId: string;
}

export interface InboxRealtimeEvent {
  id: string;
  type: NotificationEventType;
  title: string;
  body: string;
  url: string;
  createdAt: string;
  chatId?: string;
  requestId?: string;
  messageId?: string;
  senderSlot?: "a" | "b";
  senderDeviceId?: string | null;
  senderUserId?: string | null;
  spaceId?: string;
  spaceName?: string;
  kind?: "note" | "contact" | "dm";
  promoted?: boolean;
}

export interface AppNotificationItem extends InboxRealtimeEvent {
  read: boolean;
}

export function chatLiveChannelName(chatId: string): string {
  return `chat-live:${chatId}`;
}

export function deviceInboxChannelName(deviceId: string): string {
  return `inbox:device:${deviceId}`;
}

export function userInboxChannelName(userId: string): string {
  return `inbox:user:${userId}`;
}
