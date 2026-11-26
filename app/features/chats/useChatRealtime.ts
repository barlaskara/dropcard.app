import { onUnmounted, ref, watch, type Ref } from "vue";
import {
  chatLiveChannelName,
  type ChatKeepEventPayload,
  type NoteClaimedEventPayload,
} from "@dropnote/contracts";
import type { CachedChatMessage } from "~/utils/chat-cache";
import { getSupabaseClient } from "~/utils/supabase";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface UseChatRealtimeOptions {
  chatId: Ref<string>;
  deviceReady: Ref<boolean>;
  authed: Ref<boolean>;
  isOnline: Ref<boolean>;
  onSubscribedLoad: () => Promise<void>;
  onIncomingMessage: (msg: CachedChatMessage) => void;
  onNoteClaimed: (payload: NoteClaimedEventPayload) => void;
  onKeepUpdated: (payload: ChatKeepEventPayload) => void;
  onChatRemoved: () => void;
  onWindowFocusSync: () => void;
}

/**
 * Manages the per-thread Supabase Realtime broadcast/postgres_changes channel
 * and visibility/focus resynchronization for an active chat thread.
 */
export function useChatRealtime(options: UseChatRealtimeOptions) {
  const realtimeActive = ref(false);
  let channelRef: ReturnType<ReturnType<typeof getSupabaseClient>["channel"]> | null = null;

  watch(
    [options.chatId, options.deviceReady, options.authed],
    ([id, ready, isAuthed], _prev, onCleanup) => {
      if (!UUID_RE.test(id) || !ready) return;
      const supabase = getSupabaseClient();

      let channel = supabase
        .channel(chatLiveChannelName(id), { config: { broadcast: { self: false } } })
        .on("broadcast", { event: "message" }, ({ payload }) => {
          const row = payload as CachedChatMessage | undefined;
          if (!row?.id || !row.body) return;
          options.onIncomingMessage({
            id: row.id,
            sender_slot: row.sender_slot,
            body: row.body,
            created_at: row.created_at || new Date().toISOString(),
          });
        })
        .on("broadcast", { event: "note_claimed" }, ({ payload }) => {
          const data = payload as NoteClaimedEventPayload | undefined;
          if (data && data.chatId === id) {
            options.onNoteClaimed(data);
          }
        })
        .on("broadcast", { event: "keep_updated" }, ({ payload }) => {
          const data = payload as ChatKeepEventPayload | undefined;
          if (data && data.chatId === id) {
            options.onKeepUpdated(data);
          }
        })
        .on("broadcast", { event: "chat_removed" }, () => {
          options.onChatRemoved();
        });

      if (isAuthed) {
        channel = channel.on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "messages",
            filter: `chat_id=eq.${id}`,
          },
          (payload) => {
            const row = payload.new as CachedChatMessage | undefined;
            if (!row?.id || !row.body) return;
            options.onIncomingMessage({
              id: row.id,
              sender_slot: row.sender_slot,
              body: row.body,
              created_at: row.created_at || new Date().toISOString(),
            });
          },
        );
      }

      channel.subscribe((status) => {
        const connected = status === "SUBSCRIBED";
        realtimeActive.value = connected;
        if (connected) {
          void options.onSubscribedLoad();
        }
      });

      channelRef = channel;

      const handleVisibilitySync = () => {
        if (typeof document !== "undefined" && document.visibilityState === "visible") {
          options.onWindowFocusSync();
        }
      };
      window.addEventListener("focus", handleVisibilitySync);
      document.addEventListener("visibilitychange", handleVisibilitySync);

      onCleanup(() => {
        realtimeActive.value = false;
        channelRef = null;
        window.removeEventListener("focus", handleVisibilitySync);
        document.removeEventListener("visibilitychange", handleVisibilitySync);
        void supabase.removeChannel(channel);
      });
    },
    { immediate: true },
  );

  onUnmounted(() => {
    realtimeActive.value = false;
    channelRef = null;
  });

  function broadcastSentMessage(msg: CachedChatMessage) {
    if (!channelRef) return;
    void channelRef.send({
      type: "broadcast",
      event: "message",
      payload: msg,
    });
  }

  return {
    realtimeActive,
    broadcastSentMessage,
  };
}
