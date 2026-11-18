import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

export type BootstrapStatus = "unconfigured" | "ready" | "skipped_no_db_url" | "error";

let bootstrapPromise: Promise<BootstrapStatus> | null = null;
let cachedStatus: BootstrapStatus | null = null;

/**
 * Ensures the PostgreSQL database has all required Matchbox tables when
 * `SUPABASE_DB_URL` (or `DATABASE_URL`) is provided in server env.
 * Executes the 4 squashed idempotent migration files in `supabase/migrations/`
 * once per process and notifies PostgREST to reload its schema cache.
 */
export function ensureSchemaBootstrapped(): Promise<BootstrapStatus> {
  if (cachedStatus === "ready" || cachedStatus === "skipped_no_db_url") {
    return Promise.resolve(cachedStatus);
  }
  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap().finally(() => {
      bootstrapPromise = null;
    });
  }
  return bootstrapPromise;
}

export function getBootstrapStatus(): BootstrapStatus | null {
  return cachedStatus;
}

async function runBootstrap(): Promise<BootstrapStatus> {
  const dbUrl = process.env.SUPABASE_DB_URL || process.env.DATABASE_URL;
  if (!dbUrl || dbUrl.includes("placeholder")) {
    cachedStatus = "skipped_no_db_url";
    return cachedStatus;
  }

  let sql: ReturnType<(typeof import("postgres"))["default"]> | null = null;
  try {
    const postgresMod = await import("postgres");
    const postgres = postgresMod.default;
    sql = postgres(dbUrl, {
      ssl: dbUrl.includes("localhost") || dbUrl.includes("127.0.0.1") ? false : "require",
      max: 1,
      idle_timeout: 5,
      connect_timeout: 10,
      onnotice: () => {},
    });

    const [check] = await sql<{
      devices_tbl: string | null;
      offers_tbl: string | null;
      checkins_tbl: string | null;
      push_tbl: string | null;
      legacy_space_members_tbl: string | null;
      purge_fn: string | null;
      chat_cleanup_tg: boolean;
    }[]>`
      SELECT
        to_regclass('public.devices')::text AS devices_tbl,
        to_regclass('public.space_offers')::text AS offers_tbl,
        to_regclass('public.pool_checkins')::text AS checkins_tbl,
        to_regclass('public.push_subscriptions')::text AS push_tbl,
        to_regclass('public.space_members')::text AS legacy_space_members_tbl,
        to_regproc('public.purge_expired_data()')::text AS purge_fn,
        EXISTS (
          SELECT 1 FROM pg_trigger
          WHERE tgname = 'chats_cleanup_orphaned_qr_after_delete'
        ) AS chat_cleanup_tg
    `;

    if (
      check?.devices_tbl &&
      check?.offers_tbl &&
      check?.checkins_tbl &&
      check?.push_tbl &&
      !check?.legacy_space_members_tbl &&
      check?.purge_fn &&
      check?.chat_cleanup_tg
    ) {
      cachedStatus = "ready";
      return cachedStatus;
    }

    const migrationsDir = path.resolve(process.cwd(), "supabase/migrations");
    const entries = await fs.readdir(migrationsDir);
    const sqlFiles = entries.filter((f) => f.endsWith(".sql")).sort();

    for (const file of sqlFiles) {
      const content = await fs.readFile(path.join(migrationsDir, file), "utf8");
      if (content.trim()) {
        await sql.unsafe(content);
      }
    }

    await sql`NOTIFY pgrst, 'reload schema'`;
    cachedStatus = "ready";
    return cachedStatus;
  } catch (err) {
    console.warn("[supabase-bootstrap] Could not auto-apply migrations:", err);
    cachedStatus = "error";
    return cachedStatus;
  } finally {
    if (sql) {
      await sql.end({ timeout: 2 }).catch(() => {});
    }
  }
}
