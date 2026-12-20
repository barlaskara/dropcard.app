-- ============================================================================
-- Migration 05: Spaces 2.0, Check-Ins, Multi-Promo Offers & Space Feed
-- Provider-independent schema for hosted Spaces (linked to consumer host_id
-- or B2B host_org_id / host_portal_user_id), QR+GPS geofenced check-ins with
-- pause-on-exit, multi-promo offers, and coarse geo-scoped Space Feed posts,
-- comments, votes, and mutes.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Spaces (Host Mode Venues, Festivals, Parties & Campus Pools)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.spaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  short_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'other',
  host_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  host_device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  radius_m INT NOT NULL DEFAULT 300,
  active BOOLEAN NOT NULL DEFAULT true,
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  discoverable_on_map BOOLEAN NOT NULL DEFAULT true,
  require_preapproval BOOLEAN NOT NULL DEFAULT false,
  feed_paused BOOLEAN NOT NULL DEFAULT false,
  checkin_ttl_minutes INT NOT NULL DEFAULT 180,
  last_cleared_at TIMESTAMPTZ,
  host_org_id UUID REFERENCES public.host_organizations(id) ON DELETE SET NULL,
  host_portal_user_id UUID REFERENCES public.host_users(id) ON DELETE SET NULL,
  CONSTRAINT spaces_checkin_ttl_minutes_range CHECK (checkin_ttl_minutes BETWEEN 15 AND 1440)
);

CREATE INDEX IF NOT EXISTS spaces_host_device_idx
  ON public.spaces(host_device_id) WHERE host_device_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS spaces_host_id_idx
  ON public.spaces(host_id) WHERE host_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS spaces_host_org_idx
  ON public.spaces(host_org_id) WHERE host_org_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS spaces_host_portal_user_idx
  ON public.spaces(host_portal_user_id) WHERE host_portal_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS spaces_ends_at_idx
  ON public.spaces(ends_at) WHERE ends_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS spaces_inactive_idx
  ON public.spaces(updated_at) WHERE active = false;
CREATE INDEX IF NOT EXISTS spaces_discoverable_geo_idx
  ON public.spaces(lat, lng)
  WHERE active = true AND discoverable_on_map = true AND lat IS NOT NULL AND lng IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS spaces_short_id_lower_idx
  ON public.spaces (lower(short_id));

DROP TRIGGER IF EXISTS spaces_touch_updated_at ON public.spaces;
CREATE TRIGGER spaces_touch_updated_at
  BEFORE UPDATE ON public.spaces
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Unified Pool Check-Ins (QR+GPS Verification & Pause-on-Exit)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pool_checkins (
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  visitor_key TEXT NOT NULL,
  device_id UUID REFERENCES public.devices(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paused_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  verified_qr_at TIMESTAMPTZ,
  PRIMARY KEY (space_id, visitor_key)
);

CREATE INDEX IF NOT EXISTS pool_checkins_live_idx
  ON public.pool_checkins(space_id, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS pool_checkins_last_seen_idx
  ON public.pool_checkins(last_seen_at);
CREATE INDEX IF NOT EXISTS pool_checkins_user_idx
  ON public.pool_checkins(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS pool_checkins_device_idx
  ON public.pool_checkins(device_id) WHERE device_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS pool_checkins_active_headcount_idx
  ON public.pool_checkins(space_id, last_seen_at DESC)
  WHERE paused_at IS NULL;
CREATE INDEX IF NOT EXISTS pool_checkins_expires_at_idx
  ON public.pool_checkins(expires_at)
  WHERE expires_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.cleanup_inactive_pool_checkins_on_space_disable()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.active = false AND OLD.active = true THEN
    DELETE FROM public.pool_checkins
    WHERE space_id = NEW.id
      AND last_seen_at < now() - INTERVAL '30 minutes';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS spaces_cleanup_checkins_on_disable ON public.spaces;
CREATE TRIGGER spaces_cleanup_checkins_on_disable
  AFTER UPDATE OF active ON public.spaces
  FOR EACH ROW
  WHEN (NEW.active = false AND OLD.active = true)
  EXECUTE FUNCTION public.cleanup_inactive_pool_checkins_on_space_disable();

-- ----------------------------------------------------------------------------
-- 3. Multi-Promo Venue Vouchers & Redemptions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.space_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  discount_label TEXT NOT NULL,
  code TEXT NOT NULL,
  terms TEXT NOT NULL DEFAULT 'Order together at the counter & show your mutual match.',
  active BOOLEAN NOT NULL DEFAULT true,
  redemptions_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  trigger_type TEXT NOT NULL DEFAULT 'pair_match',
  max_redemptions INT,
  expires_at TIMESTAMPTZ,
  CONSTRAINT space_offers_trigger_type_check
    CHECK (trigger_type IN ('pair_match', 'game_winner', 'puzzle_match', 'general')),
  CONSTRAINT space_offers_max_redemptions_check
    CHECK (max_redemptions IS NULL OR max_redemptions > 0)
);

CREATE INDEX IF NOT EXISTS space_offers_space_active_idx
  ON public.space_offers(space_id, active, created_at DESC);

DROP TRIGGER IF EXISTS space_offers_touch_updated_at ON public.space_offers;
CREATE TRIGGER space_offers_touch_updated_at
  BEFORE UPDATE ON public.space_offers
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.offer_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES public.space_offers(id) ON DELETE CASCADE,
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  context_key TEXT NOT NULL,
  redeemed_by_device UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  redeemed_by_user UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT offer_redemptions_offer_context_unique UNIQUE (offer_id, context_key)
);

CREATE INDEX IF NOT EXISTS offer_redemptions_space_idx
  ON public.offer_redemptions(space_id, created_at DESC);
CREATE INDEX IF NOT EXISTS offer_redemptions_user_idx
  ON public.offer_redemptions(redeemed_by_user) WHERE redeemed_by_user IS NOT NULL;
CREATE INDEX IF NOT EXISTS offer_redemptions_device_idx
  ON public.offer_redemptions(redeemed_by_device) WHERE redeemed_by_device IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. Unified Space Public Feed & Moderation Tables
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.space_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  author_device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending', 'hidden', 'removed')),
  pinned BOOLEAN NOT NULL DEFAULT false,
  upvotes INT NOT NULL DEFAULT 0,
  downvotes INT NOT NULL DEFAULT 0,
  score INT NOT NULL DEFAULT 0,
  comments_count INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '48 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  lat DOUBLE PRECISION CHECK (lat IS NULL OR lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION CHECK (lng IS NULL OR lng BETWEEN -180 AND 180),
  location_label TEXT CHECK (location_label IS NULL OR char_length(location_label) <= 80),
  edited_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS space_posts_feed_idx
  ON public.space_posts(space_id, status, pinned DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS space_posts_expires_at_idx
  ON public.space_posts(expires_at);
CREATE INDEX IF NOT EXISTS space_posts_author_idx
  ON public.space_posts(author_user_id);
CREATE INDEX IF NOT EXISTS space_posts_open_geo_idx
  ON public.space_posts(space_id, lat, lng)
  WHERE status = 'approved' AND lat IS NOT NULL AND lng IS NOT NULL;

DROP TRIGGER IF EXISTS space_posts_touch_updated_at ON public.space_posts;
CREATE TRIGGER space_posts_touch_updated_at
  BEFORE UPDATE ON public.space_posts
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.space_post_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.space_posts(id) ON DELETE CASCADE,
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  author_device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 300),
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'hidden', 'removed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  edited_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS space_post_comments_post_idx
  ON public.space_post_comments(post_id, created_at ASC);
CREATE INDEX IF NOT EXISTS space_post_comments_space_idx
  ON public.space_post_comments(space_id);

CREATE TABLE IF NOT EXISTS public.space_post_votes (
  post_id UUID NOT NULL REFERENCES public.space_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  value SMALLINT NOT NULL CHECK (value IN (-1, 1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.space_member_mutes (
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  moderator_type TEXT NOT NULL DEFAULT 'host' CHECK (moderator_type IN ('host', 'admin')),
  moderator_id UUID,
  reason TEXT,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (space_id, user_id)
);

CREATE INDEX IF NOT EXISTS space_member_mutes_expires_idx
  ON public.space_member_mutes(expires_at)
  WHERE expires_at IS NOT NULL;
