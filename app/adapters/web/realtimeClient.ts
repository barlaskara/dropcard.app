import { watch, type Ref } from "vue";

export interface RealtimeSubscription {
  nudge(): void;
  dispose(): void;
}

export interface RealtimeClientPort {
  subscribeChat(options: {
    isOnline: Ref<boolean>;
    onPoll: () => Promise<boolean>;
    onConnectedChange: (connected: boolean) => void;
    onResumeSync: () => void;
  }): RealtimeSubscription;
  subscribeInbox(options: {
    isOnline: Ref<boolean>;
    onSync: () => Promise<void>;
    onConnectedChange: (connected: boolean) => void;
  }): RealtimeSubscription;
}

const CHAT_ACTIVE_POLL_MS = 2_500;
const CHAT_WARM_POLL_MS = 5_000;
const CHAT_IDLE_POLL_MS = 8_000;
const INBOX_FOREGROUND_POLL_MS = 25_000;

function withJitter(baseMs: number, ratio = 0.15): number {
  const factor = 1 + (Math.random() * 2 - 1) * ratio;
  return Math.max(500, Math.round(baseMs * factor));
}

function isTabVisible(): boolean {
  if (typeof document === "undefined") return true;
  return document.visibilityState === "visible";
}

export function createAdaptivePollingRealtimeClient(): RealtimeClientPort {
  return {
    subscribeChat({ isOnline, onPoll, onConnectedChange, onResumeSync }) {
      let disposed = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let inFlight = false;
      let idleStreak = 0;
      let lastResumeAt = 0;

      const clearTimer = () => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      };

      const nextIntervalMs = () => {
        if (idleStreak >= 8) return CHAT_IDLE_POLL_MS;
        if (idleStreak >= 4) return CHAT_WARM_POLL_MS;
        return CHAT_ACTIVE_POLL_MS;
      };

      const schedule = () => {
        clearTimer();
        if (disposed || !isOnline.value || !isTabVisible()) return;
        timer = setTimeout(() => {
          timer = null;
          void tick();
        }, withJitter(nextIntervalMs()));
      };

      const tick = async () => {
        if (disposed || !isOnline.value || !isTabVisible() || inFlight) {
          schedule();
          return;
        }
        inFlight = true;
        try {
          const hadChanges = await onPoll();
          idleStreak = hadChanges ? 0 : idleStreak + 1;
          onConnectedChange(isOnline.value);
        } catch {
          idleStreak += 1;
        } finally {
          inFlight = false;
          schedule();
        }
      };

      const nudge = () => {
        if (disposed) return;
        idleStreak = 0;
        clearTimer();
        if (isOnline.value && isTabVisible()) {
          void tick();
        }
      };

      const handleResume = (force = false) => {
        if (disposed || !isOnline.value) return;
        const now = Date.now();
        if (!force && now - lastResumeAt < 1_500) return;
        lastResumeAt = now;
        onConnectedChange(true);
        onResumeSync();
        nudge();
      };

      const onVisibilityChange = () => {
        if (isTabVisible()) {
          handleResume(false);
        } else {
          clearTimer();
        }
      };
      const onFocus = () => handleResume(false);
      const onPageShow = (ev: PageTransitionEvent) => {
        if (ev.persisted) handleResume(true);
      };

      if (typeof window !== "undefined") {
        window.addEventListener("focus", onFocus);
        window.addEventListener("pageshow", onPageShow);
        document.addEventListener("visibilitychange", onVisibilityChange);
      }

      let onlineWatchInitialized = false;
      const stopOnlineWatch = watch(
        isOnline,
        (online) => {
          onConnectedChange(online);
          if (!onlineWatchInitialized) {
            onlineWatchInitialized = true;
            if (online) {
              schedule();
            } else {
              clearTimer();
            }
            return;
          }
          if (online) {
            handleResume(true);
          } else {
            clearTimer();
          }
        },
        { immediate: true },
      );

      return {
        nudge,
        dispose() {
          disposed = true;
          clearTimer();
          stopOnlineWatch();
          onConnectedChange(false);
          if (typeof window !== "undefined") {
            window.removeEventListener("focus", onFocus);
            window.removeEventListener("pageshow", onPageShow);
            document.removeEventListener("visibilitychange", onVisibilityChange);
          }
        },
      };
    },

    subscribeInbox({ isOnline, onSync, onConnectedChange }) {
      let disposed = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let lastSyncTriggeredAt = 0;

      const clearInboxTimer = () => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      };

      const runSync = (force = false) => {
        if (disposed || !isOnline.value || !isTabVisible()) return;
        const now = Date.now();
        if (!force && now - lastSyncTriggeredAt < 1_500) return;
        lastSyncTriggeredAt = now;
        void onSync();
      };

      const startTimer = () => {
        clearInboxTimer();
        if (disposed || !isOnline.value || !isTabVisible()) return;
        timer = setTimeout(() => {
          timer = null;
          runSync(true);
          startTimer();
        }, withJitter(INBOX_FOREGROUND_POLL_MS));
      };

      const onVisibilityChange = () => {
        if (isTabVisible()) {
          runSync(false);
          startTimer();
        } else {
          clearInboxTimer();
        }
      };

      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", onVisibilityChange);
      }

      const stopOnlineWatch = watch(
        isOnline,
        (online) => {
          onConnectedChange(online);
          if (online) {
            runSync(true);
            startTimer();
          } else {
            clearInboxTimer();
          }
        },
        { immediate: true },
      );

      return {
        nudge() {
          if (disposed || !isOnline.value) return;
          runSync(false);
        },
        dispose() {
          disposed = true;
          clearInboxTimer();
          stopOnlineWatch();
          onConnectedChange(false);
          if (typeof document !== "undefined") {
            document.removeEventListener("visibilitychange", onVisibilityChange);
          }
        },
      };
    },
  };
}

export const realtimeClient: RealtimeClientPort = createAdaptivePollingRealtimeClient();
