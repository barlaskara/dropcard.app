# Supabase Database Migrations

Schema definitions, security lockdown policies, indexes, and atomic RPCs live across **18 ordered, idempotent SQL migrations** under `supabase/migrations/`:

1. **`20261115000001_01_identity_profiles_storage.sql`**
   - Shared helpers (`touch_updated_at()`, `haversine_m()`).
   - `public.profiles` + `handle_new_user()` auth signup trigger.
   - Zero-account cryptographic identity tables (`devices`, `device_challenges`, `pairing_codes`) + `devices_cleanup_on_revoke` trigger.
   - Private `profile-photos` Supabase Storage bucket and owner-scoped RLS policies.
2. **`20261115000002_02_sparks_drawcode_chat.sql`**
   - `public.qr_codes` (notes, personal contact codes, and 64x64 DrawCodes with optional GPS pinning).
   - `public.chats`, `public.messages`, `public.contact_requests` (`ON DELETE CASCADE`), and `chats_cleanup_orphaned_qr_after_delete` trigger to remove linked Paper DrawCodes and QR links when chats are deleted or expire.
3. **`20261115000003_03_spaces_host_offers_radar.sql`**
   - Drops legacy `space_members` / `is_space_member()` (superseded by unified `pool_checkins`).
   - Host Mode & Space tables (`spaces`, `pool_checkins`, `space_offers`, `offer_redemptions`) + `spaces_cleanup_checkins_on_disable` trigger.
   - `public.push_subscriptions` for Web Push chat notifications.
   - Scoped `profiles` visibility policies for authenticated owners and active chat participants.
4. **`20261115000004_04_realtime_and_seeds.sql`**
   - `public.purge_expired_data()` unified cleanup function + optional `pg_cron` 15-minute schedule (initial publication setup, later superseded by Migrations `06` & `07`).
5. **`20261123000005_05_anonymous_device_cleanup_audit.sql`**
   - Tightens chat/QR expiry boundaries (`<= now()`) in `cleanup_after_chat_delete()`.
   - Adds `public.cleanup_expired_anonymous_devices()` and expands `public.purge_expired_data()` to sweep expired anonymous device accounts, orphaned messages, and exhausted note QRs.
6. **`20261128000006_06_security_rls_indexes_rpcs.sql`**
   - Revokes public `anon`/`authenticated` PostgREST grants across application tables so all mutations and peer reads execute via Nitro `service_role`; hardens `profile-photos` (`5 MB` limit, image MIME types) and `push_subscriptions` RLS; drops `chats`, `space_offers`, and `pool_checkins` from `supabase_realtime`.
   - Adds missing foreign-key & lookup indexes across chats, QRs, contact requests, devices, check-ins, challenges, redemptions, and spaces.
   - Adds atomic RPCs: `increment_qr_claims_atomic`, `toggle_chat_keep_atomic`, `redeem_space_offer_atomic`, `list_chat_summaries`, `migrate_devices_into_target_atomic`, and hardened cleanup functions.
7. **`20261128000007_07_realtime_security.sql`**
   - Removes `public.messages` from `supabase_realtime` and revokes remaining client `SELECT` grants on `chats` and `messages`.
   - Creates `realtime.messages` RLS policy (`"users receive own private inbox"`) restricting `SELECT` to `broadcast` on `inbox:user:<auth.uid()>` with zero client `INSERT` policy (all broadcasts originate from Nitro REST `/realtime/v1/api/broadcast` using `service_role`).
   - **Note:** `realtime.messages` is owned by `supabase_realtime_admin` and already has RLS enabled (`supautils` permits `CREATE POLICY` directly without `ALTER TABLE`). Never add `ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY` to migrations or `supabase db push` will fail with `ERROR: must be owner of table messages`.
8. **`20261130000008_08_portable_auth_passkeys.sql`**
   - Portable Better Auth & Passkey schema (`public.users`, `auth_sessions`, `auth_accounts`, `auth_verifications`, `user_passkeys`, `banned_email_hashes`) decoupling auth from Supabase's proprietary `auth.users`.
   - Re-points 11 application foreign keys across 9 tables onto `public.users(id)`, moves `on_public_user_created` profile auto-provision trigger onto `public.users`, and revokes `PUBLIC`/`anon`/`authenticated` grants.
9. **`20261202000009_09_safety_blocks_reports_receiver_quota.sql`**
   - Adds `chats.frozen_at` and `chats.frozen_reason` for silent abuse-report / block freezing.
   - Adds peer-blind `public.user_blocks` and `public.abuse_reports` (with deduplicated `(reporter_key, reported_user_id)` unique strike index and `message_snapshot` JSONB), enables RLS, and revokes `PUBLIC`/`anon`/`authenticated` grants.
10. **`20261202000010_10_chat_per_side_leave_and_titles.sql`**
    - Adds `left_a_at`, `left_b_at`, `title_a`, and `title_b` (with partial leave indexes) to `public.chats` for per-side soft chat deletion (`"Left chat"` read-only retention for the remaining peer) and private server-synced custom titles.
11. **`20261203000011_11_spaces_feed_geofence_promos.sql`**
    - Extends `public.spaces` (`discoverable_on_map`, `require_preapproval`, `feed_paused`, `checkin_ttl_minutes`, `last_cleared_at`) and `public.pool_checkins` (`paused_at`, `expires_at`, `verified_qr_at`) for physical QR+GPS check-in & pause-on-exit.
    - Evolves `public.space_offers` (lifts `UNIQUE(space_id)`, adds `trigger_type`, `max_redemptions`, `expires_at`) and `offer_redemptions` (`(offer_id, context_key)`) + updates `redeem_space_offer_atomic`.
    - Creates RLS-locked `public.space_posts`, `public.space_post_comments`, `public.space_post_votes`, and `public.space_member_mutes`, and expands `purge_expired_data()`.
12. **`20261203000012_12_auth_verifications_purge.sql`**
    - Adds expiry indexes on `public.auth_sessions` and `public.banned_email_hashes`.
    - Extends `public.purge_expired_data()` to prune expired `auth_verifications`, `auth_sessions`, and time-bounded `banned_email_hashes` entries alongside all existing cleanup steps.
13. **`20261203000013_13_airnotes.sql`**
    - Creates RLS-locked `public.air_notes`, `public.air_note_comments`, and `public.air_note_votes` tables (custom 25m–1000m radius, `public` / `friends` / `private` visibility, up to 90-day expiry).
    - Extends `public.purge_expired_data()` to remove expired and week-old removed AirNotes alongside all existing cleanup steps.
14. **`20261203000014_14_host_portal_console_planes.sql`**
    - Creates completely isolated Better Auth tables for `host.dropnote.ch` (`host_users`, `host_sessions`, `host_accounts`, `host_verifications`, `host_passkeys`) and `console.dropnote.ch` (`console_users`, `console_sessions`, `console_accounts`, `console_verifications`, `console_passkeys`).
    - Adds `public.host_organizations` (business profile, subscription/POS/ERP metadata, `unverified` / `verified` / `suspended` state), `public.admin_audit_logs`, links `public.spaces` (`host_org_id`, `host_portal_user_id`), and extends `public.purge_expired_data()`.
15. **`20261204000015_15_location_open_feed_and_edits.sql`**
    - Adds optional coarse geo columns (`lat`, `lng`, `location_label` + partial geo index) to `public.space_posts` so Open Space feeds scope cleanly by area.
    - Adds explicit `edited_at` timestamps to `public.space_posts`, `public.space_post_comments`, `public.air_notes`, and `public.air_note_comments`.
16. **`20261208000016_16_note_join_48h_timer.sql`**
    - Changes `public.qr_codes.expires_at` default to `now() + INTERVAL '7 days'` and `public.chats.expires_at` default to `NULL` so pending unjoined chats do not start their 48h countdown until another participant scans/joins.
    - Adds partial index `chats_pending_unjoined_note_idx` and updates `public.purge_expired_data()` so expired 7-day unjoined pending chats are cleaned up cleanly while live joined chats keep their linked QR metadata.
17. **`20261211000017_17_immediate_dropcode_qr_cleanup.sql`**
    - Updates `cleanup_after_chat_delete()` and `purge_expired_data()` to immediately delete `qr_codes` (`kind = 'note'`) once claimed/exhausted, locked, expired, frozen, or left by the creator (or either party on a 1-to-1 chat), enabling immediate reuse of hand-drawn DropCodes.
18. **`20261217000018_18_chat_message_edit_delete.sql`**
    - Adds `edited_at`, `deleted_at`, and `updated_at` (with `(chat_id, updated_at)` index) to `public.messages` for individual message editing and wipe-body soft-deletion synced via incremental polling, and updates `list_chat_summaries()` to exclude deleted messages from unread counts and show `"This message was deleted"` as latest preview.

## Applying Migrations on Your Supabase Project

Apply migrations via the Supabase CLI or SQL Editor:

```sh
supabase link --project-ref <your-project-ref>
supabase db push
```
