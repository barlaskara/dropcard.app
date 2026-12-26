import { clearAllChatCaches, deleteChatCacheDatabase } from "./chat-cache";
import { postNotificationsBroadcast } from "./broadcast-channel";
import { clearAllViewCaches } from "./view-cache";
import { clearStoredUserLocation } from "~/features/location/useUserLocation";
import {
  CHAT_DRAFTS_STORAGE_KEY,
  clearAllChatDrafts,
  resetChatDraftsState,
} from "~/features/chats/chatDrafts";
import { clearDeviceIdentityStorage } from "./device-identity";
import { getActiveNuxtApp, runInNuxtContext } from "./nuxt-context";
import { authClient } from "~/adapters/web/authClient";
import { createInitialState } from "~~/shared/matchbox/seed";
import { setAuthSessionState } from "~/composables/useAuthed";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useMatchbox } from "~/composables/useMatchbox";
import { useTheme } from "~/composables/useTheme";
import { useNotifications } from "~/composables/useNotifications";
import { usePendingRequestCount } from "~/composables/usePendingRequestCount";
import { detachBrowserPushSubscription } from "~/composables/usePushNotifications";

const USER_CACHE_KEYS = [
  "matchbox.chat_messages.v1",
  "matchbox.anon_token",
  "matchbox.device_id",
  "matchbox_crypto_identity_v2",
  "matchbox.sync_dismissed_chats.v1",
  "dropnote.notifications.v1",
  "dropnote.chats_snapshot.v1",
  CHAT_DRAFTS_STORAGE_KEY,
] as const;

const DEVICE_WIPE_EXTRA_KEYS = [
  "matchbox.state.v2",
  "matchbox.state.v1",
  "matchbox.drop.guide.hidden",
] as const;

const LOCAL_KEYS_TO_REMOVE = [...DEVICE_WIPE_EXTRA_KEYS, ...USER_CACHE_KEYS];

function broadcastCloseChatDb(): void {
  postNotificationsBroadcast({ kind: "close-chat-db" });
}

async function clearAndDeleteIdentityIndexedDb(): Promise<void> {
  await clearDeviceIdentityStorage();
  if (typeof indexedDB === "undefined") return;

  await new Promise<void>((resolve) => {
    try {
      const req = indexedDB.deleteDatabase("matchbox-identity");
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Clears all user-specific local browser caches (auth tokens optional, notifications,
 * offline chat message caches, Radar history/presence) while allowing sign-out flows
 * to preserve UI theme preference.
 */
export async function clearUserBrowserCaches(options?: { preserveTheme?: boolean }): Promise<void> {
  if (typeof window === "undefined") return;
  const nuxtApp = getActiveNuxtApp();

  await clearAllChatCaches();
  clearAllViewCaches();
  clearStoredUserLocation();
  clearAllChatDrafts();

  try {
    for (const key of USER_CACHE_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore localStorage errors
  }

  await clearDeviceIdentityStorage();

  runInNuxtContext(() => {
    try {
      const { deviceId, ready } = useDeviceIdentity();
      deviceId.value = null;
      ready.value = false;
    } catch {
      // ignore
    }

    try {
      const matchbox = useMatchbox();
      const preservedTheme = options?.preserveTheme ? matchbox.state.value.theme : undefined;
      matchbox.setRemoteBalance(null);
      matchbox.setRemoteAvatar("cartoon", null);
      matchbox.state.value = createInitialState(preservedTheme);
    } catch {
      // ignore composable reset errors outside Nuxt context
    }

    try {
      const { resetNotifications } = useNotifications();
      resetNotifications();
    } catch {
      // ignore
    }

    try {
      resetChatDraftsState();
    } catch {
      // ignore
    }

    try {
      const pendingCount = usePendingRequestCount();
      pendingCount.value = 0;
    } catch {
      // ignore
    }
  }, nuxtApp);
}

/**
 * Permanently wipes all user-owned local data from the browser (localStorage,
 * sessionStorage, Cache Storage, IndexedDB device keys, Web Push subscription,
 * Better Auth session, and reactive composables).
 */
export async function wipeAllDeviceData(): Promise<void> {
  if (typeof window === "undefined") return;
  const nuxtApp = getActiveNuxtApp();

  await detachBrowserPushSubscription({ markUserPaused: false });

  try {
    await authClient.signOut().catch(() => {});
  } catch {
    // ignore signout errors
  }

  try {
    for (const key of LOCAL_KEYS_TO_REMOVE) {
      window.localStorage.removeItem(key);
    }
    const allKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith("sb-") || k.startsWith("matchbox") || k.startsWith("dropnote"))) {
        allKeys.push(k);
      }
    }
    for (const k of allKeys) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore localStorage errors
  }

  try {
    window.sessionStorage.clear();
  } catch {
    // ignore sessionStorage errors
  }

  try {
    if ("caches" in window) {
      const cacheNames = await window.caches.keys();
      await Promise.all(cacheNames.map((name) => window.caches.delete(name)));
    }
  } catch {
    // ignore Cache Storage errors
  }

  broadcastCloseChatDb();
  await clearAllChatCaches();
  clearAllViewCaches();
  clearAllChatDrafts();
  await deleteChatCacheDatabase();
  await clearAndDeleteIdentityIndexedDb();

  runInNuxtContext(() => {
    try {
      setAuthSessionState(null, true);
    } catch {
      // ignore
    }

    try {
      const { deviceId, ready } = useDeviceIdentity();
      deviceId.value = null;
      ready.value = false;
    } catch {
      // ignore
    }

    try {
      const matchbox = useMatchbox();
      matchbox.setRemoteBalance(null);
      matchbox.setRemoteAvatar("cartoon", null);
      matchbox.state.value = createInitialState();
      const { resetTheme } = useTheme();
      resetTheme();
    } catch {
      // ignore composable reset errors outside Nuxt context
    }

    try {
      const { resetNotifications } = useNotifications();
      resetNotifications();
    } catch {
      // ignore
    }

    try {
      resetChatDraftsState();
    } catch {
      // ignore
    }

    try {
      const pendingCount = usePendingRequestCount();
      pendingCount.value = 0;
    } catch {
      // ignore
    }
  }, nuxtApp);
}
