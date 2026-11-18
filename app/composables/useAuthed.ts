import { computed, onMounted } from "vue";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "~/utils/supabase";

let authSubscribed = false;

export function useAuthed() {
  const session = useState<Session | null>("mb-auth-session", () => null);
  const ready = useState<boolean>("mb-auth-ready", () => false);

  onMounted(() => {
    if (authSubscribed) return;
    authSubscribed = true;
    void supabase.auth.getSession().then(({ data }) => {
      session.value = data.session;
      ready.value = true;
    });
    supabase.auth.onAuthStateChange((_e, s) => {
      session.value = s;
      ready.value = true;
    });
  });

  const authed = computed(() => !!session.value);
  return { authed, session, ready };
}
