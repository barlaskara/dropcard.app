import type { H3Event } from "h3";
import { getHeader } from "h3";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../shared/supabase/types";
import { createMockSupabaseClient } from "../../shared/supabase/mock-db";

export interface SupabaseAuthContext {
  supabase: SupabaseClient<Database>;
  userId: string;
  claims: { sub: string };
}

export async function requireSupabaseAuth(event: H3Event): Promise<SupabaseAuthContext> {
  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.NUXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NUXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  const isConfigured = Boolean(
    supabaseUrl &&
      !supabaseUrl.includes("placeholder") &&
      supabaseKey &&
      !supabaseKey.includes("placeholder"),
  );

  const authHeader = getHeader(event, "authorization");
  if (!authHeader) {
    throw createError({ statusCode: 401, statusMessage: "Unauthorized: No authorization header provided" });
  }
  if (!authHeader.startsWith("Bearer ")) {
    throw createError({ statusCode: 401, statusMessage: "Unauthorized: Only Bearer tokens are supported" });
  }
  const token = authHeader.replace("Bearer ", "").trim();
  if (!token) {
    throw createError({ statusCode: 401, statusMessage: "Unauthorized: No token provided" });
  }

  if (!isConfigured) {
    const mockClient = createMockSupabaseClient() as unknown as SupabaseClient<Database>;
    const userId = token.length > 30 ? token.slice(0, 36) : "mock-authed-user";
    return {
      supabase: mockClient,
      userId,
      claims: { sub: userId },
    };
  }

  const supabase = createClient<Database>(supabaseUrl!, supabaseKey!, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data?.claims || !data.claims.sub) {
    throw createError({ statusCode: 401, statusMessage: "Unauthorized: Invalid token" });
  }

  return {
    supabase,
    userId: data.claims.sub,
    claims: data.claims as { sub: string },
  };
}
