# PostgreSQL Database Migrations

Schema definitions, security lockdown, indexes, and atomic/maintenance RPCs live across **7 categorized, provider-independent PostgreSQL migrations** under `db/migrations/` (squashed from the original 21 historical migrations, which remain preserved in git history).

The baseline targets **standard PostgreSQL 17+** (zero `auth.users`, `auth.uid()`, `realtime.messages`, `supabase_realtime`, or `storage.objects` dependencies) so the database can be dumped, restored, and migrated freely across Supabase, Neon, RDS, or self-hosted PostgreSQL. Optional Supabase-specific pieces (`storage.buckets` for `profile-photos`, `anon`/`authenticated`/`service_role` role grants/revokes, and `pg_cron`) are safely guarded and no-op on vanilla PostgreSQL.

1. **`20261220000001_01_core_identity_and_auth.sql`**
   - Shared helpers (`touch_updated_at()`, clamped `haversine_m()`).
   - Consumer Better Auth & Passkey schema (`users`, `auth_sessions`, `auth_accounts`, `auth_verifications`, `user_passkeys`, `banned_email_hashes`).
   - `profiles` + `handle_new_user()` / `on_public_user_created` auto-provision trigger.
   - Guarded `profile-photos` bucket provisioning (`5 MB`, `image/jpeg`, `image/png`, `image/webp`).
   - Cryptographic device identity tables (`devices`, `device_challenges`; `pairing_codes` retired in Migration 14).
2. **`20261220000002_02_notes_chats_contacts.sql`**
   - `qr_codes` (`30d` default unclaimed window, notes, contact QRs, and GPS-pinned DropCodes).
   - `chats` (WhatsApp-style retention: `expires_at DEFAULT NULL`, nullable `anon_token_a`, per-side `left_*_at`, `title_*`, `archived_*_at`, `unarchived_*_at`, `frozen_*`, all 16 indexes).
   - `messages` (including `edited_at`, `deleted_at`, and `updated_at`), `contact_requests`, `push_subscriptions` (`updated_at`), and `cleanup_after_chat_delete()` trigger.
3. **`20261220000003_03_safety_and_moderation.sql`**
   - Peer-blind `user_blocks` and deduplicated `abuse_reports` (with `message_snapshot` JSONB).
4. **`20261220000004_04_host_portal_and_console.sql`**
   - Isolated Better Auth tables for `host.dropnote.ch` (`host_users`, `host_sessions`, `host_accounts`, `host_verifications`, `host_passkeys`) + `host_organizations`.
   - Isolated Better Auth tables for `console.dropnote.ch` (`console_users`, `console_sessions`, `console_accounts`, `console_verifications`, `console_passkeys`) + immutable `admin_audit_logs`.
5. **`20261220000005_05_spaces_and_feed.sql`**
   - `spaces` (linked to consumer `host_id` or B2B `host_org_id` / `host_portal_user_id`), `pool_checkins` (QR+GPS verification & pause-on-exit + `spaces_cleanup_checkins_on_disable` trigger).
   - Multi-promo `space_offers`, `offer_redemptions`, `space_posts` (`edited_at`; Open Space geo columns retired in Migration 15), `space_post_comments` (`edited_at`), `space_post_votes`, and `space_member_mutes`.
6. **`20261220000006_06_airnotes.sql`**
   - Proximity-locked `air_notes` (`edited_at`), `air_note_comments` (`edited_at`), and `air_note_votes`.
7. **`20261220000007_07_security_rpcs_and_maintenance.sql`**
   - Cross-table `cleanup_revoked_device_artifacts()` / `devices_cleanup_on_revoke` trigger.
   - Uniform RLS enable + `REVOKE ALL FROM PUBLIC` (+ guarded `anon`/`authenticated` revoke and `service_role` grant) across all **40** active `public` tables.
   - All **7** final atomic/maintenance RPCs:
     - `increment_qr_claims_atomic(UUID)`
     - `toggle_chat_keep_atomic(UUID, TEXT, BOOLEAN, TIMESTAMPTZ)`
     - `redeem_space_offer_atomic(UUID, UUID, TEXT, UUID, UUID)`
     - `list_chat_summaries(UUID[], INT)`
     - `migrate_devices_into_target_atomic(UUID, UUID, UUID[], TEXT)`
     - `cleanup_expired_anonymous_devices(UUID[], TEXT[], BOOLEAN, INT)`
     - `purge_expired_data(INT, INT)`
   - Guarded `EXECUTE` privileges and guarded `pg_cron` 15-minute schedule (`'matchbox-purge-expired-data'`).
8. **`20261224000008_08_scaling_rate_limits_and_hardening.sql` – `20261226000016_16_profile_avatar_columns.sql`**
   - Shared Postgres rate limiting (`rate_limit_buckets`, `auth_rate_limits`, `consume_rate_limit_atomic`), `dropnote_maintenance` role grants, email reminders & `scheduled_job_configs`, `email_templates`, console RBAC roles, `email_settings`, retirement of `legacy_anon_token` / `anon_token_*` (Migration 13), retirement of `pairing_codes`, `chats.expires_at`, and `profiles.cartoon_url` (Migration 14), retirement of Open Space public feed rows, `space_posts_open_geo_idx`, and `space_posts.{lat,lng,location_label}` (Migration 15), and profile avatar columns (Migration 16).
9. **`20261225000013_13_retire_legacy_anon_tokens.sql`**
   - Idempotently backfills any NULL `device_a`/`device_b`/`owner_device_id` via `devices.legacy_anon_token`, updates `cleanup_after_chat_delete()` and `chats_pending_unjoined_note_idx`, replaces 4-arg `cleanup_expired_anonymous_devices` with 3-arg `(UUID[], BOOLEAN, INT)` and updates `purge_expired_data(INT, INT)` (preserving Migration `08` advisory lock, 90d push pruning, and rate-limit cleanup), then drops `devices.legacy_anon_token`, `chats.anon_token_a`, `chats.anon_token_b`, `qr_codes.owner_anon_token`, and their indexes.

## Applying Migrations & Portable Dump/Restore

Use the built-in scripts (they read `MIGRATION_DATABASE_URL` exclusively — the runtime app reads only `DATABASE_URL` as least-privilege `dropnote_app`):

```sh
npm run db:backup          # Timestamped read-only pg_dump -> db-backups/
npm run db:migrate         # Apply pending db/migrations/*.sql via MIGRATION_DATABASE_URL
npm run db:check           # Verify schema, RLS, checksums, hardened dropnote_app, timeouts & env hygiene
npm run db:migrate-avatars # Migrate legacy Supabase avatar URLs into S3 object storage
```

## Authoring New Migrations (`08+`) & Scalability Rules

- **Baseline Freeze:** Migrations `01`–`07` are frozen and checksum-verified in `app_migrations.applied_migrations`. Never edit an applied baseline file — create a new numbered migration (`08+`).
- **Mandatory Security Per New Table:** Every new table must enable RLS (`ENABLE ROW LEVEL SECURITY`), run `REVOKE ALL ON TABLE ... FROM PUBLIC`, grant only minimal privileges, and add scoped `CREATE POLICY ... TO dropnote_app` rules in the same migration (e.g., `INSERT`-only for `compliance_vault_events`). Update expected object counts in `scripts/db-check.mjs` when adding tables/functions.
- **Zero-Downtime Changes (Expand → Backfill → Contract):** Avoid blocking `NOT NULL` defaults or locks on live tables. Place `-- no-transaction` within the first 5 non-empty lines of a migration when using `CREATE INDEX CONCURRENTLY` (`scripts/db-migrate.mjs` executes it outside `BEGIN/COMMIT`).
- **Preview & Verify Workflow:** Test new production migrations on a copy-on-write **Neon branch** (or ephemeral CI `postgres:17-alpine` / `18-alpine`) with `npm run db:migrate && npm run db:check` before applying to production.
- See Sections 4–5 of [docs/DATABASE_MIGRATION_GUIDE.md](../docs/DATABASE_MIGRATION_GUIDE.md) for the full security, scheduled purge, off-provider backup, and scaling guidelines.

Manual `psql` command:

```sh
# Standard PostgreSQL / Neon / RDS / Supabase Postgres / self-hosted
for f in db/migrations/*.sql; do
  psql "$MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done
```

When restoring a `pg_dump --data-only` file into a freshly migrated database (for example via Docker `postgres:18-alpine`, which supports both PG 18 and PG 17 servers such as Neon PG 18 → Supabase PG 17), wrap the dump outside `pg_dump` 18's `\restrict` / `\unrestrict` lines so it is atomic, clears migration-seeded `public.scheduled_job_configs` rows, and disables/re-enables `on_public_user_created` (works for non-superusers on managed providers):

```sql
BEGIN;
TRUNCATE TABLE public.scheduled_job_configs;
ALTER TABLE public.users DISABLE TRIGGER on_public_user_created;
-- full contents of 02_public_data.sql (including its \restrict / \unrestrict lines)
ALTER TABLE public.users ENABLE TRIGGER on_public_user_created;
COMMIT;
```

For the full step-by-step migration guide, updating an existing Supabase DB vs. starting a new project, and the `SUPABASE_SERVICE_ROLE_KEY` replacement matrix, see [docs/DATABASE_MIGRATION_GUIDE.md](../docs/DATABASE_MIGRATION_GUIDE.md).
