import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "~~/shared/supabase/types";
import { brokeredPreviewStorage } from "./previewAuthStorage";

function createUnconfiguredClientStub(): SupabaseClient<Database> {
  const err = new Error("Supabase is not configured");
  const noopChannel = () => {
    const ch: any = {
      on: () => ch,
      subscribe: (cb?: (status: string) => void) => {
        cb?.("CHANNEL_ERROR");
        return ch;
      },
      send: async () => "error",
      unsubscribe: async () => "ok",
    };
    return ch;
  };

  return {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
      signOut: async () => ({ error: null }),
      signInWithOtp: async () => ({ data: { user: null, session: null }, error: err }),
      verifyOtp: async () => ({ data: { user: null, session: null }, error: err }),
      exchangeCodeForSession: async () => ({ data: { user: null, session: null }, error: err }),
      signInWithPassword: async () => ({ data: { user: null, session: null }, error: err }),
      signUp: async () => ({ data: { user: null, session: null }, error: err }),
      signInWithOAuth: async () => ({ data: { provider: "google", url: "" }, error: err }),
    },
    channel: noopChannel,
    removeChannel: async () => "ok",
    realtime: {
      setAuth: async () => {},
    },
    storage: {
      from: () => ({
        upload: async () => ({ data: null, error: err }),
        createSignedUrl: async () => ({ data: null, error: err }),
      }),
    },
  } as unknown as SupabaseClient<Database>;
}

function createSupabaseClient(): SupabaseClient<Database> {
  let url: string | undefined;
  let key: string | undefined;

  try {
    const config = useRuntimeConfig();
    url = (config.public?.supabaseUrl as string | undefined) || undefined;
    key = (config.public?.supabasePublishableKey as string | undefined) || undefined;
  } catch {
    // Fallback outside Nuxt context
  }

  if (!url) {
    url =
      (import.meta.env.NUXT_PUBLIC_SUPABASE_URL as string | undefined) ||
      (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
      (typeof process !== "undefined"
        ? process.env.NUXT_PUBLIC_SUPABASE_URL ||
          process.env.SUPABASE_URL ||
          process.env.VITE_SUPABASE_URL
        : undefined);
  }
  if (!key) {
    key =
      (import.meta.env.NUXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
      (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
      (typeof process !== "undefined"
        ? process.env.NUXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
          process.env.SUPABASE_PUBLISHABLE_KEY ||
          process.env.VITE_SUPABASE_PUBLISHABLE_KEY
        : undefined);
  }

  const isConfigured = Boolean(
    url && !url.includes("placeholder") && key && !key.includes("placeholder"),
  );

  if (!isConfigured) {
    return createUnconfiguredClientStub();
  }

  return createClient<Database>(url!, key!, {
    auth: {
      storage: brokeredPreviewStorage(),
      persistSession: true,
      autoRefreshToken: true,
    },
  });
}

let _supabase: ReturnType<typeof createSupabaseClient> | undefined;

export function getSupabaseClient(): SupabaseClient<Database> {
  if (!_supabase) _supabase = createSupabaseClient();
  return _supabase;
}

export const supabase = new Proxy({} as ReturnType<typeof createSupabaseClient>, {
  get(_, prop, receiver) {
    return Reflect.get(getSupabaseClient(), prop, receiver);
  },
});
