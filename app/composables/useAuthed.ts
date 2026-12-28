import { computed } from "vue";
import type { AuthFeatureFlagsDto, AuthSessionUserDto } from "@dropnote/contracts";
import { apiClient } from "~/adapters/web/apiClient";
import { invalidateCachedProfile } from "~/features/profile/useCachedProfile";
import { invalidateViewCachePrefix } from "~/utils/view-cache";

export interface AppAuthSession {
  user: AuthSessionUserDto;
}

const AUTH_CHANNEL_NAME = "dropnote-auth";
let authBc: BroadcastChannel | null = null;
let inflightRefresh: Promise<AppAuthSession | null> | null = null;

function getAuthBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  if (!authBc) {
    try {
      authBc = new BroadcastChannel(AUTH_CHANNEL_NAME);
    } catch {
      authBc = null;
    }
  }
  return authBc;
}

export function useAuthed() {
  const session = useState<AppAuthSession | null>("mb-auth-session", () => null);
  const ready = useState<boolean>("mb-auth-ready", () => false);
  const features = useState<AuthFeatureFlagsDto>("mb-auth-features", () => ({
    radarSpaces: false,
    hostMode: false,
  }));
  const user = computed(() => session.value?.user ?? null);
  const authed = computed(() => Boolean(session.value?.user?.id));
  const canAccessRadarSpaces = computed(() => features.value.radarSpaces);
  const canAccessHostMode = computed(() => features.value.radarSpaces && features.value.hostMode);
  const userRadarEnabled = computed(() => Boolean(session.value?.user?.radarEnabled));
  return {
    authed,
    session,
    user,
    ready,
    features,
    canAccessRadarSpaces,
    canAccessHostMode,
    userRadarEnabled,
  };
}

export async function setUserRadarEnabled(enabled: boolean): Promise<void> {
  await apiClient.profile.update({ radarEnabled: enabled });
  invalidateCachedProfile();
  if (!enabled) {
    invalidateViewCachePrefix("radar:");
  }
  const { session } = useAuthed();
  if (session.value?.user) {
    session.value = {
      ...session.value,
      user: { ...session.value.user, radarEnabled: enabled },
    };
  }
  await refreshAuthSession(true);
}

export function setAuthSessionState(next: AppAuthSession | null, broadcast = false): void {
  const { session, ready, features } = useAuthed();
  session.value = next;
  ready.value = true;
  if (!next) {
    features.value = { radarSpaces: false, hostMode: false };
  }
  if (broadcast) {
    try {
      getAuthBroadcastChannel()?.postMessage({ kind: "auth-changed" });
    } catch {
      // ignore BroadcastChannel errors
    }
  }
}

export function refreshAuthSession(broadcast = false): Promise<AppAuthSession | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (inflightRefresh) return inflightRefresh;

  const { session, ready, features } = useAuthed();
  inflightRefresh = apiClient.auth
    .session()
    .then((res) => {
      const next = res.authenticated && res.user ? { user: res.user } : null;
      session.value = next;
      features.value = res.features ?? { radarSpaces: false, hostMode: false };
      ready.value = true;
      if (broadcast) {
        try {
          getAuthBroadcastChannel()?.postMessage({ kind: "auth-changed" });
        } catch {
          // ignore
        }
      }
      return next;
    })
    .catch(() => {
      ready.value = true;
      return session.value;
    })
    .finally(() => {
      inflightRefresh = null;
    });

  return inflightRefresh;
}

/**
 * Called once from `app/plugins/bootstrap.client.ts` to hydrate the server-backed
 * Better Auth session and subscribe to cross-tab auth transitions.
 */
export function initAuthed(): void {
  void refreshAuthSession(false);

  const bc = getAuthBroadcastChannel();
  if (bc) {
    bc.onmessage = (ev) => {
      const msg = ev.data as { kind?: string } | null;
      if (msg?.kind === "auth-changed") {
        void refreshAuthSession(false);
      }
    };
  }
}
