# Supabase Database Migrations

All historical incremental patches have been reviewed, deduplicated, and squashed into **4 ordered, idempotent SQL migrations** under `supabase/migrations/`:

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
   - `public.purge_expired_data()` unified cleanup function (chats, messages, DrawCodes, QR links, pairing codes, device challenges, pool check-ins, expired spaces, contact requests, orphaned push subscriptions) + optional `pg_cron` 15-minute schedule.
   - Adds `messages`, `chats`, `space_offers`, and `pool_checkins` to `supabase_realtime`.

## Creating or Updating Tables on Your Supabase Project

When `SUPABASE_DB_URL` is configured, `bootstrap.server.ts` applies pending schema updates automatically on first server query. You can also run migrations manually via Supabase CLI or SQL Editor:

```sh
supabase link --project-ref <your-project-ref>
supabase db push
```
