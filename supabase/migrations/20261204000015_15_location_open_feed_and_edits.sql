-- ============================================================================
-- Migration 15: Location-Scoped Open Space Feed & Edit Support for Space Feed
-- Posts/Comments and AirNotes/AirNote Comments
-- ============================================================================

ALTER TABLE public.space_posts
  ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION CHECK (lat IS NULL OR lat BETWEEN -90 AND 90),
  ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION CHECK (lng IS NULL OR lng BETWEEN -180 AND 180),
  ADD COLUMN IF NOT EXISTS location_label TEXT CHECK (location_label IS NULL OR char_length(location_label) <= 80),
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS space_posts_open_geo_idx
  ON public.space_posts (space_id, lat, lng)
  WHERE status = 'approved' AND lat IS NOT NULL AND lng IS NOT NULL;

ALTER TABLE public.space_post_comments
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

ALTER TABLE public.air_notes
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

ALTER TABLE public.air_note_comments
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
