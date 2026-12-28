import process from "node:process";
import { Pool } from "pg";

let _pool: Pool | undefined;

export function getDatabaseUrl(): string | null {
  const url = (process.env.DATABASE_URL || "").trim();
  if (!url || url.includes("placeholder")) return null;
  return url;
}

export function hasConfiguredDatabase(): boolean {
  return getDatabaseUrl() !== null;
}

function shouldUseSsl(connectionString: string): boolean | { rejectUnauthorized: boolean } {
  try {
    const u = new URL(connectionString);
    const sslmode = u.searchParams.get("sslmode")?.toLowerCase();
    if (sslmode === "disable") return false;
    if (sslmode === "verify-full" || sslmode === "verify-ca") {
      return { rejectUnauthorized: true };
    }
    const host = u.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
      return sslmode === "require" ? { rejectUnauthorized: false } : false;
    }
    return { rejectUnauthorized: false };
  } catch {
    return { rejectUnauthorized: false };
  }
}

const DB_UNAVAILABLE_PG_CODES = new Set(["55P03", "40001", "40P01"]);
const DB_UNAVAILABLE_NODE_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENOTFOUND",
  "EPIPE",
]);
const DB_UNAVAILABLE_MSG_RE =
  /timeout exceeded when trying to connect|connection terminated unexpectedly|cannot use a pool after calling end|too many clients|remaining connection slots|max client(?:s| connections)? reached|emaxconn|maxclientsinsessionmode|no more connections allowed/i;

export function isDatabaseUnavailableError(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current != null; depth += 1) {
    if (typeof current === "object") {
      const obj = current as { code?: unknown; message?: unknown; cause?: unknown };
      if (typeof obj.code === "string") {
        const code = obj.code.toUpperCase();
        if (
          code.startsWith("08") ||
          code.startsWith("53") ||
          code.startsWith("57") ||
          DB_UNAVAILABLE_PG_CODES.has(code) ||
          DB_UNAVAILABLE_NODE_CODES.has(code)
        ) {
          return true;
        }
      }
      if (typeof obj.message === "string" && DB_UNAVAILABLE_MSG_RE.test(obj.message)) {
        return true;
      }
      current = obj.cause;
    } else if (typeof current === "string") {
      return DB_UNAVAILABLE_MSG_RE.test(current);
    } else {
      break;
    }
  }
  return false;
}

function sanitizeConnectionStringForPg(connectionString: string): string {
  try {
    const u = new URL(connectionString);
    if (u.searchParams.has("sslmode")) {
      u.searchParams.delete("sslmode");
    }
    return u.toString();
  } catch {
    return connectionString;
  }
}

function resolvePoolMax(): number {
  const raw = (process.env.PG_POOL_MAX || "").trim();
  if (!raw) return process.env.VERCEL ? 3 : 10;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return process.env.VERCEL ? 3 : 10;
  return Math.min(50, Math.max(1, parsed));
}

export function getDbPool(): Pool {
  if (!_pool) {
    const rawUrl = getDatabaseUrl();
    if (!rawUrl) {
      throw new Error("DATABASE_URL is not configured.");
    }
    _pool = new Pool({
      connectionString: sanitizeConnectionStringForPg(rawUrl),
      ssl: shouldUseSsl(rawUrl),
      max: resolvePoolMax(),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      allowExitOnIdle: Boolean(process.env.VERCEL),
    });
    _pool.on("error", (err) => {
      console.error("[db:pool] idle client error:", err instanceof Error ? err.message : String(err));
    });
  }
  return _pool;
}
