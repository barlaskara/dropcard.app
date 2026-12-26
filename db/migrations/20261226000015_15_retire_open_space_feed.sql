-- ============================================================================
-- Migration 15: Retire Open Space public feed data, geo index, and geo columns
--   Public location-bound posts live exclusively in AirNotes (public.air_notes).
--   Hosted/venue Space Feeds remain active for QR+GPS checked-in venue Spaces,
--   and the public.spaces row for short_id = 'open' is retained for Radar
--   Open Nearby people discovery.
-- ============================================================================

-- 1. Delete legacy Open Space posts (cascades to space_post_comments & space_post_votes)
DELETE FROM public.space_posts
WHERE space_id IN (
  SELECT id FROM public.spaces WHERE lower(short_id) = 'open'
);

-- 2. Delete legacy Open Space mutes
DELETE FROM public.space_member_mutes
WHERE space_id IN (
  SELECT id FROM public.spaces WHERE lower(short_id) = 'open'
);

-- 3. Drop retired Open Space geo partial index & columns
DROP INDEX IF EXISTS public.space_posts_open_geo_idx;

ALTER TABLE public.space_posts
  DROP COLUMN IF EXISTS lat,
  DROP COLUMN IF EXISTS lng,
  DROP COLUMN IF EXISTS location_label;
