import { toast } from "vue-sonner";
import { apiPost } from "~/utils/api";
import { getActiveNuxtApp, runInNuxtContext, safeNavigateTo } from "~/utils/nuxt-context";
import { getSupabaseClient } from "~/utils/supabase";
import { clearUserBrowserCaches } from "~/utils/wipe-device";
import {
  rotateDeviceIdentity,
  setManualAuthTransition,
  useDeviceIdentity,
} from "~/composables/useDeviceIdentity";
import { useAuthed } from "~/composables/useAuthed";
import { useMatchbox } from "~/composables/useMatchbox";
import { getOrCreateCryptoIdentity, saveCryptoIdentity } from "~~/shared/identity/identity";

export type SignOutOptions = {
  reasonToast?: string;
  redirectTo?: string | null;
};

let inflightSignOut: Promise<void> | null = null;

/**
 * Shared sign-out flow used across Profile, Account, and remote revocation handlers:
 * 1. Unsubscribes browser Web Push on this browser.
 * 2. Calls server per-device logout (clears HttpOnly cookie, leaves email data intact,
 *    and keeps any other signed-in devices of this account logged in).
 * 3. Signs out local Supabase session & wipes email-scoped caches in browser storage.
 * 4. On modern browsers, mints a fresh anonymous identity + WebCrypto device.
 *    On legacy browsers where anonymous mode is disabled, prompts email sign-in.
 */
export function signOutAndRotateDevice(options?: SignOutOptions): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (inflightSignOut) return inflightSignOut;

  const nuxtApp = getActiveNuxtApp();
  const signingOut = runInNuxtContext(() => useState<boolean>("dn-signing-out", () => false), nuxtApp);
  const signOutStage = runInNuxtContext(() => useState<string>("dn-sign-out-stage", () => ""), nuxtApp);
  const authedState = runInNuxtContext(() => useAuthed(), nuxtApp);
  const matchbox = runInNuxtContext(() => useMatchbox(), nuxtApp);
  const { anonSupported, deviceId } = runInNuxtContext(() => useDeviceIdentity(), nuxtApp);

  signingOut.value = true;
  signOutStage.value = "Signing out…";

  inflightSignOut = (async () => {
    setManualAuthTransition(true);
    try {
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

      // Detach device session server-side while Supabase Bearer is still attached
      signOutStage.value = "Detaching device…";
      try {
        await apiPost("/api/device/logout-session", {});
      } catch {
        // continue cleanly even if offline or cookie already expired
      }

      signOutStage.value = "Clearing local data…";
      try {
        const supabase = getSupabaseClient();
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // ignore
      }

      try {
        authedState.session.value = null;
      } catch {
        // ignore
      }

      await clearUserBrowserCaches({ preserveTheme: true });

      if (anonSupported.value) {
        signOutStage.value = "Rotating anonymous device…";
        // Re-generate fresh anonymous on-device crypto handle immediately
        try {
          const freshCrypto = await getOrCreateCryptoIdentity();
          const normalized = { ...freshCrypto, anonymity: freshCrypto.anonymity ?? 0.15 };
          saveCryptoIdentity(normalized);
          matchbox.completeOnboarding(normalized);
        } catch {
          // bootstrap watcher will also ensure crypto onboarding
        }

        // Register a brand-new anonymous device keypair & token on the server
        await runInNuxtContext(() => rotateDeviceIdentity(), nuxtApp).catch(() => {});

        const message = options?.reasonToast ?? "Signed out — now using anonymous device mode";
        if (message) {
          toast.success(message);
        }

        if (options?.redirectTo !== null) {
          await safeNavigateTo(options?.redirectTo ?? "/", undefined, nuxtApp);
        }
      } else {
        deviceId.value = null;
        await runInNuxtContext(() => rotateDeviceIdentity(), nuxtApp).catch(() => {});

        const message = options?.reasonToast ?? "Signed out — sign in with your email to continue";
        if (message) {
          toast.success(message);
        }

        if (options?.redirectTo !== null) {
          await safeNavigateTo(options?.redirectTo ?? "/auth", undefined, nuxtApp);
        }
      }
    } finally {
      setManualAuthTransition(false);
      signingOut.value = false;
      signOutStage.value = "";
      inflightSignOut = null;
    }
  })();

  return inflightSignOut;
}
