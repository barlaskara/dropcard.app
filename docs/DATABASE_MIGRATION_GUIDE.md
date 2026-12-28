# DropNote Portable Database & Storage Migration Guide

This guide documents:
1. **What `SUPABASE_SERVICE_ROLE_KEY` used to do** and exactly what replaces it in the provider-independent architecture.
2. **Whether to update the existing Supabase DB in-place or start a new project** (with exact steps for both).
3. **Provisioning a brand-new database from scratch & step-by-step portable PostgreSQL migration** (three-role setup → `pg_dump` → 18 migrations `01`–`18` → non-superuser data restore → verification → storage/cron/env cutover) that works identically on **Neon, Supabase, AWS RDS, Infomaniak, Hetzner, or self-hosted PostgreSQL 17+**.

---

## 1. What `SUPABASE_SERVICE_ROLE_KEY` Did & What Replaces It

Previously, `SUPABASE_SERVICE_ROLE_KEY` was a single all-in-one admin credential used by `server/utils/supabase.ts` (`supabaseAdmin`). DropNote now runs with **zero `@supabase/supabase-js` runtime dependencies** — every responsibility has a dedicated, portable replacement:

| Previous Role of `SUPABASE_SERVICE_ROLE_KEY` | Replacement in Current Implementation | Env Var(s) |
| :--- | :--- | :--- |
| **Database queries & RPCs bypassing RLS** (`supabaseAdmin.from(...)`, `supabaseAdmin.rpc(...)`) | Direct PostgreSQL connection pool (`pg.Pool` in `server/utils/db.ts`) backing all 12 `Postgres*Repository` classes and `server/utils/*`. Uses strict **three-role separation**: runtime connects as least-privilege `dropnote_app` over the pooled endpoint (with `TO dropnote_app` RLS policies and `15s`/`5s`/`30s` timeouts), schema migrations/backups use the direct owner role (`neondb_owner`), and scheduled global purges use zero-table-privilege `dropnote_maintenance` (`60s`/`10s`/`60s` timeouts). | Runtime: `DATABASE_URL` (`dropnote_app`, pooled). CLI/CI only: `MIGRATION_DATABASE_URL` (owner, direct). Cron/CLI only: `MAINTENANCE_DATABASE_URL` (`dropnote_maintenance`, direct). |
| **Object Storage uploads, signed URLs & deletes** (`supabaseAdmin.storage.from("profile-photos")`) | Zero-dependency AWS Signature V4 S3 client (`S3ObjectStorageAdapter` in `packages/backend/src/kernel/storage/` + `server/utils/storage.ts`), proxied through `POST /api/profile/avatar` and `GET /api/profile/avatar/{userId}/{filename}`. Works with Neon Object Storage, Cloudflare R2, AWS S3, Infomaniak S3, or MinIO. | `ENDPOINT_URL_S3`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`, `S3_BUCKET` |
| **Account deletion** (`supabaseAdmin.auth.admin.deleteUser()`) | Better Auth owns identity directly in `public.users`. Account deletion runs `DELETE FROM public.users WHERE id = $1::uuid` (`PostgresIdentityRepository`) and calls `objectStorage.deletePrefix("${userId}/")`. | `DATABASE_URL` + S3 vars |
| **Fallback secret derivation** for `mb_device` cookies and Better Auth signing keys | Removed. Explicit, dedicated server secrets are used so rotating storage or DB credentials never invalidates user sessions. | `BETTER_AUTH_SECRET`, `DEVICE_SESSION_SECRET`, `EMAIL_HMAC_PEPPER` |
| **Optional Realtime REST broadcast** (`/realtime/v1/api/broadcast`) | Removed from `server/utils/realtime.ts` (now a clean provider-independent no-op `RealtimePort` swap point). Live updates run via Nitro adaptive polling (`POST /api/chats/poll`, conditional `POST /api/chats/list`) + VAPID Web Push (`server/utils/push.ts`). | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |

### Production Secret Checklist (Before Removing `SUPABASE_SERVICE_ROLE_KEY`)
Because `SUPABASE_SERVICE_ROLE_KEY` is no longer a fallback for session signing:
- [ ] `BETTER_AUTH_SECRET` — set explicitly to a strong random 32+ char secret (required in production).
- [ ] `DEVICE_SESSION_SECRET` — set explicitly (in production, `server/utils/device-session.ts` fails fast if none of `DEVICE_SESSION_SECRET`, `BETTER_AUTH_SECRET`, or `AUTH_SECRET` is configured).
- [ ] `EMAIL_HMAC_PEPPER` — set explicitly (keep identical across DB moves so `banned_email_hashes` and `email_hmac` values remain consistent!).
- [ ] `DATABASE_URL` — pointing at the target PostgreSQL 17+ database using the pooled `dropnote_app` role (optionally tune `PG_POOL_MAX`, default `10`).
- [ ] `DISABLE_IN_REQUEST_CLEANUP=true` — set **only after** external cron (`.github/workflows/db-purge.yml` or VPS `crontab`) is verified active.
- [ ] Confirm **neither** `MIGRATION_DATABASE_URL` **nor** `MAINTENANCE_DATABASE_URL` is set in the production web/Vercel runtime (`npm run db:check` enforces this when `NODE_ENV=production`).
- [ ] `ENDPOINT_URL_S3` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` / `S3_REGION` / `S3_BUCKET`.

---

## 2. Update Existing Supabase DB vs. Start a New Project

### Recommendation: **Start a New Project / Database**
Keep your current Supabase project (`vhkbjhmhkdlebmumiliy`) untouched as a live rollback backup, and run the 18 portable migrations (`01`–`18`) + clean data restore onto a fresh target (Neon + Neon S3, or a fresh Supabase project).

| Criterion | Option A: New Project / Database *(Recommended)* | Option B: Update Existing Supabase DB In-Place |
| :--- | :--- | :--- |
| **Risk & rollback** | **Zero risk** — old DB stays 100% intact; rollback is simply switching `DATABASE_URL` back. | Higher risk — destructive DDL drops legacy tables/columns/policies on the live DB. |
| **Cleanliness** | Starts with **exactly** 45 tables, 13 functions, 0 legacy `auth.uid()` policies, and clean migration history (`01`–`18`). | Requires manual cleanup SQL to drop old drifted tables, columns, and 27 legacy `auth.uid()` policies. |
| **Migration history** | Fresh `app_migrations.applied_migrations` table (or clean `psql` baseline `01`–`16`). | Requires `supabase migration repair` for all 21 old + new timestamps. |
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

## 3. Provisioning a Brand-New DB & Step-by-Step Portable Migration

### Quick Start: Provisioning a Brand-New Database From Scratch
Use this checklist whenever creating a **fresh** Neon, AWS RDS, Infomaniak, Hetzner, or local PostgreSQL 17+ database with no existing data to copy:

1. **Create both least-privilege roles via SQL** on the direct owner connection (`MIGRATION_DATABASE_URL` — never via the Neon Console UI, otherwise they inherit `neon_superuser`):
   ```sql
   CREATE ROLE dropnote_app LOGIN PASSWORD 'strong-app-password';
   CREATE ROLE dropnote_maintenance LOGIN PASSWORD 'strong-maintenance-password';
   ```
   > Creating both roles **before** running migrations lets Migrations `07`, `08`, and `09` automatically apply all RLS policies, grants, and role timeouts in one pass.

2. **Set the three connection URLs** (keep `MIGRATION_DATABASE_URL` and `MAINTENANCE_DATABASE_URL` out of the production web runtime):
   - `DATABASE_URL` → `dropnote_app` (pooled `-pooler` endpoint on Neon; set in Vercel / app server).
   - `MIGRATION_DATABASE_URL` → owner role (direct non-pooler endpoint on Neon; local `.env` / CI only).
   - `MAINTENANCE_DATABASE_URL` → `dropnote_maintenance` (direct non-pooler endpoint on Neon; local `.env` / GitHub Actions secret only).
   - **Supabase endpoint split:** Use Supavisor **Transaction Pooler (`:6543`)** with username `dropnote_app.<project_ref>@aws-1-<region>.pooler.supabase.com:6543` for runtime `DATABASE_URL` (required on Vercel/serverless to avoid `EMAXCONNSESSION` 15-client session-mode caps; DropNote uses unnamed queries and transaction-scoped advisory locks). Use the **Direct connection** (`<role>@db.<project_ref>.supabase.co:5432`, without `.<project_ref>` in the username) for `MIGRATION_DATABASE_URL` (`postgres`) and `MAINTENANCE_DATABASE_URL` (`dropnote_maintenance`). *(Note: `db.<project_ref>.supabase.co` is IPv6-only on projects without the IPv4 add-on; on IPv4-only networks fall back to Session Pooler `<role>.<project_ref>@aws-1-<region>.pooler.supabase.com:5432`. `scripts/db-check.mjs` automatically strips `.<project_ref>` for `*.pooler.supabase.com` hosts when auditing `pg_roles`.)*

3. **Apply all migrations (`01`–`18`), verify, and dry-run the purge:**
   ```sh
   npm run db:migrate
   npm run db:check
   npm run db:purge -- --dry-run
   ```
   Expect **45** public tables, **13** public functions, **0** tables with RLS disabled, `dropnote_app` restricted to DML (DDL and audit `UPDATE`/`DELETE` denied), and `dropnote_maintenance` restricted to `EXECUTE public.purge_expired_data()` (**0** table grants).

4. **Wire scheduled maintenance & hosting env:**
   - Add `MAINTENANCE_DATABASE_URL` as a GitHub Actions **repository secret** for `.github/workflows/db-purge.yml` (nightly at `03:17 UTC` via direct `psql`), or schedule `psql "$MAINTENANCE_DATABASE_URL" -v ON_ERROR_STOP=1 -c "SELECT public.purge_expired_data();"` via VPS `crontab`.
   - Once verified (trigger `workflow_dispatch` with `dry_run: true` first), set `DISABLE_IN_REQUEST_CLEANUP=true` in Vercel / production web runtime so HTTP requests never run the global sweep.

---

### Step 0: Built-In npm Scripts & Prerequisites (Migrating Existing Data)
The repo ships five scripts that enforce three-role separation (`MIGRATION_DATABASE_URL` for owner DDL/dumps, `DATABASE_URL` for runtime least-privilege `dropnote_app`, `MAINTENANCE_DATABASE_URL` for zero-table-privilege `dropnote_maintenance`):
- `npm run db:backup` — takes a timestamped read-only `pg_dump` into gitignored `db-backups/` (uses local `pg_dump` or Docker `postgres:18-alpine`, overrideable via `PG_DOCKER_IMAGE`; PG 18 `pg_dump`/`psql` supports both PG 18 and PG 17 servers, e.g. Neon PG 18 → Supabase PG 17).
- `npm run db:migrate` — applies pending `db/migrations/*.sql` using `MIGRATION_DATABASE_URL` exclusively (tracks SHA-256 hashes in `app_migrations.applied_migrations`).
- `npm run db:check` — verifies schema counts (`45` tables, `13` functions), RLS, RPCs, `on_public_user_created`, three-role separation, that `dropnote_app` is blocked from DDL and `admin_audit_logs` deletes, that `dropnote_maintenance` has zero table grants, and that neither privileged URL is present when `NODE_ENV=production`.
- `npm run db:purge` — executes `public.purge_expired_data()` via `MAINTENANCE_DATABASE_URL` (supports `--dry-run`).
- `npm run db:migrate-avatars` — migrates legacy Supabase avatar URLs to S3-compatible storage.

Manual prerequisites:
- `db-backups/` is already in `.gitignore` — **never** commit database dumps.
- Never paste credentials into shell logs or chat; keep connection URLs in `.env`.
- Either native PostgreSQL 18 client tools (`psql`, `pg_dump`) **or** Docker (`postgres:18-alpine`, which works cleanly against both PG 18 and PG 17 servers such as Neon PG 18 → Supabase PG 17):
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

*(For all **future** migrations between two post-squash databases, skip Step 2 and use `02_public_data.sql` directly.)*

### Step 3: Target Pre-Flight Safety Check & Role Creation
Confirm the target URL is **distinct** from the source and its `public` schema is **empty**:
```sh
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -Atc "SELECT current_database() || ' | ' || version();"
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';"
```
Stop immediately if the count is not `0`.

Then create both least-privilege roles via SQL (never via the Neon Console UI):
```sql
CREATE ROLE dropnote_app LOGIN PASSWORD 'strong-app-password';
CREATE ROLE dropnote_maintenance LOGIN PASSWORD 'strong-maintenance-password';
```

### Step 4: Apply All Portable Migrations (`01`–`18`)
- **Recommended (`npm run db:migrate`, tracks checksums in `app_migrations.applied_migrations`):**
  ```sh
  npm run db:migrate
  ```
- **Manual `psql` alternative (Vanilla PostgreSQL / Neon / RDS / Infomaniak / Self-hosted):**
  ```sh
  for f in db/migrations/*.sql; do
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
>
> **Migration-seeded tables:** Migration `10` seeds 2 default rows into `public.scheduled_job_configs`. Truncate it before loading `02_public_data.sql` so `COPY public.scheduled_job_configs` does not hit a primary-key collision.

Wrap your data dump (`02_public_data.sql`, or `02b_public_data_clean.sql` when leaving pre-squash Supabase) into `02_public_data_wrapped.sql` (leaving raw `02_public_data.sql` untouched) with an atomic transaction **outside** `pg_dump` 18's `\restrict` / `\unrestrict` directives so any error rolls back cleanly and leaves `on_public_user_created` enabled:
```sql
BEGIN;
TRUNCATE TABLE public.scheduled_job_configs;
ALTER TABLE public.users DISABLE TRIGGER on_public_user_created;
-- full contents of 02_public_data.sql (including its \restrict / \unrestrict lines)
ALTER TABLE public.users ENABLE TRIGGER on_public_user_created;
COMMIT;
```
Load it with native `psql`:
```sh
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -f "$BACKUP_DIR/02_public_data_wrapped.sql"
```
Or via Docker `postgres:18-alpine` when `psql` is not installed locally (works for PG 18 and PG 17 targets, including Neon PG 18 → Supabase PG 17):
```sh
docker run --rm -e PGSSLMODE=require -e TARGET_DB_URL="$TARGET_DB_URL" \
  -v "$PWD/$BACKUP_DIR:/in:ro" postgres:18-alpine \
  sh -c 'psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -f /in/02_public_data_wrapped.sql'
```
*(When running `npm run db:check` or `npm run db:purge -- --dry-run` against an alternate target before updating `.env`, override `MIGRATION_DATABASE_URL`, `DATABASE_URL`, and `MAINTENANCE_DATABASE_URL` in the command environment so they take precedence over `.env`.)*

### Step 6: Verify Schema, Security, Roles, Trigger State & Row Counts
The canonical verifier checks schema counts, RLS, checksums, all three roles, and timeout defaults:
```sh
npm run db:check
```

Manual SQL equivalent (expect: `TABLES=45`, `FUNCTIONS=13`, `RLS_DISABLED=0`, `NON_PUBLIC_FKS=0`, `TRIGGER_ENABLED=O`; `RLS_POLICIES` will contain only the scoped `dropnote_app` policies and **0** legacy `auth.uid()` policies):
```sh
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

# Export target row counts and compare against source 03_row_counts.txt
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -P pager=off -f row_counts.sql > "$BACKUP_DIR/04_new_db_row_counts.txt"
diff -u "$BACKUP_DIR/03_row_counts.txt" "$BACKUP_DIR/04_new_db_row_counts.txt"

# Dry-run purge_expired_data() safely via dropnote_maintenance inside ROLLBACK
npm run db:purge -- --dry-run
```
Expect `TRIGGER_ENABLED=O` and **0** row-count mismatches across all data-restored tables (`auth_rate_limits` and `rate_limit_buckets` start empty on migrations from pre-`08` databases).

### Step 7: Storage, `.env` Cutover & Post-Migration Checklist
1. **Configure S3 Object Storage:** Set `ENDPOINT_URL_S3`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`, and `S3_BUCKET`. The adapter uses path-style SigV4 and auto-creates `S3_BUCKET` on first `NoSuchBucket` upload.
2. **Migrate any legacy Supabase avatar URLs:** Run the built-in migration script to download legacy URLs, upload them to S3 (`<userId>/avatar-<timestamp>.<ext>`), verify read-back byte length, and update DB links to `/api/profile/avatar/<userId>/<filename>`:
   ```sh
   npm run db:migrate-avatars -- --dry-run      # Preview matching profiles/users rows
   npm run db:migrate-avatars                   # Download, upload to S3, verify, and update DB
   npm run db:migrate-avatars -- --clear-broken # Only if an old URL is unreachable/4xx (resets avatar_mode='cartoon')
   ```
   Confirm `0` legacy references remain (`npm run db:check` audits both `public.profiles.photo_url` and `public.users.image`).
3. **Switch `.env` / hosting secrets:**
   - Point `DATABASE_URL` to the pooled `dropnote_app` URL (optionally set `PG_POOL_MAX`, default `10`).
   - Keep `MIGRATION_DATABASE_URL` (owner, direct) and `MAINTENANCE_DATABASE_URL` (`dropnote_maintenance`, direct) strictly in local `.env` / CI secrets — **never** in Vercel / production web runtime.
   - Ensure `BETTER_AUTH_SECRET`, `DEVICE_SESSION_SECRET`, and `EMAIL_HMAC_PEPPER` are explicitly set (keep `EMAIL_HMAC_PEPPER` unchanged from the source DB).
   - Remove `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, and `VITE_SUPABASE_*` once verified.
4. **Clean lockfile (if not already done):** Run `npm install` to drop `@supabase/supabase-js` from `package-lock.json` and `node_modules/`.
5. **Scheduled cleanup on non-`pg_cron` hosts (e.g., Neon):** Add `MAINTENANCE_DATABASE_URL` as a GitHub Actions secret for `.github/workflows/db-purge.yml` (nightly at `03:17 UTC` via direct `psql`) and test once with `workflow_dispatch` (`dry_run: true`) or locally with `npm run db:purge -- --dry-run`. Once active, set `DISABLE_IN_REQUEST_CLEANUP=true` on your production web runtime so HTTP requests never run the global sweep.
6. **App smoke test:** Verify Email OTP / Passkey sign-in, avatar upload & display, creating & claiming a DropCode, chat send/edit/delete, push notifications, and `/airnotes`.

---

## 4. Industry-Standard Security & Operational Hygiene

### Three-Role Separation (Owner / `dropnote_app` / `dropnote_maintenance`)

| Role | Env Var | Endpoint | DDL | Table Privileges | RPCs | Timeouts (`stmt` / `lock` / `idle_tx`) | Allowed In |
| :--- | :--- | :--- | :---: | :--- | :--- | :---: | :--- |
| **Owner** (`neondb_owner` / `postgres`) | `MIGRATION_DATABASE_URL` | Direct (non-pooler) | Full | Full | Full | Provider default | Local CLI & CI migrations/backups **only** |
| **Runtime** (`dropnote_app`) | `DATABASE_URL` | Pooled (`-pooler`) | **None** | `SELECT`/`INSERT`/`UPDATE`/`DELETE` on 41 tables; `SELECT`/`INSERT` only on `admin_audit_logs` (RLS enforced) | All runtime RPCs + `purge_expired_data` | `15s` / `5s` / `30s` | Vercel / Nitro app runtime |
| **Maintenance** (`dropnote_maintenance`) | `MAINTENANCE_DATABASE_URL` | Direct (non-pooler) | **None** | **Zero** table grants in `public` | `EXECUTE` on `purge_expired_data(INT, INT)` **only** | `60s` / `10s` / `60s` | Local CLI (`db:purge`), GitHub Actions cron, or VPS `crontab` **only** |

- **Never set privileged URLs in production app runtime:** `MIGRATION_DATABASE_URL` and `MAINTENANCE_DATABASE_URL` must never be added to Vercel or Nitro app env (`npm run db:check` enforces this when `NODE_ENV=production`).
- **Neon Console UI Pitfall:** Roles created through the Neon Console UI automatically inherit `neon_superuser` (allowing DDL and bypassing RLS). Always create **both** `dropnote_app` and `dropnote_maintenance` via SQL (`CREATE ROLE ... LOGIN PASSWORD '...'`). `npm run db:check` verifies `pg_has_role(..., 'neon_superuser', 'MEMBER') = false` for both.

### Scheduled Ephemeral Data Purge (Replacing `pg_cron`)
- Because Neon does not run Supabase's `pg_cron`, DropNote separates global sweeps from user traffic using a dedicated zero-table-privilege `dropnote_maintenance` role (grants & `60s`/`10s`/`60s` timeouts managed by Migration `09`, `db/migrations/20261224000009_09_maintenance_role_grants.sql`).
- Create the role once via SQL on your owner connection (`MIGRATION_DATABASE_URL`, never via the Neon Console UI):
  ```sql
  CREATE ROLE dropnote_maintenance LOGIN PASSWORD 'strong-random-password';
  ```
  Then apply Migration `09` (`npm run db:migrate`) and verify zero table privileges with `npm run db:check` (with `MAINTENANCE_DATABASE_URL` set in `.env` locally — never in the production web runtime).
- Run locally on demand via:
  ```sh
  npm run db:purge -- --dry-run   # Preview inside BEGIN ... ROLLBACK
  npm run db:purge                # Execute SELECT public.purge_expired_data(...)
  ```
- For automated scheduling while on Vercel (or any host), configure the `MAINTENANCE_DATABASE_URL` GitHub Actions secret for `.github/workflows/db-purge.yml` (nightly at `03:17 UTC` via direct `psql`, minimizing Neon auto-suspend wake-ups). Once active, set `DISABLE_IN_REQUEST_CLEANUP=true` on your Nitro/Vercel runtime so HTTP requests never run the global sweep.
- Stale 90-day `push_subscriptions` pruning, expired `rate_limit_buckets`/`auth_rate_limits` cleanup, and the `pg_try_advisory_xact_lock` guard are all included in Migration `08`.

### CI Migration Gate & Neon Branch Previews
- In GitHub Actions on every PR touching `db/migrations/`, spin up a disposable `postgres:17-alpine` (or `18-alpine`) service, create both `dropnote_app` and `dropnote_maintenance`, and run:
  ```sh
  npm run db:migrate && npm run db:check
  ```
- Before deploying a new migration (`10+`) to production, test it against an ephemeral copy-on-write **Neon branch** cloned from production data, verify `npm run db:check`, then apply to production.

### Off-Provider Backups & Restore Drills
- Neon point-in-time recovery (PITR) protects against operator mistakes inside Neon, but production requires an **off-provider** backup.
- Schedule a nightly encrypted `npm run db:backup` upload to an independent S3-compatible bucket (preferring Swiss/EU residency such as Infomaniak S3 or EU R2/S3 for `dropnote.ch`).
- Perform a monthly restore drill into a fresh Docker `postgres:18-alpine` container or disposable Neon branch to validate backup integrity and row-count parity.

### Migration Authoring Rules (`19+` Onward)
- Treat migrations `01`–`18` as the **frozen applied history** (verified via SHA-256 checksums in `app_migrations.applied_migrations`). Never edit an already-applied migration — always create a new numbered file (`19+`).
  - Migration `10` (`20261224000010_10_email_reminders_and_scheduled_jobs.sql`) adds `chats.last_read_{a,b}_at` (backfilled from `last_activity_at`), `users.{email_reminders_enabled,last_unread_reminder_at,last_active_at}`, and `public.scheduled_job_configs` (RLS + `dropnote_app` DML only; **0** grants to `dropnote_maintenance`). Driven hourly by `.github/workflows/scheduled-jobs.yml` calling `POST /api/internal/jobs/tick` (Bearer `CRON_SECRET`).
  - Migration `11` (`20261224000011_11_email_templates.sql`) adds `public.email_templates` (structured template overrides, RLS + `dropnote_app` DML only; **0** grants to `dropnote_maintenance`).
  - Migration `17` (`20261228000017_17_user_radar_opt_in.sql`) adds `public.users.radar_enabled BOOLEAN NOT NULL DEFAULT false` for explicit per-user Radar opt-in.
  - Migration `18` (`20261228000018_18_radar_waves_and_checkin_geo.sql`) creates `public.radar_waves` (RLS + `dropnote_app` DML only; **0** grants to `dropnote_maintenance`), adds coarse `lat`/`lng` + `pool_checkins_open_geo_idx` on `public.pool_checkins`, drops the redundant `spaces_cleanup_checkins_on_disable` trigger/function, and updates `public.purge_expired_data(INT, INT)` to prune expired `radar_waves` (see [docs/RADAR_AND_SPACES.md](./RADAR_AND_SPACES.md)).
- Every new table added in `19+` (starting with Milestone 2B `consent_acceptances`, and later `compliance_vault_events`) **must** in the same migration:
  1. `ALTER TABLE public.<table> ENABLE ROW LEVEL SECURITY;`
  2. `REVOKE ALL ON TABLE public.<table> FROM PUBLIC;`
  3. Grant only the minimum required privileges and define a scoped `CREATE POLICY ... TO dropnote_app` (for example, `compliance_vault_events` gets `INSERT`-only grant for `dropnote_app` with zero `SELECT`/`UPDATE`/`DELETE`, paired with KMS envelope encryption so even compromised runtime credentials cannot read vaulted records).
  4. Never grant table privileges to `dropnote_maintenance` (it only ever gets `EXECUTE ON FUNCTION public.purge_expired_data(INT, INT)`).
- Note: `scripts/db-check.mjs` tracks exact table/function counts (currently `45` tables, `13` functions); when adding tables or functions in `19+`, update the expected counts in `scripts/db-check.mjs` in the same PR.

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
  - `air_notes` proximity queries
  - `qr_scan_events` / `qr_codes` claim paths

### Geospatial & Large-Table Scaling Triggers
- **Geospatial (`air_notes`):** Current bounding-box + `haversine_m()` indexing performs well through tens of thousands of active rows. Once geospatial row density scales significantly beyond that threshold, migrate `air_notes` to PostGIS `geography(Point, 4326)` with a `GIST` index.
- **High-Growth Tables (`admin_audit_logs`, `messages`):** If either table grows into multi-million rows, introduce monthly range partitioning (`PARTITION BY RANGE (created_at)`) so expired or archived partitions can be dropped in milliseconds rather than vacuuming large `DELETE` batches.
