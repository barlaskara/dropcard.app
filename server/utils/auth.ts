import process from "node:process";
import type { H3Event } from "h3";
import { getHeader, getRequestHeaders } from "h3";
import { getDropNoteAuth } from "./better-auth";
import { hasConfiguredDatabase, isDatabaseUnavailableError } from "./db";

export interface AuthContext {
  userId: string;
  email: string | null;
  role: "user" | "admin";
  claims: { sub: string };
}

function buildHeadersFromEvent(event: H3Event): Headers {
  const raw = getRequestHeaders(event);
  const headers = new Headers();
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") {
      headers.set(k, v);
    }
  }
  return headers;
}

export interface GetAuthOptions {
  disableCookieCache?: boolean;
}

export async function getOptionalAuth(
  event: H3Event,
  options?: GetAuthOptions,
): Promise<AuthContext | null> {
  const bypassCookieCache = Boolean(options?.disableCookieCache);
  if (
    event.context.__dropnoteAuthResolved &&
    (!bypassCookieCache || event.context.__dropnoteAuthFresh)
  ) {
    return (event.context.__dropnoteAuth as AuthContext | null | undefined) ?? null;
  }

  const cacheAndReturn = (resolved: AuthContext | null): AuthContext | null => {
    event.context.__dropnoteAuthResolved = true;
    event.context.__dropnoteAuth = resolved;
    if (bypassCookieCache) {
      event.context.__dropnoteAuthFresh = true;
    }
    return resolved;
  };

  if (!hasConfiguredDatabase()) {
    if (process.env.NODE_ENV === "production") {
      return cacheAndReturn(null);
    }
    const authHeader = getHeader(event, "authorization");
    if (authHeader?.startsWith("Bearer mock-session-")) {
      const token = authHeader.slice("Bearer ".length).trim();
      const userId =
        token.slice("mock-session-".length, "mock-session-".length + 36) || "mock-authed-user";
      return cacheAndReturn({
        userId,
        email: null,
        role: "user",
        claims: { sub: userId },
      });
    }
    return cacheAndReturn(null);
  }

  try {
    const auth = getDropNoteAuth();
    const result = await auth.api.getSession({
      headers: buildHeadersFromEvent(event),
      ...(bypassCookieCache ? { query: { disableCookieCache: true } } : {}),
    });
    const user = result?.user as
      | { id?: string; email?: string | null; role?: string | null; bannedAt?: unknown }
      | undefined;
    if (!user?.id) return cacheAndReturn(null);
    if (user.bannedAt != null) {
      throw createError({
        statusCode: 403,
        statusMessage: "This account has been suspended.",
      });
    }
    return cacheAndReturn({
      userId: user.id,
      email: user.email ?? null,
      role: user.role === "admin" ? "admin" : "user",
      claims: { sub: user.id },
    });
  } catch (err) {
    if (err && typeof err === "object" && "statusCode" in err) {
      const code = (err as { statusCode?: number }).statusCode;
      if (code === 403 || code === 503) {
        throw err;
      }
    }
    if (isDatabaseUnavailableError(err)) {
      throw createError({
        statusCode: 503,
        statusMessage: "Service temporarily unavailable. Please try again in a moment.",
      });
    }
    return cacheAndReturn(null);
  }
}

export async function requireAuth(
  event: H3Event,
  options?: GetAuthOptions,
): Promise<AuthContext> {
  if (!hasConfiguredDatabase() && process.env.NODE_ENV === "production") {
    throw createError({
      statusCode: 503,
      statusMessage: "Authentication service is not configured.",
    });
  }

  const ctx = await getOptionalAuth(event, options);
  if (!ctx) {
    throw createError({
      statusCode: 401,
      statusMessage: "Sign in required to access this feature.",
    });
  }
  return ctx;
}
