import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "~~/shared/supabase/types";
import { createMockSupabaseClient } from "~~/shared/supabase/mock-db";
import { brokeredPreviewStorage } from "./previewAuthStorage";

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
    return createMockSupabaseClient() as unknown as SupabaseClient<Database>;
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
