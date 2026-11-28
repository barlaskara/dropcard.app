import { computed } from "vue";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "~/utils/supabase";

export function useAuthed() {
  const session = useState<Session | null>("mb-auth-session", () => null);
  const ready = useState<boolean>("mb-auth-ready", () => false);
  const authed = computed(() => !!session.value);
  return { authed, session, ready };
}

/**
 * Called once from `app/plugins/bootstrap.client.ts` to hydrate the optional
 * Supabase session and subscribe to auth state changes.
 */
export function initAuthed() {
  const { session, ready } = useAuthed();
  void supabase.auth
    .getSession()
    .then(({ data }) => {
      session.value = data.session;
      void supabase.realtime.setAuth(data.session?.access_token ?? null).catch(() => {});
      ready.value = true;
    })
    .catch(() => {
      ready.value = true;
    });
  supabase.auth.onAuthStateChange((_event, nextSession) => {
    session.value = nextSession;
    void supabase.realtime.setAuth(nextSession?.access_token ?? null).catch(() => {});
    ready.value = true;
  });
}
