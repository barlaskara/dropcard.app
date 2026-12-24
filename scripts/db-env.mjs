import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import pg from "pg";

export function loadDotEnv(cwd = process.cwd()) {
  const envPath = path.join(cwd, ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    if (!key || process.env[key] !== undefined) continue;
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

export function getRuntimeDatabaseUrl() {
  const url = (process.env.DATABASE_URL || "").trim();
  if (!url || url.includes("placeholder")) return null;
  return url;
}

export function getMigrationDatabaseUrl() {
  const url = (process.env.MIGRATION_DATABASE_URL || "").trim();
  if (!url || url.includes("placeholder")) return null;
  return url;
}

export function getMaintenanceDatabaseUrl() {
  const url = (process.env.MAINTENANCE_DATABASE_URL || "").trim();
  if (!url || url.includes("placeholder")) return null;
  return url;
}

function shouldUseSsl(connectionString) {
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

export function createPgPool(connectionString) {
  const sanitized = (() => {
    try {
      const u = new URL(connectionString);
      u.searchParams.delete("sslmode");
      return u.toString();
    } catch {
      return connectionString;
    }
  })();

  const pool = new pg.Pool({
    connectionString: sanitized,
    ssl: shouldUseSsl(connectionString),
    max: 3,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 5_000,
  });
  pool.on("error", (err) => {
    console.error("[db:pool] idle client error:", err instanceof Error ? err.message : String(err));
  });
  return pool;
}

export function describeSafeUrl(connectionString) {
  try {
    const u = new URL(connectionString);
    const user = u.username ? decodeURIComponent(u.username) : "(unknown)";
    const db = u.pathname.replace(/^\/+/, "") || "(default)";
    return `${user}@${u.hostname}/${db}`;
  } catch {
    return "(invalid url)";
  }
}
