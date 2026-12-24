# DropNote Portable Database & Storage Migration Guide

This guide documents:
1. **What `SUPABASE_SERVICE_ROLE_KEY` used to do** and exactly what replaces it in the provider-independent architecture.
2. **Whether to update the existing Supabase DB in-place or start a new project** (with exact steps for both).
3. **Step-by-step portable PostgreSQL migration** (`pg_dump` → 7 categorized migrations → non-superuser data restore → verification → storage/env cutover) that works identically on **Neon, Supabase, AWS RDS, Infomaniak, Hetzner, or self-hosted PostgreSQL 17+**.

---

## 1. What `SUPABASE_SERVICE_ROLE_KEY` Did & What Replaces It

Previously, `SUPABASE_SERVICE_ROLE_KEY` was a single all-in-one admin credential used by `server/utils/supabase.ts` (`supabaseAdmin`). DropNote now runs with **zero `@supabase/supabase-js` runtime dependencies** — every responsibility has a dedicated, portable replacement:

| Previous Role of `SUPABASE_SERVICE_ROLE_KEY` | Replacement in Current Implementation | Env Var(s) |
| :--- | :--- | :--- |
| **Database queries & RPCs bypassing RLS** (`supabaseAdmin.from(...)`, `supabaseAdmin.rpc(...)`) | Direct PostgreSQL connection pool (`pg.Pool` in `server/utils/db.ts`) backing all 12 `Postgres*Repository` classes and `server/utils/*`. Uses strict **two-role separation**: runtime connects as least-privilege `dropnote_app` over the pooled endpoint (with `TO dropnote_app` RLS policies and runtime timeouts), while schema migrations and backups use the direct owner role (`neondb_owner`). | Runtime: `DATABASE_URL` (`dropnote_app`, pooled). CLI/CI only: `MIGRATION_DATABASE_URL` (owner, direct). |
| **Object Storage uploads, signed URLs & deletes** (`supabaseAdmin.storage.from("profile-photos")`) | Zero-dependency AWS Signature V4 S3 client (`S3ObjectStorageAdapter` in `packages/backend/src/kernel/storage/` + `server/utils/storage.ts`), proxied through `POST /api/profile/avatar` and `GET /api/profile/avatar/{userId}/{filename}`. Works with Neon Object Storage, Cloudflare R2, AWS S3, Infomaniak S3, or MinIO. | `ENDPOINT_URL_S3`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`, `S3_BUCKET` *(fallbacks: `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_BUCKET`)* |
| **Account deletion** (`supabaseAdmin.auth.admin.deleteUser()`) | Better Auth owns identity directly in `public.users`. Account deletion runs `DELETE FROM public.users WHERE id = $1::uuid` (`PostgresIdentityRepository`) and calls `objectStorage.deletePrefix("${userId}/")`. | `DATABASE_URL` + S3 vars |
| **Fallback secret derivation** for `mb_device` cookies and Better Auth signing keys | Removed. Explicit, dedicated server secrets are used so rotating storage or DB credentials never invalidates user sessions. | `BETTER_AUTH_SECRET`, `DEVICE_SESSION_SECRET`, `EMAIL_HMAC_PEPPER` |
| **Optional Realtime REST broadcast** (`/realtime/v1/api/broadcast`) | Removed from `server/utils/realtime.ts` (now a clean provider-independent no-op `RealtimePort` swap point). Live updates run via Nitro adaptive polling (`POST /api/chats/poll`, conditional `POST /api/chats/list`) + VAPID Web Push (`server/utils/push.ts`). | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |

### Production Secret Checklist (Before Removing `SUPABASE_SERVICE_ROLE_KEY`)
Because `SUPABASE_SERVICE_ROLE_KEY` is no longer a fallback for session signing:
- [ ] `BETTER_AUTH_SECRET` — set explicitly to a strong random 32+ char secret (required in production).
- [ ] `DEVICE_SESSION_SECRET` — set explicitly (if unset, `server/utils/device-session.ts` derives a subkey from `BETTER_AUTH_SECRET` instead).
- [ ] `EMAIL_HMAC_PEPPER` — set explicitly (keep identical across DB moves so `banned_email_hashes` and `email_hmac` values remain consistent!).
- [ ] `DATABASE_URL` — pointing at the target PostgreSQL 17+ database.
- [ ] `ENDPOINT_URL_S3` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` / `S3_REGION` / `S3_BUCKET` (or `AWS_*` equivalents).

---

## 2. Update Existing Supabase DB vs. Start a New Project

### Recommendation: **Start a New Project / Database**
Keep your current Supabase project (`vhkbjhmhkdlebmumiliy`) untouched as a live rollback backup, and run the 7 squashed migrations + clean data restore onto a fresh target (Neon + Neon S3, or a fresh Supabase project).

| Criterion | Option A: New Project / Database *(Recommended)* | Option B: Update Existing Supabase DB In-Place |
| :--- | :--- | :--- |
| **Risk & rollback** | **Zero risk** — old DB stays 100% intact; rollback is simply switching `DATABASE_URL` back. | Higher risk — destructive DDL drops legacy tables/columns/policies on the live DB. |
| **Cleanliness** | Starts with **exactly** 40 tables, 13 functions, 0 legacy `auth.uid()` policies, and clean migration history. | Requires manual cleanup SQL to drop old drifted tables, columns, and 27 legacy `auth.uid()` policies. |
| **Migration history** | Fresh `supabase_migrations` table (or clean `psql` baseline `01`–`07`). | Requires `supabase migration repair` for all 21 old + 7 new timestamps. |
| **Downtime** | Near-zero (migrate, verify parity, then swap env vars). | Brief lock/maintenance window while dropping columns and re-applying lockdown. |
| **Provider lock-in** | Moves cleanly to Neon (or any Postgres + S3 host). | Stays on the same Supabase project ref. |

### Option A (Recommended): Start a Fresh Project
Works for **Neon**, a **fresh Supabase project**, **AWS RDS**, **Infomaniak**, or **self-hosted Postgres**: follow **Section 3 (Step-by-Step Portable Database Migration)** below.

### Option B: Updating the Existing Supabase DB In-Place
Use this **only** if you explicitly want to stay on the current Supabase project ref after testing succeeds on dev. **Take a backup first (Section 3, Step 1).**

1. **Verify no active data lives in the 3 empty legacy columns before dropping them:**
   ```sql
   SELECT 'chats.demo_person_id' AS col, count(*) FROM public.chats WHERE demo_person_id IS NOT NULL
   UNION ALL
   SELECT 'qr_codes.activated_at', count(*) FROM public.qr_codes WHERE activated_at IS NOT NULL
   UNION ALL
   SELECT 'push_subscriptions.last_used_at', count(*) FROM public.push_subscriptions WHERE last_used_at IS NOT NULL;
   ```
   All 3 counts must be `0` before proceeding (or back up those values first).

2. **Clean up legacy pre-squash drift on the existing Supabase DB:**
   ```sql
   BEGIN;

   -- 1. Drop retired unused legacy tables (demo_people, matches, radar_passes, radar_presence)
   DROP TABLE IF EXISTS public.demo_people CASCADE;
   DROP TABLE IF EXISTS public.matches CASCADE;
   DROP TABLE IF EXISTS public.radar_passes CASCADE;
   DROP TABLE IF EXISTS public.radar_presence CASCADE;

   -- 2. Drop unused legacy functions
   DROP FUNCTION IF EXISTS public.purge_stale_chats();
   DROP FUNCTION IF EXISTS public.rls_auto_enable() CASCADE;

   -- 3. Remove empty drifted columns on active tables
   ALTER TABLE public.chats DROP COLUMN IF EXISTS demo_person_id;
   ALTER TABLE public.qr_codes DROP COLUMN IF EXISTS activated_at;

   -- 4. Fix push_subscriptions.last_used_at -> updated_at (matches trigger)
   DO $$
   BEGIN
     IF EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'push_subscriptions' AND column_name = 'last_used_at'
     ) THEN
       ALTER TABLE public.push_subscriptions RENAME COLUMN last_used_at TO updated_at;
       UPDATE public.push_subscriptions SET updated_at = created_at WHERE updated_at IS NULL;
       ALTER TABLE public.push_subscriptions ALTER COLUMN updated_at SET DEFAULT now();
       ALTER TABLE public.push_subscriptions ALTER COLUMN updated_at SET NOT NULL;
     END IF;
   END $$;

   -- 5. Drop all legacy auth.uid() / PostgREST RLS policies in public
   DO $$
   DECLARE
     pol RECORD;
   BEGIN
     FOR pol IN
       SELECT schemaname, tablename, policyname
       FROM pg_policies
       WHERE schemaname = 'public'
     LOOP
       EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
     END LOOP;
   END $$;

   COMMIT;
   ```

3. **Re-apply Migration `07`** (idempotent — ensures RLS, privileges, triggers, all 7 RPCs, and guarded `pg_cron` match the clean baseline):
   ```sh
   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f db/migrations/20261220000007_07_security_rpcs_and_maintenance.sql
   ```

4. **Rebase `supabase_migrations.schema_migrations` history** so future `supabase db push` commands stay aligned with the 7 squashed files:
   ```sh
   supabase link --project-ref <your-project-ref>

   # Mark the 21 historical migrations as reverted in remote history
   supabase migration repair --status reverted \
     20261115000001 20261115000002 20261115000003 20261115000004 \
     20261123000005 20261128000006 20261128000007 20261130000008 \
     20261202000009 20261202000010 20261203000011 20261203000012 \
     20261203000013 20261203000014 20261204000015 20261208000016 \
     20261211000017 20261217000018 20261219000019 20261220000020 \
     20261220000021

   # Mark the 7 new categorized migrations as applied
   supabase migration repair --status applied \
     20261220000001 20261220000002 20261220000003 20261220000004 \
     20261220000005 20261220000006 20261220000007

   supabase migration list
   ```

5. **Run the verification checklist (Section 3, Step 6)** against the updated DB.

---

## 3. Step-by-Step Portable Database Migration (Any Postgres → Any Postgres)

### Step 0: Built-In npm Scripts & Prerequisites
The repo ships three scripts that enforce two-role separation (`MIGRATION_DATABASE_URL` for owner DDL/dumps, `DATABASE_URL` for runtime least-privilege `dropnote_app`):
- `npm run db:backup` — takes a timestamped read-only `pg_dump` into gitignored `db-backups/` (uses local `pg_dump` or Docker `postgres:17-alpine`).
- `npm run db:migrate` — applies pending `db/migrations/*.sql` using `MIGRATION_DATABASE_URL` exclusively (tracks hashes in `app_migrations.applied_migrations`).
- `npm run db:check` — verifies schema counts, RLS, RPCs, `on_public_user_created`, role separation, and that `dropnote_app` is blocked from DDL and `admin_audit_logs` deletes.

Manual prerequisites:
- `db-backups/` is already in `.gitignore` — **never** commit database dumps.
- Never paste credentials into shell logs or chat; keep connection URLs in `.env`.
- Either native PostgreSQL 17+ client tools (`psql`, `pg_dump`) **or** Docker (`postgres:17-alpine`):
  ```sh
  mkdir -p db-backups/backup-$(date +%Y%m%d-%H%M%S)
  ```
- Create a reusable `row_counts.sql` helper:
  ```sql
  SELECT table_name,
         (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text::int AS row_count
  FROM information_schema.tables
  WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  ORDER BY table_name;
  ```

### Step 1: Take a Read-Only Backup of the Source Database
This does **not** modify the source database:
```sh
export PGSSLMODE=require

psql "$SOURCE_DB_URL" -v ON_ERROR_STOP=1 -Atc "SELECT current_database() || ' | ' || version();" > "$BACKUP_DIR/00_db_version.txt"
pg_dump "$SOURCE_DB_URL" --schema=public --format=custom --no-owner --no-privileges -f "$BACKUP_DIR/00_public_custom.dump"
pg_dump "$SOURCE_DB_URL" --schema=public --schema-only --no-owner --no-privileges -f "$BACKUP_DIR/01_public_schema.sql"
pg_dump "$SOURCE_DB_URL" --schema=public --data-only --no-owner --no-privileges -f "$BACKUP_DIR/02_public_data.sql"
psql "$SOURCE_DB_URL" -v ON_ERROR_STOP=1 -P pager=off -f row_counts.sql > "$BACKUP_DIR/03_row_counts.txt"
```

### Step 2: Clean Data Dump *(One-Time Only When Leaving Old Pre-Squash Supabase)*
If you are migrating from the **pre-squash Supabase DB** (44 tables), produce `02b_public_data_clean.sql` keeping the raw `02_public_data.sql` untouched:
- Drop `COPY` blocks for the 4 retired tables: `demo_people`, `matches`, `radar_passes`, `radar_presence`.
- Strip empty legacy columns: `chats.demo_person_id` and `qr_codes.activated_at`.
- Rename `push_subscriptions.last_used_at` → `updated_at` (filling `\N` with the row's `created_at`).

*(For all **future** migrations between two post-squash 40-table databases, skip Step 2 and use `02_public_data.sql` directly.)*

### Step 3: Target Pre-Flight Safety Check
Confirm the target URL is **distinct** from the source and its `public` schema is **empty**:
```sh
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -Atc "SELECT current_database() || ' | ' || version();"
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';"
```
Stop immediately if the count is not `0`.

### Step 4: Apply the 7 Categorized Portable Migrations
- **Vanilla PostgreSQL / Neon / RDS / Infomaniak / Self-hosted:**
  ```sh
  for f in db/migrations/2026122000000*.sql; do
    echo "Applying $f"
    psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -f "$f"
  done
  ```
- **Fresh Supabase project (alternative):**
  ```sh
  supabase link --project-ref <new-project-ref>
  supabase db push
  ```

### Step 5: Portable Non-Superuser Data Restore
> **Why not `pg_dump --disable-triggers`?** Managed Postgres providers (Neon, Supabase, RDS) restrict `DISABLE TRIGGER ALL` to superusers because it bypasses system FK triggers. Instead, disable **only** `on_public_user_created` so restoring `public.users` does not auto-insert blank `public.profiles` rows that collide with restored profile rows.

Wrap your data dump (`02b_public_data_clean.sql` or `02_public_data.sql` for future moves):
```sql
ALTER TABLE public.users DISABLE TRIGGER on_public_user_created;
-- contents of data dump (COPY blocks)
ALTER TABLE public.users ENABLE TRIGGER on_public_user_created;
```
Load it:
```sh
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -f "$BACKUP_DIR/02b_public_data_clean.sql"
```

### Step 6: Verify Schema, Security, Trigger State, Row Counts & Maintenance RPC
```sh
# 1. Schema & security counts (expect: TABLES=40, FUNCTIONS=13, RLS_DISABLED=0, RLS_POLICIES=0, NON_PUBLIC_FKS=0)
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -Atc "
SELECT 'TABLES=' || count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';
SELECT 'FUNCTIONS=' || count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public';
SELECT 'RLS_DISABLED=' || count(*) FROM pg_tables WHERE schemaname='public' AND rowsecurity = false;
SELECT 'RLS_POLICIES=' || count(*) FROM pg_policies WHERE schemaname='public';
SELECT 'NON_PUBLIC_FKS=' || count(*) FROM pg_constraint c
  JOIN pg_class cl ON cl.oid=c.conrelid
  JOIN pg_namespace n ON n.oid=cl.relnamespace
  JOIN pg_class rf ON rf.oid=c.confrelid
  JOIN pg_namespace rn ON rn.oid=rf.relnamespace
  WHERE c.contype='f' AND n.nspname='public' AND rn.nspname <> 'public';
SELECT 'TRIGGER_ENABLED=' || tgenabled::text FROM pg_trigger WHERE tgname = 'on_public_user_created';
"

# 2. Export target row counts and compare against source 03_row_counts.txt
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -P pager=off -f row_counts.sql > "$BACKUP_DIR/04_new_db_row_counts.txt"
diff -u "$BACKUP_DIR/03_row_counts.txt" "$BACKUP_DIR/04_new_db_row_counts.txt"

# 3. Smoke-test purge_expired_data() safely inside ROLLBACK
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -c "BEGIN; SELECT public.purge_expired_data(); ROLLBACK;"
```
Expect `TRIGGER_ENABLED=O` and **0** row-count mismatches across all 40 active tables.

### Step 7: Storage, `.env` Cutover & Post-Migration Checklist
1. **Configure S3 Object Storage:** Set `ENDPOINT_URL_S3`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`, and `S3_BUCKET` (Neon's `AWS_*` names are also accepted automatically). The adapter uses path-style SigV4 and auto-creates `S3_BUCKET` on first `NoSuchBucket` upload.
2. **Migrate any legacy Supabase avatar URLs:** Run the built-in migration script to download legacy URLs, upload them to S3 (`<userId>/avatar-<timestamp>.<ext>`), verify read-back byte length, and update DB links to `/api/profile/avatar/<userId>/<filename>`:
   ```sh
   npm run db:migrate-avatars -- --dry-run      # Preview matching profiles/users rows
   npm run db:migrate-avatars                   # Download, upload to S3, verify, and update DB
   npm run db:migrate-avatars -- --clear-broken # Only if an old URL is unreachable/4xx (resets avatar_mode='cartoon')
   ```
   Confirm `0` legacy references remain (`npm run db:check` audits both `public.profiles.photo_url` and `public.users.image`).
3. **Switch `.env` / hosting secrets:**
   - Point `DATABASE_URL` to the new database URL.
   - Ensure `BETTER_AUTH_SECRET`, `DEVICE_SESSION_SECRET`, and `EMAIL_HMAC_PEPPER` are explicitly set (keep `EMAIL_HMAC_PEPPER` unchanged from the source DB).
   - Remove `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, and `VITE_SUPABASE_*` once verified.
4. **Clean lockfile (if not already done):** Run `npm install` to drop `@supabase/supabase-js` from `package-lock.json` and `node_modules/`.
5. **Scheduled cleanup on non-`pg_cron` hosts (e.g., Neon):** DropNote's Nitro server already triggers `public.purge_expired_data()` automatically in the background (`maybeRunScheduledCleanup()`). For guaranteed off-traffic cleanup when the server is idle, optionally schedule a periodic job running `SELECT public.purge_expired_data();`.
6. **App smoke test:** Verify Email OTP / Passkey sign-in, avatar upload & display, creating & claiming a DropCode, chat send/edit/delete, push notifications, and `/airnotes`.

---

## 4. Industry-Standard Security & Operational Hygiene

### Two-Role Separation & Least-Privilege Runtime (`dropnote_app`)
- **Runtime (`DATABASE_URL`):** Must use the pooled (`-pooler`) endpoint and the SQL-created `dropnote_app` role (no `CREATE` on `public`, no `DROP`/`TRUNCATE`, no `UPDATE`/`DELETE` on `admin_audit_logs`, `rolsuper = false`, `rolbypassrls = false`, `rolcreatedb = false`, `rolcreaterole = false`).
- **Migrations / Backups (`MIGRATION_DATABASE_URL`):** Must use the direct non-pooler owner role (`neondb_owner`) for CLI and CI jobs **only**. **Never** set `MIGRATION_DATABASE_URL` in the production Nitro/Vercel runtime (`npm run db:check` enforces this when `NODE_ENV=production`).
- **Neon Console UI Pitfall:** Roles created through the Neon Console UI automatically inherit `neon_superuser` (allowing DDL and bypassing RLS). Always create `dropnote_app` via SQL (`CREATE ROLE dropnote_app LOGIN PASSWORD '...'`). `npm run db:check` verifies `pg_has_role('dropnote_app', 'neon_superuser', 'MEMBER') = false`.
- **Defensive Runtime Timeouts:** Migration `07` applies role-level timeouts on `dropnote_app` to stop runaway queries and lock pileups from exhausting serverless connections:
  - `statement_timeout = '15s'`
  - `lock_timeout = '5s'`
  - `idle_in_transaction_session_timeout = '30s'`

### Scheduled Ephemeral Data Purge (Replacing `pg_cron`)
- Because Neon does not run Supabase's `pg_cron`, DropNote's 48h/30d ephemerality and retention guarantees must not rely solely on opportunistic traffic (`maybeRunScheduledCleanup()`).
- Schedule an external cron (Vercel Cron or GitHub Actions cron every 15–30 minutes) to call `public.purge_expired_data()` — either through a secret-authenticated internal endpoint or using a dedicated `dropnote_maintenance` role whose **only** privilege is `EXECUTE ON FUNCTION public.purge_expired_data()`.
- Include 90-day stale `push_subscriptions` pruning inside `purge_expired_data()` in an upcoming migration.

### CI Migration Gate & Neon Branch Previews
- In GitHub Actions on every PR touching `db/migrations/`, spin up a disposable `postgres:17-alpine` (or `18-alpine`) service, create `dropnote_app`, and run:
  ```sh
  npm run db:migrate && npm run db:check
  ```
- Before deploying a new migration (`08+`) to production, test it against an ephemeral copy-on-write **Neon branch** cloned from production data, verify `npm run db:check`, then apply to production.

### Off-Provider Backups & Restore Drills
- Neon point-in-time recovery (PITR) protects against operator mistakes inside Neon, but production requires an **off-provider** backup.
- Schedule a nightly encrypted `npm run db:backup` upload to an independent S3-compatible bucket (preferring Swiss/EU residency such as Infomaniak S3 or EU R2/S3 for `dropnote.ch`).
- Perform a monthly restore drill into a fresh Docker `postgres:17-alpine` container or disposable Neon branch to validate backup integrity and row-count parity.

### Migration Authoring Rules (`08+` Onward)
- Treat migrations `01`–`07` as the **frozen baseline history** (verified via SHA-256 checksums in `app_migrations.applied_migrations`). Never edit an already-applied baseline migration — always create a new numbered file (`08+`).
- Every new table added in `08+` (starting with Milestone 2B `consent_acceptances`, and later `compliance_vault_events`) **must** in the same migration:
  1. `ALTER TABLE public.<table> ENABLE ROW LEVEL SECURITY;`
  2. `REVOKE ALL ON TABLE public.<table> FROM PUBLIC;`
  3. Grant only the minimum required privileges and define a scoped `CREATE POLICY ... TO dropnote_app` (for example, `compliance_vault_events` gets `INSERT`-only grant for `dropnote_app` with zero `SELECT`/`UPDATE`/`DELETE`, paired with KMS envelope encryption so even compromised runtime credentials cannot read vaulted records).
- Note: `scripts/db-check.mjs` tracks exact table/function counts; when adding tables or functions in `08+`, update the expected counts in `scripts/db-check.mjs` in the same PR.

---

## 5. Future Scalability Guidelines (PostgreSQL + Neon)

### Serverless Connection Pooling
- Always point `DATABASE_URL` at Neon's PgBouncer `-pooler` endpoint for Nitro/serverless runtimes; keep `MIGRATION_DATABASE_URL` on the direct non-pooler host (DDL and migrations need session-level semantics).
- Tune `PG_POOL_MAX` in `server/utils/db.ts` (default `10`, clamped `1..50`) conservatively per serverless worker (e.g., `5`–`10`) so concurrent deployments do not exhaust database connection limits during traffic spikes.

### Zero-Downtime Schema Evolution (Expand → Backfill → Contract)
Once production traffic is live, avoid locking DDL (`ALTER TABLE ... ADD COLUMN ... NOT NULL` with volatile defaults or blocking `CREATE INDEX`). Follow the 3-step pattern:
1. **Expand:** Add nullable columns or new tables, and create large indexes with `CREATE INDEX CONCURRENTLY` using `-- no-transaction` within the first 5 non-empty lines of the migration file (supported by `scripts/db-migrate.mjs`, which runs the file outside `BEGIN/COMMIT`).
2. **Backfill:** Deploy app code writing both old and new shapes, and backfill existing rows in small bounded batches.
3. **Contract:** Switch reads to the new shape, verify stability, and drop legacy columns/indexes in a subsequent migration.

### Query & Index Observability (`pg_stat_statements`)
- Enable and review `pg_stat_statements` in Neon to track slowest queries, highest call volumes, and index bloat across hot paths:
  - `messages(chat_id, updated_at)`
  - `chats` participant/activity lookups
  - `air_notes` and `space_posts` proximity queries
  - `qr_scan_events` / `qr_codes` claim paths

### Geospatial & Large-Table Scaling Triggers
- **Geospatial (`air_notes`, `space_posts`):** Current bounding-box + `haversine_m()` indexing performs well through tens of thousands of active rows. Once geospatial row density scales significantly beyond that threshold, migrate those two tables to PostGIS `geography(Point, 4326)` with a `GIST` index.
- **High-Growth Tables (`admin_audit_logs`, `messages`):** If either table grows into multi-million rows, introduce monthly range partitioning (`PARTITION BY RANGE (created_at)`) so expired or archived partitions can be dropped in milliseconds rather than vacuuming large `DELETE` batches.
