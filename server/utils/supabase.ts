import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../shared/supabase/types";

export function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; message?: unknown };
  const code = typeof e.code === "string" ? e.code : "";
  const msg = typeof e.message === "string" ? e.message.toLowerCase() : "";
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    msg.includes("could not find the table") ||
    msg.includes("schema cache") ||
    (msg.includes("relation") && msg.includes("does not exist"))
  );
}

function createUnconfiguredQueryStub() {
  const errorResult = {
    data: null,
    error: { message: "Supabase is not configured" },
    count: 0,
  };
  const target = {};
  const proxy: unknown = new Proxy(target, {
    get(_, prop) {
      if (prop === "then") {
        return (onfulfilled?: (v: any) => any, onrejected?: (r: any) => any) =>
          Promise.resolve(errorResult).then(onfulfilled, onrejected);
      }
      if (prop === "catch" || prop === "finally") {
        return (...args: any[]) => (Promise.resolve(errorResult) as any)[prop](...args);
      }
      if (typeof prop === "string") {
        return () => proxy;
      }
      return undefined;
    },
  });
  return proxy;
}

function createUnconfiguredSupabaseStub(): SupabaseClient<Database> {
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
    from: () => createUnconfiguredQueryStub(),
    rpc: async () => ({
      data: null,
      error: { message: "Supabase is not configured" },
    }),
    channel: noopChannel,
    removeChannel: async () => "ok",
    auth: {
      admin: {
        deleteUser: async () => ({
          data: { user: null },
          error: { message: "Supabase is not configured" },
        }),
      },
    },
  } as unknown as SupabaseClient<Database>;
}

function createSupabaseAdminClient(): SupabaseClient<Database> {
  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.NUXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const isConfigured = Boolean(
    supabaseUrl &&
      !supabaseUrl.includes("placeholder") &&
      serviceRoleKey &&
      !serviceRoleKey.includes("placeholder"),
  );

  if (!isConfigured) {
    return createUnconfiguredSupabaseStub();
  }

  return createClient<Database>(supabaseUrl!, serviceRoleKey!, {
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

let _supabaseAdmin: ReturnType<typeof createSupabaseAdminClient> | undefined;

export const supabaseAdmin = new Proxy({} as ReturnType<typeof createSupabaseAdminClient>, {
  get(_, prop, receiver) {
    if (!_supabaseAdmin) _supabaseAdmin = createSupabaseAdminClient();
    return Reflect.get(_supabaseAdmin, prop, receiver);
  },
});
