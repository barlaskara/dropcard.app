import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import {
  createPgPool,
  describeSafeUrl,
  getMaintenanceDatabaseUrl,
  getMigrationDatabaseUrl,
  getRuntimeDatabaseUrl,
  loadDotEnv,
} from "./db-env.mjs";

loadDotEnv();

const migrationUrl = getMigrationDatabaseUrl();
const runtimeUrl = getRuntimeDatabaseUrl();
const maintenanceUrl = getMaintenanceDatabaseUrl();

if (!migrationUrl && !runtimeUrl && !maintenanceUrl) {
  console.error(
    "ERROR: None of MIGRATION_DATABASE_URL, DATABASE_URL, or MAINTENANCE_DATABASE_URL is configured.",
  );
  process.exit(1);
}

let failures = 0;
let migrationRole = null;
let runtimeRole = null;
let maintenanceRole = null;

function pass(label, detail = "") {
  console.log(`  PASS  ${label}${detail ? ` (${detail})` : ""}`);
}

function fail(label, detail = "") {
  failures += 1;
  console.error(`  FAIL  ${label}${detail ? ` (${detail})` : ""}`);
}

function extractPgRoleName(urlString, fallback) {
  if (!urlString) return fallback;
  try {
    const u = new URL(urlString);
    if (!u.username) return fallback;
    const decoded = decodeURIComponent(u.username);
    // Supabase Supavisor pooler usernames are formatted as "<pg_role>.<project_ref>"
    if (u.hostname.toLowerCase().endsWith(".pooler.supabase.com") && decoded.includes(".")) {
      return decoded.split(".")[0] || fallback;
    }
    return decoded;
  } catch {
    return fallback;
  }
}

async function expectDenied(client, label, sql) {
  await client.query("SAVEPOINT sp_check");
  try {
    await client.query(sql);
    await client.query("ROLLBACK TO SAVEPOINT sp_check");
    fail(label, "expected permission error, but statement succeeded");
  } catch (err) {
    await client.query("ROLLBACK TO SAVEPOINT sp_check").catch(() => {});
    const code = err && typeof err === "object" && "code" in err ? String(err.code) : "";
    const msg = err instanceof Error ? err.message : String(err);
    if (code === "42501" || /permission denied|must be owner/i.test(msg)) {
      pass(label, code || "denied");
    } else {
      fail(label, `unexpected error [${code}]: ${msg}`);
    }
  }
}

if (migrationUrl) {
  console.log(`\n[MIGRATION_DATABASE_URL] ${describeSafeUrl(migrationUrl)}`);
  const pool = createPgPool(migrationUrl);
  try {
    const client = await pool.connect();
    try {
      const info = await client.query(`SELECT current_user, current_database(), version()`);
      migrationRole = info.rows[0].current_user;
      pass("connected", `${migrationRole} on ${info.rows[0].current_database}`);

      const counts = await client.query(`
        SELECT
          (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE') AS tables,
          (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public') AS functions,
          (SELECT count(*)::int FROM pg_tables WHERE schemaname='public' AND rowsecurity = false) AS rls_disabled,
          (SELECT count(*)::int FROM pg_constraint c
             JOIN pg_class cl ON cl.oid=c.conrelid
             JOIN pg_namespace n ON n.oid=cl.relnamespace
             JOIN pg_class rf ON rf.oid=c.confrelid
             JOIN pg_namespace rn ON rn.oid=rf.relnamespace
             WHERE c.contype='f' AND n.nspname='public' AND rn.nspname <> 'public') AS non_public_fks,
          (SELECT tgenabled::text FROM pg_trigger WHERE tgname = 'on_public_user_created' LIMIT 1) AS user_trigger
      `);
      const c = counts.rows[0];
      c.tables === 44 ? pass("public tables", `${c.tables}`) : fail("public tables", `got ${c.tables}, expected 44`);
      c.functions === 14 ? pass("public functions", `${c.functions}`) : fail("public functions", `got ${c.functions}, expected 14`);
      c.rls_disabled === 0 ? pass("RLS enabled on all tables", "0 disabled") : fail("RLS enabled", `${c.rls_disabled} disabled`);
      c.non_public_fks === 0 ? pass("portable FKs only", "0 non-public") : fail("portable FKs", `${c.non_public_fks} non-public`);
      c.user_trigger === "O" ? pass("on_public_user_created trigger", "enabled (O)") : fail("on_public_user_created trigger", `got ${c.user_trigger}`);

      await client.query("BEGIN");
      try {
        await client.query(`SELECT public.purge_expired_data()`);
        pass("purge_expired_data() smoke test", "rolled back");
      } finally {
        await client.query("ROLLBACK");
      }

      // Migration history parity (app_migrations.applied_migrations)
      const migrationsDir = path.resolve("db/migrations");
      const localFiles = fs.existsSync(migrationsDir)
        ? fs
            .readdirSync(migrationsDir)
            .filter((name) => name.endsWith(".sql"))
            .sort()
        : [];
      const tableCheck = await client.query(
        `SELECT to_regclass('app_migrations.applied_migrations') IS NOT NULL AS exists`,
      );
      if (!tableCheck.rows[0]?.exists) {
        fail("migration history", 'app_migrations.applied_migrations missing — run "npm run db:migrate -- --force-all"');
      } else {
        const appliedRes = await client.query(
          `SELECT filename, sha256 FROM app_migrations.applied_migrations`,
        );
        const appliedMap = new Map(appliedRes.rows.map((r) => [r.filename, r.sha256]));
        const missing = [];
        const drifted = [];
        for (const filename of localFiles) {
          const sql = fs.readFileSync(path.join(migrationsDir, filename), "utf8");
          const sha256 = createHash("sha256").update(sql, "utf8").digest("hex");
          if (!appliedMap.has(filename)) {
            missing.push(filename);
          } else if (appliedMap.get(filename) !== sha256) {
            drifted.push(filename);
          }
        }
        if (missing.length > 0 || drifted.length > 0) {
          const parts = [];
          if (missing.length > 0) parts.push(`missing: ${missing.join(", ")}`);
          if (drifted.length > 0) parts.push(`checksum drift: ${drifted.join(", ")}`);
          fail("migration history", parts.join("; "));
        } else {
          pass("migration history", `${localFiles.length}/${localFiles.length} checksums match`);
        }
      }

      // Runtime role hardening & timeout defaults
      const targetRuntimeRole = extractPgRoleName(runtimeUrl, "dropnote_app");
      const roleRes = await client.query(
        `
        SELECT
          rolsuper,
          rolbypassrls,
          rolcreatedb,
          rolcreaterole,
          rolconfig,
          CASE
            WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neon_superuser')
              THEN pg_has_role($1, 'neon_superuser', 'MEMBER')
            ELSE false
          END AS is_neon_superuser
        FROM pg_roles
        WHERE rolname = $1
        `,
        [targetRuntimeRole],
      );
      if (roleRes.rows.length === 0) {
        fail("runtime role hardened", `role "${targetRuntimeRole}" not found`);
      } else {
        const r = roleRes.rows[0];
        const badFlags = [];
        if (r.rolsuper) badFlags.push("rolsuper");
        if (r.rolbypassrls) badFlags.push("rolbypassrls");
        if (r.rolcreatedb) badFlags.push("rolcreatedb");
        if (r.rolcreaterole) badFlags.push("rolcreaterole");
        if (r.is_neon_superuser) badFlags.push("neon_superuser");
        if (badFlags.length > 0) {
          fail("runtime role hardened", `${targetRuntimeRole} has forbidden privileges: ${badFlags.join(", ")}`);
        } else {
          pass("runtime role hardened", `${targetRuntimeRole}: non-superuser, RLS enforced`);
        }

        const rolConfig = Array.isArray(r.rolconfig) ? r.rolconfig : [];
        const expectedDefaults = [
          "statement_timeout=15s",
          "lock_timeout=5s",
          "idle_in_transaction_session_timeout=30s",
        ];
        const missingDefaults = expectedDefaults.filter((entry) => !rolConfig.includes(entry));
        if (missingDefaults.length > 0) {
          fail("runtime role timeout defaults", `missing on ${targetRuntimeRole}: ${missingDefaults.join(", ")}`);
        } else {
          pass("runtime role timeout defaults", expectedDefaults.join(", "));
        }
      }

      // Maintenance role hardening, zero table privileges & timeout defaults
      const targetMaintenanceRole = extractPgRoleName(maintenanceUrl, "dropnote_maintenance");
      const maintRoleRes = await client.query(
        `
        SELECT
          rolsuper,
          rolbypassrls,
          rolcreatedb,
          rolcreaterole,
          rolconfig,
          CASE
            WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neon_superuser')
              THEN pg_has_role($1, 'neon_superuser', 'MEMBER')
            ELSE false
          END AS is_neon_superuser
        FROM pg_roles
        WHERE rolname = $1
        `,
        [targetMaintenanceRole],
      );
      if (maintRoleRes.rows.length === 0) {
        if (maintenanceUrl) {
          fail("maintenance role hardened", `role "${targetMaintenanceRole}" not found`);
        } else {
          console.log(`  SKIP  maintenance role (${targetMaintenanceRole} not provisioned yet)`);
        }
      } else {
        const mr = maintRoleRes.rows[0];
        const badFlags = [];
        if (mr.rolsuper) badFlags.push("rolsuper");
        if (mr.rolbypassrls) badFlags.push("rolbypassrls");
        if (mr.rolcreatedb) badFlags.push("rolcreatedb");
        if (mr.rolcreaterole) badFlags.push("rolcreaterole");
        if (mr.is_neon_superuser) badFlags.push("neon_superuser");
        if (badFlags.length > 0) {
          fail(
            "maintenance role hardened",
            `${targetMaintenanceRole} has forbidden privileges: ${badFlags.join(", ")}`,
          );
        } else {
          pass("maintenance role hardened", `${targetMaintenanceRole}: non-superuser, least-privilege`);
        }

        const grantRes = await client.query(
          `SELECT count(*)::int AS cnt
           FROM information_schema.role_table_grants
           WHERE grantee = $1 AND table_schema = 'public'`,
          [targetMaintenanceRole],
        );
        const tableGrants = grantRes.rows[0]?.cnt ?? 0;
        if (tableGrants > 0) {
          fail(
            "maintenance role zero table grants",
            `${targetMaintenanceRole} has ${tableGrants} table grant(s) in public`,
          );
        } else {
          pass("maintenance role zero table grants", "0 grants in public");
        }

        const mConfig = Array.isArray(mr.rolconfig) ? mr.rolconfig : [];
        const expectedMaintDefaults = [
          "statement_timeout=60s",
          "lock_timeout=10s",
          "idle_in_transaction_session_timeout=60s",
        ];
        const missingMaintDefaults = expectedMaintDefaults.filter(
          (entry) => !mConfig.includes(entry),
        );
        if (missingMaintDefaults.length > 0) {
          fail(
            "maintenance role timeout defaults",
            `missing on ${targetMaintenanceRole}: ${missingMaintDefaults.join(", ")}`,
          );
        } else {
          pass("maintenance role timeout defaults", expectedMaintDefaults.join(", "));
        }
      }

      // Legacy Supabase avatar URL audit
      const legacyRes = await client.query(`
        SELECT
          (SELECT count(*)::int FROM public.profiles WHERE photo_url ILIKE '%supabase%') AS profiles_legacy,
          (SELECT count(*)::int FROM public.users WHERE image ILIKE '%supabase%') AS users_legacy
      `);
      const { profiles_legacy: profilesLegacy, users_legacy: usersLegacy } = legacyRes.rows[0];
      const totalLegacy = profilesLegacy + usersLegacy;
      if (totalLegacy > 0) {
        fail(
          "no legacy Supabase avatar URLs",
          `profiles=${profilesLegacy}, users=${usersLegacy}`,
        );
      } else {
        pass("no legacy Supabase avatar URLs", "0 found");
      }

      // Retired legacy anon_token column audit (Migration 13)
      const anonColsRes = await client.query(`
        SELECT table_name || '.' || column_name AS col
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND (
            (table_name = 'devices' AND column_name = 'legacy_anon_token')
            OR (table_name = 'chats' AND column_name IN ('anon_token_a', 'anon_token_b'))
            OR (table_name = 'qr_codes' AND column_name = 'owner_anon_token')
          )
        ORDER BY 1
      `);
      if (anonColsRes.rows.length > 0) {
        fail(
          "no legacy anon_token columns",
          `still present: ${anonColsRes.rows.map((r) => r.col).join(", ")}`,
        );
      } else {
        pass("no legacy anon_token columns", "0 found");
      }

      // Retired pairing_codes table & unused columns audit (Migration 14)
      const mig14Res = await client.query(`
        SELECT item FROM (
          SELECT CASE WHEN to_regclass('public.pairing_codes') IS NOT NULL THEN 'table:pairing_codes' END AS item
          UNION ALL
          SELECT table_name || '.' || column_name AS item
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND (
              (table_name = 'chats' AND column_name = 'expires_at')
              OR (table_name = 'profiles' AND column_name = 'cartoon_url')
            )
        ) t
        WHERE item IS NOT NULL
        ORDER BY 1
      `);
      if (mig14Res.rows.length > 0) {
        fail(
          "no retired Migration 14 artifacts",
          `still present: ${mig14Res.rows.map((r) => r.item).join(", ")}`,
        );
      } else {
        pass("no retired Migration 14 artifacts", "0 found");
      }

      // Retired Open Space public feed data, index & geo columns audit (Migration 15)
      const mig15Res = await client.query(`
        SELECT item FROM (
          SELECT CASE WHEN to_regclass('public.space_posts_open_geo_idx') IS NOT NULL THEN 'index:space_posts_open_geo_idx' END AS item
          UNION ALL
          SELECT table_name || '.' || column_name AS item
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'space_posts'
            AND column_name IN ('lat', 'lng', 'location_label')
          UNION ALL
          SELECT CASE WHEN EXISTS (
            SELECT 1 FROM public.space_posts sp
            JOIN public.spaces s ON s.id = sp.space_id
            WHERE lower(s.short_id) = 'open'
          ) THEN 'rows:space_posts(open)' END AS item
          UNION ALL
          SELECT CASE WHEN EXISTS (
            SELECT 1 FROM public.space_member_mutes sm
            JOIN public.spaces s ON s.id = sm.space_id
            WHERE lower(s.short_id) = 'open'
          ) THEN 'rows:space_member_mutes(open)' END AS item
        ) t
        WHERE item IS NOT NULL
        ORDER BY 1
      `);
      if (mig15Res.rows.length > 0) {
        fail(
          "no retired Migration 15 artifacts",
          `still present: ${mig15Res.rows.map((r) => r.item).join(", ")}`,
        );
      } else {
        pass("no retired Migration 15 artifacts", "0 found");
      }
    } finally {
      client.release();
    }
  } catch (err) {
    fail("MIGRATION_DATABASE_URL check", err instanceof Error ? err.message : String(err));
  } finally {
    await pool.end();
  }
}

if (runtimeUrl) {
  console.log(`\n[DATABASE_URL] ${describeSafeUrl(runtimeUrl)}`);
  const pool = createPgPool(runtimeUrl);
  try {
    const client = await pool.connect();
    try {
      const info = await client.query(`SELECT current_user, current_database()`);
      runtimeRole = info.rows[0].current_user;
      pass("connected", `${runtimeRole} on ${info.rows[0].current_database}`);

      await client.query("BEGIN");
      try {
        const u = await client.query(`SELECT count(*)::int AS cnt FROM public.users`);
        pass("SELECT public.users", `${u.rows[0].cnt} rows`);
        const a = await client.query(`SELECT count(*)::int AS cnt FROM public.admin_audit_logs`);
        pass("SELECT public.admin_audit_logs", `${a.rows[0].cnt} rows`);
        await client.query(`SELECT public.purge_expired_data()`);
        pass("EXECUTE public.purge_expired_data()", "rolled back");

        await expectDenied(client, "DDL blocked: CREATE TABLE", `CREATE TABLE public._ddl_check (id INT)`);
        await expectDenied(client, "DDL blocked: DROP TABLE users", `DROP TABLE public.users`);
        await expectDenied(client, "Audit immutable: DELETE admin_audit_logs", `DELETE FROM public.admin_audit_logs`);
        await expectDenied(
          client,
          "Audit immutable: UPDATE admin_audit_logs",
          `UPDATE public.admin_audit_logs SET action = action`,
        );

        const stmtRes = await client.query(`SHOW statement_timeout`);
        const lockRes = await client.query(`SHOW lock_timeout`);
        const idleTxRes = await client.query(`SHOW idle_in_transaction_session_timeout`);
        const stmtTimeout = stmtRes.rows[0]?.statement_timeout ?? "0";
        const lockTimeout = lockRes.rows[0]?.lock_timeout ?? "0";
        const idleTxTimeout = idleTxRes.rows[0]?.idle_in_transaction_session_timeout ?? "0";
        if (stmtTimeout === "0" || lockTimeout === "0" || idleTxTimeout === "0") {
          fail(
            "runtime session timeouts",
            `stmt=${stmtTimeout}, lock=${lockTimeout}, idle_tx=${idleTxTimeout}`,
          );
        } else {
          pass(
            "runtime session timeouts",
            `stmt=${stmtTimeout}, lock=${lockTimeout}, idle_tx=${idleTxTimeout}`,
          );
        }
      } finally {
        await client.query("ROLLBACK");
      }
    } finally {
      client.release();
    }
  } catch (err) {
    fail("DATABASE_URL check", err instanceof Error ? err.message : String(err));
  } finally {
    await pool.end();
  }
}

if (maintenanceUrl) {
  console.log(`\n[MAINTENANCE_DATABASE_URL] ${describeSafeUrl(maintenanceUrl)}`);
  const pool = createPgPool(maintenanceUrl);
  try {
    const client = await pool.connect();
    try {
      const info = await client.query(`SELECT current_user, current_database()`);
      maintenanceRole = info.rows[0].current_user;
      pass("connected", `${maintenanceRole} on ${info.rows[0].current_database}`);

      await client.query("BEGIN");
      try {
        await client.query(`SELECT public.purge_expired_data()`);
        pass("EXECUTE public.purge_expired_data()", "rolled back");

        await expectDenied(
          client,
          "Table read blocked: SELECT users",
          `SELECT id FROM public.users LIMIT 1`,
        );
        await expectDenied(
          client,
          "Table write blocked: DELETE chats",
          `DELETE FROM public.chats WHERE false`,
        );
        await expectDenied(
          client,
          "DDL blocked: CREATE TABLE",
          `CREATE TABLE public._maint_ddl_check (id INT)`,
        );

        const stmtRes = await client.query(`SHOW statement_timeout`);
        const lockRes = await client.query(`SHOW lock_timeout`);
        const idleTxRes = await client.query(`SHOW idle_in_transaction_session_timeout`);
        const stmtTimeout = stmtRes.rows[0]?.statement_timeout ?? "0";
        const lockTimeout = lockRes.rows[0]?.lock_timeout ?? "0";
        const idleTxTimeout = idleTxRes.rows[0]?.idle_in_transaction_session_timeout ?? "0";
        if (stmtTimeout === "0" || lockTimeout === "0" || idleTxTimeout === "0") {
          fail(
            "maintenance session timeouts",
            `stmt=${stmtTimeout}, lock=${lockTimeout}, idle_tx=${idleTxTimeout}`,
          );
        } else {
          pass(
            "maintenance session timeouts",
            `stmt=${stmtTimeout}, lock=${lockTimeout}, idle_tx=${idleTxTimeout}`,
          );
        }
      } finally {
        await client.query("ROLLBACK");
      }
    } finally {
      client.release();
    }
  } catch (err) {
    fail("MAINTENANCE_DATABASE_URL check", err instanceof Error ? err.message : String(err));
  } finally {
    await pool.end();
  }
}

if (migrationRole && runtimeRole) {
  if (migrationRole === runtimeRole) {
    fail("role separation (migration vs runtime)", `both URLs connect as "${runtimeRole}"`);
  } else {
    pass("role separation (migration vs runtime)", `migration=${migrationRole}, runtime=${runtimeRole}`);
  }
}
if (maintenanceRole && migrationRole) {
  if (maintenanceRole === migrationRole) {
    fail("role separation (maintenance vs migration)", `both URLs connect as "${maintenanceRole}"`);
  } else {
    pass("role separation (maintenance vs migration)", `maintenance=${maintenanceRole}, migration=${migrationRole}`);
  }
}
if (maintenanceRole && runtimeRole) {
  if (maintenanceRole === runtimeRole) {
    fail("role separation (maintenance vs runtime)", `both URLs connect as "${maintenanceRole}"`);
  } else {
    pass("role separation (maintenance vs runtime)", `maintenance=${maintenanceRole}, runtime=${runtimeRole}`);
  }
}

console.log("\n[ENVIRONMENT HYGIENE]");
function pickEnv(...keys) {
  for (const key of keys) {
    const val = (process.env[key] || "").trim();
    if (val) return val;
  }
  return "";
}

for (const secretName of ["BETTER_AUTH_SECRET", "DEVICE_SESSION_SECRET", "EMAIL_HMAC_PEPPER"]) {
  const val = (process.env[secretName] || "").trim();
  if (!val || val.includes("placeholder") || val.length < 16) {
    fail(`secret ${secretName}`, val ? "too short (<16 chars) or placeholder" : "not set");
  } else {
    pass(`secret ${secretName}`, "set (>=16 chars)");
  }
}

const s3Endpoint = pickEnv("ENDPOINT_URL_S3", "AWS_ENDPOINT_URL_S3", "S3_ENDPOINT");
const s3AccessKey = pickEnv("S3_ACCESS_KEY_ID", "AWS_ACCESS_KEY_ID");
const s3SecretKey = pickEnv("S3_SECRET_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY");
if (!s3Endpoint || !s3AccessKey || !s3SecretKey) {
  const missing = [];
  if (!s3Endpoint) missing.push("endpoint");
  if (!s3AccessKey) missing.push("access key");
  if (!s3SecretKey) missing.push("secret key");
  fail("S3 object storage env", `missing ${missing.join(", ")}`);
} else {
  pass("S3 object storage env", "endpoint and credentials set");
}

if (process.env.NODE_ENV === "production") {
  const forbiddenProdVars = [];
  if ((process.env.MIGRATION_DATABASE_URL || "").trim()) {
    forbiddenProdVars.push("MIGRATION_DATABASE_URL");
  }
  if ((process.env.MAINTENANCE_DATABASE_URL || "").trim()) {
    forbiddenProdVars.push("MAINTENANCE_DATABASE_URL");
  }
  if (forbiddenProdVars.length > 0) {
    fail(
      "production runtime env",
      `${forbiddenProdVars.join(", ")} must not be set in production runtime`,
    );
  } else {
    pass("production runtime env", "MIGRATION_DATABASE_URL and MAINTENANCE_DATABASE_URL absent");
  }
} else {
  pass("production runtime env", `non-production context (NODE_ENV=${process.env.NODE_ENV || "unset"})`);
}

console.log(failures === 0 ? "\nAll database checks passed." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
