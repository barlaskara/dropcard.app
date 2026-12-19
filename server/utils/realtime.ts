import process from "node:process";
import {
  chatLiveChannelName,
  deviceInboxChannelName,
  userInboxChannelName,
  type ChatRealtimeMessage,
  type InboxRealtimeEvent,
} from "@dropnote/contracts";
import { isSafePostgrestValue } from "./server-utils";

interface RealtimeBroadcastMessage {
  topic: string;
  event: string;
  payload: Record<string, unknown>;
  private: boolean;
}

function getRealtimeRestConfig(): { url: string; key: string } | null {
  // DropNote uses Nitro adaptive polling + VAPID Web Push on Vercel; no browser clients
  // subscribe to Supabase Realtime unless explicitly re-enabled via env flag.
  if (process.env.ENABLE_SUPABASE_REALTIME_BROADCAST !== "true") {
    return null;
  }

  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.NUXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (
    !supabaseUrl ||
    supabaseUrl.includes("placeholder") ||
    !serviceRoleKey ||
    serviceRoleKey.includes("placeholder")
  ) {
    return null;
  }

  return {
    url: supabaseUrl.replace(/\/+$/, ""),
    key: serviceRoleKey,
  };
}

async function sendRealtimeBroadcastBatch(messages: RealtimeBroadcastMessage[]): Promise<void> {
  if (messages.length === 0) return;
  const config = getRealtimeRestConfig();
  if (!config) return;

  try {
    const res = await fetch(`${config.url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${config.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ messages }),
      signal: AbortSignal.timeout(4_000),
    });

    if (!res.ok) {
      console.warn(`[realtime] broadcast failed status=${res.status}`);
    }
  } catch {
    // Non-fatal: clients still have reconnect sync & fallback safety sync
  }
}

export async function broadcastChatMessage(
  chatId: string,
  message: ChatRealtimeMessage,
): Promise<void> {
  if (!isSafePostgrestValue(chatId)) return;
  await sendRealtimeBroadcastBatch([
    {
      topic: chatLiveChannelName(chatId),
      event: "message",
      payload: message as unknown as Record<string, unknown>,
      private: false,
    },
  ]);
}

export async function broadcastChatState(
  chatId: string,
  event: "note_claimed" | "keep_updated" | "chat_left" | "chat_removed",
  payload: Record<string, unknown>,
): Promise<void> {
  if (!isSafePostgrestValue(chatId)) return;
  await sendRealtimeBroadcastBatch([
    {
      topic: chatLiveChannelName(chatId),
      event,
      payload,
      private: false,
    },
  ]);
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

  const payload = event as unknown as Record<string, unknown>;
  const messages: RealtimeBroadcastMessage[] = [
    ...cleanDevices.map((d) => ({
      topic: deviceInboxChannelName(d),
      event: "notification",
      payload,
      private: false,
    })),
    ...cleanUsers.map((u) => ({
      topic: userInboxChannelName(u),
      event: "notification",
      payload,
      private: true,
    })),
  ];

  await sendRealtimeBroadcastBatch(messages);
}
