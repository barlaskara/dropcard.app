import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { describeSafeUrl, getMigrationDatabaseUrl, loadDotEnv } from "./db-env.mjs";

loadDotEnv();

const migrationUrl = getMigrationDatabaseUrl();
if (!migrationUrl) {
  console.error(
    "ERROR: MIGRATION_DATABASE_URL is not set. Set it to the database owner role (direct endpoint) in .env.",
  );
  process.exit(1);
}

const now = new Date();
const pad = (n) => String(n).padStart(2, "0");
const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
const backupDir = path.resolve("db-backups", `backup-${stamp}`);
fs.mkdirSync(backupDir, { recursive: true });

const rowCountsSql = `SELECT table_name,
       (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text::int AS row_count
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name;
`;
const rowCountsPath = path.join(backupDir, "_row_counts.sql");
fs.writeFileSync(rowCountsPath, rowCountsSql, "utf8");

console.log(`Backing up ${describeSafeUrl(migrationUrl)} -> ${backupDir}`);

function hasCmd(cmd) {
  const res = spawnSync("which", [cmd], { stdio: "ignore" });
  return res.status === 0;
}

try {
  if (hasCmd("pg_dump") && hasCmd("psql")) {
    const env = { ...process.env, PGSSLMODE: "require", DROPNOTE_DUMP_URL: migrationUrl };
    const run = (bin, args, outFile) => {
      const fd = outFile ? fs.openSync(outFile, "w") : undefined;
      try {
        const res = spawnSync(bin, args, {
          env,
          stdio: ["ignore", fd ?? "inherit", "inherit"],
        });
        if (res.status !== 0) throw new Error(`${bin} exited with ${res.status}`);
      } finally {
        if (fd !== undefined) fs.closeSync(fd);
      }
    };
    run("psql", [migrationUrl, "-v", "ON_ERROR_STOP=1", "-Atc", "SELECT current_database() || ' | ' || version();"], path.join(backupDir, "00_db_version.txt"));
    run("pg_dump", [migrationUrl, "--schema=public", "--format=custom", "--no-owner", "--no-privileges", "-f", path.join(backupDir, "00_public_custom.dump")]);
    run("pg_dump", [migrationUrl, "--schema=public", "--schema-only", "--no-owner", "--no-privileges", "-f", path.join(backupDir, "01_public_schema.sql")]);
    run("pg_dump", [migrationUrl, "--schema=public", "--data-only", "--no-owner", "--no-privileges", "-f", path.join(backupDir, "02_public_data.sql")]);
    run("psql", [migrationUrl, "-v", "ON_ERROR_STOP=1", "-P", "pager=off", "-f", rowCountsPath], path.join(backupDir, "03_row_counts.txt"));
  } else if (hasCmd("docker")) {
    const script = `
      set -eu
      export PGSSLMODE=require
      psql "$DROPNOTE_DUMP_URL" -v ON_ERROR_STOP=1 -Atc "SELECT current_database() || ' | ' || version();" >/out/00_db_version.txt
      pg_dump "$DROPNOTE_DUMP_URL" --schema=public --format=custom --no-owner --no-privileges -f /out/00_public_custom.dump
      pg_dump "$DROPNOTE_DUMP_URL" --schema=public --schema-only --no-owner --no-privileges -f /out/01_public_schema.sql
      pg_dump "$DROPNOTE_DUMP_URL" --schema=public --data-only --no-owner --no-privileges -f /out/02_public_data.sql
      psql "$DROPNOTE_DUMP_URL" -v ON_ERROR_STOP=1 -P pager=off -f /out/_row_counts.sql >/out/03_row_counts.txt
    `;
    const res = spawnSync(
      "docker",
      [
        "run",
        "--rm",
        "-e",
        "DROPNOTE_DUMP_URL",
        "-v",
        `${backupDir}:/out`,
        process.env.PG_DOCKER_IMAGE || "postgres:18-alpine",
        "sh",
        "-c",
        script,
      ],
      {
        env: { ...process.env, DROPNOTE_DUMP_URL: migrationUrl },
        stdio: "inherit",
      },
    );
    if (res.status !== 0) throw new Error(`docker pg_dump exited with ${res.status}`);
  } else {
    throw new Error("Neither local pg_dump/psql nor docker is available.");
  }
} finally {
  fs.rmSync(rowCountsPath, { force: true });
}

console.log(`Backup complete: ${backupDir}`);
