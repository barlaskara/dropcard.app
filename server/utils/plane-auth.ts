import process from "node:process";
import type { H3Event } from "h3";
import { createError, getRequestHeaders } from "h3";
import { getConsoleAdminAuth, getHostPortalAuth } from "./better-auth";
import { hasConfiguredDatabase, isDatabaseUnavailableError } from "./db";

export interface HostAuthContext {
  hostUserId: string;
  email: string;
  name: string;
}

export interface ConsoleAuthContext {
  adminUserId: string;
  email: string;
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

export async function getOptionalHostAuth(event: H3Event): Promise<HostAuthContext | null> {
  if (!hasConfiguredDatabase()) return null;
  try {
    const auth = getHostPortalAuth();
    const result = await auth.api.getSession({
      headers: buildHeadersFromEvent(event),
    });
    const user = result?.user as
      | { id?: string; email?: string | null; name?: string | null; bannedAt?: unknown }
      | undefined;
    if (!user?.id || !user.email) return null;
    if (user.bannedAt != null) {
      throw createError({
        statusCode: 403,
        statusMessage: "This host account has been suspended.",
      });
    }
    return {
      hostUserId: user.id,
      email: user.email,
      name: user.name?.trim() || "",
    };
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
    return null;
  }
}

export async function requireHostAuth(event: H3Event): Promise<HostAuthContext> {
  if (!hasConfiguredDatabase() && process.env.NODE_ENV === "production") {
    throw createError({
      statusCode: 503,
      statusMessage: "Host authentication service is not configured.",
    });
  }
  const ctx = await getOptionalHostAuth(event);
  if (!ctx) {
    throw createError({
      statusCode: 401,
      statusMessage: "Host Portal sign-in required.",
    });
  }
  return ctx;
}

export async function getOptionalConsoleAuth(event: H3Event): Promise<ConsoleAuthContext | null> {
  if (!hasConfiguredDatabase()) return null;
  try {
    const auth = getConsoleAdminAuth();
    const result = await auth.api.getSession({
      headers: buildHeadersFromEvent(event),
    });
    const user = result?.user as
      | { id?: string; email?: string | null; bannedAt?: unknown }
      | undefined;
    if (!user?.id || !user.email) return null;
    if (user.bannedAt != null) {
      throw createError({
        statusCode: 403,
        statusMessage: "Admin access revoked.",
      });
    }
    return {
      adminUserId: user.id,
      email: user.email,
    };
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
    return null;
  }
}

export async function requireConsoleAuth(event: H3Event): Promise<ConsoleAuthContext> {
  if (!hasConfiguredDatabase() && process.env.NODE_ENV === "production") {
    throw createError({
      statusCode: 503,
      statusMessage: "Console authentication service is not configured.",
    });
  }
  const ctx = await getOptionalConsoleAuth(event);
  if (!ctx) {
    throw createError({
      statusCode: 401,
      statusMessage: "Admin Console sign-in required.",
    });
  }
  return ctx;
}
