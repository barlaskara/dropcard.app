-- ============================================================================
-- Migration 06: AirNotes (Proximity-Locked Geo-Notes)
-- Provider-independent schema for air_notes, air_note_comments, and
-- air_note_votes including explicit edited_at timestamps.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.air_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  author_device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'friends', 'private')),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  place_label TEXT CHECK (place_label IS NULL OR char_length(place_label) <= 80),
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  radius_m INT NOT NULL DEFAULT 100 CHECK (radius_m BETWEEN 25 AND 1000),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden', 'removed')),
  upvotes INT NOT NULL DEFAULT 0,
  downvotes INT NOT NULL DEFAULT 0,
  score INT NOT NULL DEFAULT 0,
  comments_count INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  edited_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS air_notes_geo_active_idx
  ON public.air_notes(lat, lng)
  WHERE status = 'active';
CREATE INDEX IF NOT EXISTS air_notes_author_idx
  ON public.air_notes(author_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS air_notes_expires_idx
  ON public.air_notes(expires_at);

DROP TRIGGER IF EXISTS air_notes_touch_updated_at ON public.air_notes;
CREATE TRIGGER air_notes_touch_updated_at
  BEFORE UPDATE ON public.air_notes
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.air_note_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  air_note_id UUID NOT NULL REFERENCES public.air_notes(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  author_device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 300),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden', 'removed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  edited_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS air_note_comments_note_idx
  ON public.air_note_comments(air_note_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.air_note_votes (
  air_note_id UUID NOT NULL REFERENCES public.air_notes(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  value SMALLINT NOT NULL CHECK (value IN (-1, 1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (air_note_id, user_id)
);
