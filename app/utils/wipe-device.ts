import { clearAnonToken } from "./anon";
import { getSupabaseClient } from "./supabase";
import { createInitialState } from "~~/shared/matchbox/seed";
import { useMatchbox } from "~/composables/useMatchbox";
import { usePendingRequestCount } from "~/composables/usePendingRequestCount";

const LOCAL_KEYS_TO_REMOVE = [
  "matchbox.state.v2",
  "matchbox.state.v1",
  "matchbox.chat_messages.v1",
  "matchbox.anon_token",
  "matchbox.device_id",
  "matchbox_crypto_identity_v2",
  "matchbox.drop.guide.hidden",
];

function deleteIdentityIndexedDb(): Promise<void> {
  if (typeof indexedDB === "undefined") return Promise.resolve();
  return new Promise((resolve) => {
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
 * Permanently wipes all user-owned local data from the browser (localStorage,
 * IndexedDB device keys, Web Push subscription, Supabase session, and reactive state).
 */
export async function wipeAllDeviceData(): Promise<void> {
  if (typeof window === "undefined") return;

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        await sub.unsubscribe().catch(() => {});
      }
    }
  } catch {
    // ignore push unsubscribe errors
  }

  try {
    const supabase = getSupabaseClient();
    await supabase.auth.signOut().catch(() => {});
  } catch {
    // ignore signout errors
  }

  clearAnonToken();

  try {
    for (const key of LOCAL_KEYS_TO_REMOVE) {
      window.localStorage.removeItem(key);
    }
    // Remove any cached Supabase auth keys
    const allKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith("sb-") || k.startsWith("matchbox"))) {
        allKeys.push(k);
      }
    }
    for (const k of allKeys) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore storage errors
  }

  await deleteIdentityIndexedDb();

  try {
    const matchbox = useMatchbox();
    matchbox.setRemoteBalance(null);
    matchbox.setRemoteAvatar("cartoon", null);
    matchbox.state.value = createInitialState(matchbox.state.value.theme);
  } catch {
    // ignore composable reset errors outside Nuxt context
  }

  try {
    const pendingCount = usePendingRequestCount();
    pendingCount.value = 0;
  } catch {
    // ignore
  }
}
