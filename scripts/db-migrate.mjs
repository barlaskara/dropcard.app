import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import {
  createPgPool,
  describeSafeUrl,
  getMigrationDatabaseUrl,
  getRuntimeDatabaseUrl,
  loadDotEnv,
} from "./db-env.mjs";

loadDotEnv();

const args = new Set(process.argv.slice(2));
const forceAll = args.has("--force-all");
const allowSameUrl = args.has("--allow-same-url");

const migrationUrl = getMigrationDatabaseUrl();
if (!migrationUrl) {
  console.error(
    "ERROR: MIGRATION_DATABASE_URL is not set. Set it to the database owner role (direct endpoint) in .env or CI.",
  );
  process.exit(1);
}

const runtimeUrl = getRuntimeDatabaseUrl();
if (!allowSameUrl && runtimeUrl && runtimeUrl === migrationUrl) {
  console.error(
    "ERROR: MIGRATION_DATABASE_URL matches DATABASE_URL. Use a separate owner role for migrations (or pass --allow-same-url intentionally).",
  );
  process.exit(1);
}

const migrationsDir = path.resolve("supabase/migrations");
const files = fs
  .readdirSync(migrationsDir)
  .filter((name) => name.endsWith(".sql"))
  .sort();

if (files.length === 0) {
  console.error(`ERROR: No .sql migrations found in ${migrationsDir}`);
  process.exit(1);
}

const pool = createPgPool(migrationUrl);
console.log(`Target (MIGRATION_DATABASE_URL): ${describeSafeUrl(migrationUrl)}`);

try {
  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA IF NOT EXISTS app_migrations`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS app_migrations.applied_migrations (
        filename TEXT PRIMARY KEY,
        sha256 TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const appliedRes = await client.query(
      `SELECT filename, sha256 FROM app_migrations.applied_migrations`,
    );
    const appliedMap = new Map(appliedRes.rows.map((r) => [r.filename, r.sha256]));

    let ran = 0;
    for (const filename of files) {
      const fullPath = path.join(migrationsDir, filename);
      const sql = fs.readFileSync(fullPath, "utf8");
      const sha256 = createHash("sha256").update(sql, "utf8").digest("hex");

      if (!forceAll && appliedMap.has(filename)) {
        const prevHash = appliedMap.get(filename);
        const driftNote = prevHash !== sha256 ? " (warning: file hash changed since applied)" : "";
        console.log(`  skip   ${filename}${driftNote}`);
        continue;
      }

      const noTransaction = sql
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
        .slice(0, 5)
        .some((line) => /^--\s*no-transaction\b/i.test(line));

      if (noTransaction) {
        console.log(`  apply  ${filename} (no-transaction)`);
        try {
          await client.query(sql);
          await client.query(
            `INSERT INTO app_migrations.applied_migrations (filename, sha256, applied_at)
             VALUES ($1, $2, now())
             ON CONFLICT (filename) DO UPDATE SET sha256 = EXCLUDED.sha256, applied_at = now()`,
            [filename, sha256],
          );
          ran += 1;
        } catch (err) {
          throw new Error(`Migration ${filename} failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      } else {
        console.log(`  apply  ${filename}`);
        await client.query("BEGIN");
        try {
          await client.query(sql);
          await client.query(
            `INSERT INTO app_migrations.applied_migrations (filename, sha256, applied_at)
             VALUES ($1, $2, now())
             ON CONFLICT (filename) DO UPDATE SET sha256 = EXCLUDED.sha256, applied_at = now()`,
            [filename, sha256],
          );
          await client.query("COMMIT");
          ran += 1;
        } catch (err) {
          await client.query("ROLLBACK").catch(() => {});
          throw new Error(`Migration ${filename} failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }

    console.log(`Done. Applied ${ran} migration(s) (${files.length} total files).`);
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
