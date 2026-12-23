import process from "node:process";
import {
  createPgPool,
  describeSafeUrl,
  getMigrationDatabaseUrl,
  getRuntimeDatabaseUrl,
  loadDotEnv,
} from "./db-env.mjs";

loadDotEnv();

const migrationUrl = getMigrationDatabaseUrl();
const runtimeUrl = getRuntimeDatabaseUrl();

if (!migrationUrl && !runtimeUrl) {
  console.error("ERROR: Neither MIGRATION_DATABASE_URL nor DATABASE_URL is configured.");
  process.exit(1);
}

let failures = 0;
let migrationRole = null;
let runtimeRole = null;

function pass(label, detail = "") {
  console.log(`  PASS  ${label}${detail ? ` (${detail})` : ""}`);
}

function fail(label, detail = "") {
  failures += 1;
  console.error(`  FAIL  ${label}${detail ? ` (${detail})` : ""}`);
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
      c.tables === 40 ? pass("public tables", `${c.tables}`) : fail("public tables", `got ${c.tables}, expected 40`);
      c.functions === 13 ? pass("public functions", `${c.functions}`) : fail("public functions", `got ${c.functions}, expected 13`);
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

if (migrationRole && runtimeRole) {
  if (migrationRole === runtimeRole) {
    fail("role separation", `both URLs connect as "${runtimeRole}"`);
  } else {
    pass("role separation", `migration=${migrationRole}, runtime=${runtimeRole}`);
  }
}

console.log(failures === 0 ? "\nAll database checks passed." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
