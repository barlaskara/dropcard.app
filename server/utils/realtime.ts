import { supabaseAdmin } from "./supabase";
import { isSafePostgrestValue } from "./server-utils";
import {
  chatLiveChannelName,
  deviceInboxChannelName,
  userInboxChannelName,
  type ChatRealtimeMessage,
  type InboxRealtimeEvent,
} from "../../shared/matchbox/notifications";

async function sendRealtimeHttpBroadcast(
  topic: string,
  event: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const channel = supabaseAdmin.channel(topic);
  try {
    if (typeof (channel as { httpSend?: unknown }).httpSend === "function") {
      await (
        channel as {
          httpSend: (ev: string, data: Record<string, unknown>) => Promise<unknown>;
        }
      ).httpSend(event, payload);
    } else {
      await channel.send({
        type: "broadcast",
        event,
        payload,
      });
    }
  } catch {
    // Non-fatal: clients still have reconnect sync & fallback safety sync
  } finally {
    try {
      await supabaseAdmin.removeChannel(channel);
    } catch {
      // ignore cleanup error
    }
  }
}

export async function broadcastChatMessage(
  chatId: string,
  message: ChatRealtimeMessage,
): Promise<void> {
  if (!isSafePostgrestValue(chatId)) return;
  await sendRealtimeHttpBroadcast(
    chatLiveChannelName(chatId),
    "message",
    message as unknown as Record<string, unknown>,
  );
}

export async function broadcastChatState(
  chatId: string,
  event: "note_claimed" | "keep_updated" | "chat_removed",
  payload: Record<string, unknown>,
): Promise<void> {
  if (!isSafePostgrestValue(chatId)) return;
  await sendRealtimeHttpBroadcast(chatLiveChannelName(chatId), event, payload);
}

export async function broadcastInboxNotification({
  deviceIds,
  userIds,
  event,
}: {
  deviceIds?: (string | null | undefined)[];
  userIds?: (string | null | undefined)[];
  event: InboxRealtimeEvent;
}): Promise<void> {
  const cleanDevices = Array.from(
    new Set((deviceIds ?? []).filter((x): x is string => isSafePostgrestValue(x))),
  );
  const cleanUsers = Array.from(
    new Set((userIds ?? []).filter((x): x is string => isSafePostgrestValue(x))),
  );
  if (cleanDevices.length === 0 && cleanUsers.length === 0) return;

  const topics = [
    ...cleanDevices.map((d) => deviceInboxChannelName(d)),
    ...cleanUsers.map((u) => userInboxChannelName(u)),
  ];

  await Promise.allSettled(
    topics.map((topic) =>
      sendRealtimeHttpBroadcast(topic, "notification", event as unknown as Record<string, unknown>),
    ),
  );
}
