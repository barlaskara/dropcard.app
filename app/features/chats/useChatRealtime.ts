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
  isOnline: Ref<boolean>;
  onSubscribedLoad: () => Promise<void>;
  onIncomingMessage: (msg: CachedChatMessage) => void;
  onNoteClaimed: (payload: NoteClaimedEventPayload) => void;
  onKeepUpdated: (payload: ChatKeepEventPayload) => void;
  onChatRemoved: () => void;
  onWindowFocusSync: () => void;
}

/**
 * Manages the per-thread Supabase Realtime broadcast channel, exponential
 * backoff reconnection, and visibility/focus/pageshow resynchronization for an
 * active chat thread.
 */
export function useChatRealtime(options: UseChatRealtimeOptions) {
  const realtimeActive = ref(false);
  let channelRef: ReturnType<ReturnType<typeof getSupabaseClient>["channel"]> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempt = 0;
  let lastResumeAt = 0;
  let resubscribeFn: (() => void) | null = null;

  watch(
    [options.chatId, options.deviceReady],
    ([id, ready], _prev, onCleanup) => {
      if (!UUID_RE.test(id) || !ready) return;
      const supabase = getSupabaseClient();
      let disposed = false;
      let subscribeGen = 0;

      const clearReconnectTimer = () => {
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
      };

      const teardownChannel = () => {
        subscribeGen += 1;
        clearReconnectTimer();
        if (channelRef) {
          const prevChannel = channelRef;
          channelRef = null;
          void supabase.removeChannel(prevChannel);
        }
        realtimeActive.value = false;
      };

      const scheduleReconnect = () => {
        if (disposed || !options.isOnline.value || reconnectTimer) return;
        const delayMs = Math.min(30_000, 2_000 * 2 ** reconnectAttempt);
        reconnectAttempt = Math.min(reconnectAttempt + 1, 5);
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          if (!disposed && options.isOnline.value) {
            void subscribeChannel();
          }
        }, delayMs);
      };

      const subscribeChannel = async () => {
        if (disposed) return;
        const gen = ++subscribeGen;
        clearReconnectTimer();
        const prevChannel = channelRef;
        channelRef = null;
        realtimeActive.value = false;

        if (prevChannel) {
          await supabase.removeChannel(prevChannel).catch(() => {});
        }
        if (disposed || gen !== subscribeGen) return;

        const channel = supabase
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

        channelRef = channel;

        channel.subscribe((status) => {
          if (disposed || gen !== subscribeGen || channelRef !== channel) return;
          if (status === "SUBSCRIBED") {
            realtimeActive.value = true;
            reconnectAttempt = 0;
            clearReconnectTimer();
            void options.onSubscribedLoad();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            realtimeActive.value = false;
            scheduleReconnect();
          }
        });
      };

      resubscribeFn = () => {
        void subscribeChannel();
      };
      void subscribeChannel();

      const handleResume = (forceReconnect = false) => {
        if (disposed || !options.isOnline.value) return;
        const now = Date.now();
        if (!forceReconnect && now - lastResumeAt < 1_500) return;
        lastResumeAt = now;

        if (!realtimeActive.value || channelRef?.state !== "joined") {
          reconnectAttempt = 0;
          void subscribeChannel();
        } else {
          options.onWindowFocusSync();
        }
      };

      const handleVisibilitySync = () => {
        if (typeof document !== "undefined" && document.visibilityState === "visible") {
          handleResume(false);
        }
      };
      const handleFocusSync = () => handleResume(false);
      const handlePageShow = (ev: PageTransitionEvent) => {
        if (ev.persisted) {
          handleResume(true);
        }
      };

      window.addEventListener("focus", handleFocusSync);
      window.addEventListener("pageshow", handlePageShow);
      document.addEventListener("visibilitychange", handleVisibilitySync);

      onCleanup(() => {
        disposed = true;
        resubscribeFn = null;
        window.removeEventListener("focus", handleFocusSync);
        window.removeEventListener("pageshow", handlePageShow);
        document.removeEventListener("visibilitychange", handleVisibilitySync);
        teardownChannel();
      });
    },
    { immediate: true },
  );

  watch(options.isOnline, (online, prev) => {
    if (online && prev === false && resubscribeFn) {
      if (!realtimeActive.value || channelRef?.state !== "joined") {
        reconnectAttempt = 0;
        resubscribeFn();
      }
    }
  });

  onUnmounted(() => {
    realtimeActive.value = false;
    resubscribeFn = null;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    channelRef = null;
  });

  return {
    realtimeActive,
  };
}
