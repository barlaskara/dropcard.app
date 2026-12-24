import type {
  ChatRealtimeMessage,
  InboxRealtimeEvent,
} from "@dropnote/contracts";
import { isSafeIdentifierValue } from "./server-utils";

/**
 * Provider-independent server-side realtime broadcast hooks (`RealtimePort`).
 *
 * DropNote currently delivers live client updates through Nitro adaptive cursor
 * polling (`POST /api/chats/poll`, conditional `POST /api/chats/list`) paired
 * with VAPID Web Push (`server/utils/push.ts`). These functions remain as the
 * single swap point for future Nitro SSE, WebSockets, PostgreSQL `LISTEN`, or
 * Redis Pub/Sub fan-out.
 */
export async function broadcastChatMessage(
  chatId: string,
  _message: ChatRealtimeMessage,
): Promise<void> {
  if (!isSafeIdentifierValue(chatId)) return;
}

export async function broadcastChatState(
  chatId: string,
  _event: "note_claimed" | "keep_updated" | "chat_left" | "chat_removed",
  _payload: Record<string, unknown>,
): Promise<void> {
  if (!isSafeIdentifierValue(chatId)) return;
}

export async function broadcastInboxNotification({
  deviceIds,
  userIds,
}: {
  deviceIds?: (string | null | undefined)[];
  userIds?: (string | null | undefined)[];
  event: InboxRealtimeEvent;
}): Promise<void> {
  const hasValidDevice = (deviceIds ?? []).some((id) => isSafeIdentifierValue(id));
  const hasValidUser = (userIds ?? []).some((id) => isSafeIdentifierValue(id));
  if (!hasValidDevice && !hasValidUser) return;
}
