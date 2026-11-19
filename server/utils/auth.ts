import type { H3Event } from "h3";
import { getHeader } from "h3";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../shared/supabase/types";
import { createMockSupabaseClient } from "../../shared/supabase/mock-db";

export interface SupabaseAuthContext {
  supabase: SupabaseClient<Database>;
  userId: string;
  email: string | null;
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
    throw createError({
      statusCode: 401,
      statusMessage: "Sign in required to access this feature.",
    });
  }
  if (!authHeader.startsWith("Bearer ")) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized: Invalid authorization scheme.",
    });
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    throw createError({
      statusCode: 401,
      statusMessage: "Sign in required to access this feature.",
    });
  }

  if (!isConfigured) {
    if (process.env.NODE_ENV === "production") {
      throw createError({
        statusCode: 503,
        statusMessage: "Authentication service is not configured.",
      });
    }
    const mockClient = createMockSupabaseClient() as unknown as SupabaseClient<Database>;
    // Only accept explicit mock-dev tokens minted by mock-db in local dev
    if (!token.startsWith("mock-session-")) {
      throw createError({
        statusCode: 401,
        statusMessage: "Sign in required to access this feature.",
      });
    }
    const userId = token.slice("mock-session-".length, "mock-session-".length + 36) || "mock-authed-user";
    return {
      supabase: mockClient,
      userId,
      email: null,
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

  // Verify token server-side with Supabase Auth (catches revoked/expired sessions)
  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (!userErr && userData?.user?.id) {
    return {
      supabase,
      userId: userData.user.id,
      email: userData.user.email ?? null,
      claims: { sub: userData.user.id },
    };
  }

  // Fallback to JWT claim verification if getUser fails transiently
  const { data: claimsData, error: claimsErr } = await supabase.auth.getClaims(token);
  if (claimsErr || !claimsData?.claims || !claimsData.claims.sub) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized: Session expired or invalid. Please sign in again.",
    });
  }

  return {
    supabase,
    userId: claimsData.claims.sub,
    email: typeof claimsData.claims.email === "string" ? claimsData.claims.email : null,
    claims: claimsData.claims as { sub: string },
  };
}

/**
 * Verifies an optional Supabase Bearer token if present on the request.
 * Returns null when the user is anonymous (no Authorization header) or token is invalid.
 */
export async function getOptionalSupabaseAuth(event: H3Event): Promise<SupabaseAuthContext | null> {
  const authHeader = getHeader(event, "authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  try {
    return await requireSupabaseAuth(event);
  } catch {
    return null;
  }
}
