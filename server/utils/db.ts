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

function shouldUseSsl(connectionString: string): boolean | { rejectUnauthorized: false } {
  try {
    const u = new URL(connectionString);
    const sslmode = u.searchParams.get("sslmode")?.toLowerCase();
    if (sslmode === "disable") return false;
    const host = u.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
      return sslmode === "require" || sslmode === "verify-full"
        ? { rejectUnauthorized: false }
        : false;
    }
    return { rejectUnauthorized: false };
  } catch {
    return { rejectUnauthorized: false };
  }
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
  if (!raw) return 10;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return 10;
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
    });
  }
  return _pool;
}
