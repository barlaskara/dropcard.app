import { toast } from "vue-sonner";
import { apiPost } from "~/utils/api";
import { getSupabaseClient } from "~/utils/supabase";
import { clearUserBrowserCaches } from "~/utils/wipe-device";
import {
  rotateDeviceIdentity,
  setManualAuthTransition,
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
 * 4. Mints a fresh anonymous crypto display identity + fresh anonymous WebCrypto device.
 */
export function signOutAndRotateDevice(options?: SignOutOptions): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (inflightSignOut) return inflightSignOut;

  const signingOut = useState<boolean>("dn-signing-out", () => false);
  const signOutStage = useState<string>("dn-sign-out-stage", () => "");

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
        const { session } = useAuthed();
        session.value = null;
      } catch {
        // ignore
      }

      await clearUserBrowserCaches({ preserveTheme: true });

      signOutStage.value = "Rotating anonymous device…";
      // Re-generate fresh anonymous on-device crypto handle immediately
      try {
        const freshCrypto = await getOrCreateCryptoIdentity();
        const normalized = { ...freshCrypto, anonymity: freshCrypto.anonymity ?? 0.15 };
        saveCryptoIdentity(normalized);
        useMatchbox().completeOnboarding(normalized);
      } catch {
        // bootstrap watcher will also ensure crypto onboarding
      }

      // Register a brand-new anonymous device keypair & token on the server
      await rotateDeviceIdentity().catch(() => {});

      const message = options?.reasonToast ?? "Signed out — now using anonymous device mode";
      if (message) {
        toast.success(message);
      }

      if (options?.redirectTo !== null) {
        await navigateTo(options?.redirectTo ?? "/");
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
