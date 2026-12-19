import { onUnmounted, ref, watch, type Ref } from "vue";
import type { ChatKeepEventPayload, NoteClaimedEventPayload } from "@dropnote/contracts";
import { apiClient } from "~/adapters/web/apiClient";
import { realtimeClient, type RealtimeSubscription } from "~/adapters/web/realtimeClient";
import { getAnonToken } from "~/utils/anon";
import { subscribeNotificationsBroadcast } from "~/utils/broadcast-channel";
import type { CachedChatMessage } from "~/utils/chat-cache";
import { ApiClientError, getErrorStatusCode } from "~/utils/sanitize-error";
import { matchesChatNotificationUrl } from "./notificationRouting";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface UseChatRealtimeOptions {
  chatId: Ref<string>;
  deviceReady: Ref<boolean>;
  isOnline: Ref<boolean>;
  onSubscribedLoad: () => Promise<string | null | void>;
  onIncomingMessage: (msg: CachedChatMessage) => void;
  onNoteClaimed: (payload: NoteClaimedEventPayload) => void;
  onKeepUpdated: (payload: ChatKeepEventPayload) => void;
  onPeerLeft?: () => void;
  onTitleUpdated?: (title: string | null) => void;
  onArchiveUpdated?: (state: {
    archived: boolean;
    auto_archived: boolean;
    archived_at: string | null;
    auto_delete_at: string | null;
  }) => void;
  onChatRemoved: () => void;
  onWindowFocusSync: () => void;
}

/**
 * Manages portable per-thread realtime updates via Nitro adaptive cursor
 * polling (`POST /api/chats/poll`) behind `RealtimeClientPort`, paired with
 * Service Worker push wakeups and visibility/focus resynchronization.
 */
export function useChatRealtime(options: UseChatRealtimeOptions) {
  const realtimeActive = ref(false);
  let activeSub: RealtimeSubscription | null = null;
  let activeSeedCursor: ((iso: string | null | undefined) => void) | null = null;

  watch(
    [options.chatId, options.deviceReady],
    ([id, ready], _prev, onCleanup) => {
      if (!UUID_RE.test(id) || !ready) return;

      let disposed = false;
      let initialLoadDone = false;
      let latestCursorIso: string | undefined;
      let prevWaitingForJoin: boolean | null = null;
      let prevMyKeep: boolean | null = null;
      let prevTheirKeep: boolean | null = null;
      let prevKind: "note" | "contact" | null = null;
      let prevPeerLeft = false;
      let prevCustomTitle: string | null | undefined = undefined;
      let prevArchived: boolean | null = null;
      let prevAutoArchived: boolean | null = null;

      const seedCursor = (iso: string | null | undefined) => {
        if (!iso) return;
        if (!latestCursorIso || iso > latestCursorIso) {
          latestCursorIso = iso;
        }
      };
      activeSeedCursor = seedCursor;

      void options
        .onSubscribedLoad()
        .then((cursorIso) => {
          if (disposed) return;
          if (typeof cursorIso === "string") {
            seedCursor(cursorIso);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!disposed) initialLoadDone = true;
        });

      const sub = realtimeClient.subscribeChat({
        isOnline: options.isOnline,
        onConnectedChange: (connected) => {
          if (!disposed) realtimeActive.value = connected;
        },
        onResumeSync: () => {
          if (!disposed) options.onWindowFocusSync();
        },
        onPoll: async () => {
          if (disposed || !initialLoadDone) return false;
          try {
            const res = await apiClient.chats.poll({
              chatId: id,
              since: latestCursorIso,
              anonToken: getAnonToken() || undefined,
            });
            if (disposed) return false;

            let hadChanges = false;
            if (res.messages.length > 0) {
              hadChanges = true;
              for (const msg of res.messages) {
                const cursorIso =
                  msg.updated_at || msg.deleted_at || msg.edited_at || msg.created_at;
                if (!latestCursorIso || cursorIso > latestCursorIso) {
                  latestCursorIso = cursorIso;
                }
                options.onIncomingMessage({
                  id: msg.id,
                  sender_slot: msg.sender_slot,
                  body: msg.body,
                  created_at: msg.created_at,
                  edited_at: msg.edited_at ?? null,
                  deleted_at: msg.deleted_at ?? null,
                  updated_at: msg.updated_at,
                });
              }
            }

            if (prevWaitingForJoin === true && res.chat.waiting_for_join === false) {
              hadChanges = true;
              options.onNoteClaimed({
                chatId: id,
                waiting_for_join: false,
                expires_at: res.chat.expires_at,
              });
            }
            prevWaitingForJoin = res.chat.waiting_for_join;

            const keepChanged =
              prevKind !== null &&
              (prevKind !== res.chat.kind ||
                prevMyKeep !== res.chat.my_keep ||
                prevTheirKeep !== res.chat.their_keep);

            if (keepChanged) {
              hadChanges = true;
              const mySlot = res.role;
              const keepA = mySlot === "a" ? res.chat.my_keep : res.chat.their_keep;
              const keepB = mySlot === "a" ? res.chat.their_keep : res.chat.my_keep;
              const actorSlot = prevTheirKeep !== res.chat.their_keep ? (mySlot === "a" ? "b" : "a") : mySlot;
              options.onKeepUpdated({
                chatId: id,
                kind: res.chat.kind,
                keep_a: keepA,
                keep_b: keepB,
                actorSlot,
              });
            }
            prevKind = res.chat.kind;
            prevMyKeep = res.chat.my_keep;
            prevTheirKeep = res.chat.their_keep;

            if (!prevPeerLeft && res.chat.peer_left) {
              hadChanges = true;
              prevPeerLeft = true;
              options.onPeerLeft?.();
            } else {
              prevPeerLeft = res.chat.peer_left;
            }

            if (prevCustomTitle !== undefined && prevCustomTitle !== res.chat.custom_title) {
              hadChanges = true;
              options.onTitleUpdated?.(res.chat.custom_title);
            }
            prevCustomTitle = res.chat.custom_title;

            if (
              prevArchived !== null &&
              (prevArchived !== res.chat.archived || prevAutoArchived !== res.chat.auto_archived)
            ) {
              hadChanges = true;
              options.onArchiveUpdated?.({
                archived: res.chat.archived,
                auto_archived: res.chat.auto_archived,
                archived_at: res.chat.archived_at,
                auto_delete_at: res.chat.auto_delete_at,
              });
            }
            prevArchived = res.chat.archived;
            prevAutoArchived = res.chat.auto_archived;

            return hadChanges;
          } catch (err) {
            const status = getErrorStatusCode(err);
            const isExpired = err instanceof ApiClientError && err.isExpired;
            if (status === 404 || status === 410 || status === 403 || isExpired) {
              options.onChatRemoved();
              sub.dispose();
            }
            return false;
          }
        },
      });

      activeSub = sub;

      const handlePushSignal = (data: unknown) => {
        const msg = data as { kind?: string; url?: string } | null;
        if (msg?.kind === "push-received" || msg?.kind === "notification-clicked") {
          if (matchesChatNotificationUrl(id, msg.url)) {
            sub.nudge();
          }
        }
      };

      const onSwMessage = (ev: MessageEvent) => {
        handlePushSignal(ev.data);
      };

      const unsubscribeBc = subscribeNotificationsBroadcast(handlePushSignal);

      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        navigator.serviceWorker.addEventListener("message", onSwMessage);
      }

      onCleanup(() => {
        disposed = true;
        if (activeSub === sub) activeSub = null;
        if (activeSeedCursor === seedCursor) activeSeedCursor = null;
        sub.dispose();
        unsubscribeBc();
        if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
          navigator.serviceWorker.removeEventListener("message", onSwMessage);
        }
      });
    },
    { immediate: true },
  );

  onUnmounted(() => {
    realtimeActive.value = false;
    activeSub?.dispose();
    activeSub = null;
    activeSeedCursor = null;
  });

  return {
    realtimeActive,
    nudgeRealtime: () => activeSub?.nudge(),
    seedCursor: (iso: string | null | undefined) => activeSeedCursor?.(iso),
  };
}
