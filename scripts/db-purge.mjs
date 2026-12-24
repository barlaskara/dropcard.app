import process from "node:process";
import {
  createPgPool,
  describeSafeUrl,
  getMaintenanceDatabaseUrl,
  loadDotEnv,
} from "./db-env.mjs";

loadDotEnv();

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");

const maintenanceUrl = getMaintenanceDatabaseUrl();
if (!maintenanceUrl) {
  console.error(
    "ERROR: MAINTENANCE_DATABASE_URL is not set. Set it to the direct dropnote_maintenance connection URL in .env or CI.",
  );
  process.exit(1);
}

function parsePositiveInt(raw, fallback) {
  const parsed = Number.parseInt(String(raw ?? "").trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const pendingNoteDeleteDays = parsePositiveInt(process.env.CHAT_PENDING_NOTE_DELETE_DAYS, 30);
const anonInactivityDeleteDays = parsePositiveInt(process.env.CHAT_ANON_INACTIVITY_DELETE_DAYS, 30);

console.log(
  `Target (MAINTENANCE_DATABASE_URL): ${describeSafeUrl(maintenanceUrl)}${dryRun ? " [DRY RUN]" : ""}`,
);
console.log(
  `Retention params: pendingNoteDeleteDays=${pendingNoteDeleteDays}, anonInactivityDeleteDays=${anonInactivityDeleteDays}`,
);

const pool = createPgPool(maintenanceUrl);
try {
  const client = await pool.connect();
  try {
    const info = await client.query(`SELECT current_user, current_database()`);
    console.log(`Connected as ${info.rows[0].current_user} on ${info.rows[0].current_database}`);

    if (dryRun) {
      await client.query("BEGIN");
    }
    try {
      const res = await client.query(
        `SELECT public.purge_expired_data($1::int, $2::int) AS summary`,
        [pendingNoteDeleteDays, anonInactivityDeleteDays],
      );
      const summary = res.rows[0]?.summary ?? {};
      console.log(dryRun ? "Dry-run result (rolled back):" : "Purge result:");
      console.log(JSON.stringify(summary, null, 2));
    } finally {
      if (dryRun) {
        await client.query("ROLLBACK").catch(() => {});
      }
    }
  } finally {
    client.release();
  }
} catch (err) {
  console.error("ERROR: db:purge failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
} finally {
  await pool.end();
}
