-- ============================================================================
-- Migration 11: Spaces 2.0 — Physical QR+GPS Geofence, Pause-on-Exit,
-- Multi-Promo Vouchers, Unified Space Public Feed (Posts, Comments, Up/Down
-- Votes), and Host/Admin Space Moderation
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend public.spaces for Map Discovery, Feed Moderation & Check-In TTL
-- ----------------------------------------------------------------------------
ALTER TABLE public.spaces
  ADD COLUMN IF NOT EXISTS discoverable_on_map BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS require_preapproval BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS feed_paused BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS checkin_ttl_minutes INT NOT NULL DEFAULT 180,
  ADD COLUMN IF NOT EXISTS last_cleared_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'spaces_checkin_ttl_minutes_range'
      AND conrelid = 'public.spaces'::regclass
  ) THEN
    ALTER TABLE public.spaces
      ADD CONSTRAINT spaces_checkin_ttl_minutes_range
      CHECK (checkin_ttl_minutes BETWEEN 15 AND 1440);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS spaces_discoverable_geo_idx
  ON public.spaces (lat, lng)
  WHERE active = true AND discoverable_on_map = true AND lat IS NOT NULL AND lng IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Extend public.pool_checkins for QR+GPS Verification & Pause-on-Exit
-- ----------------------------------------------------------------------------
ALTER TABLE public.pool_checkins
  ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verified_qr_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS pool_checkins_active_headcount_idx
  ON public.pool_checkins (space_id, last_seen_at DESC)
  WHERE paused_at IS NULL;

CREATE INDEX IF NOT EXISTS pool_checkins_expires_at_idx
  ON public.pool_checkins (expires_at)
  WHERE expires_at IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. Multi-Promo Venue Vouchers (space_offers & offer_redemptions)
-- ----------------------------------------------------------------------------
ALTER TABLE public.space_offers
  DROP CONSTRAINT IF EXISTS space_offers_space_id_key;

ALTER TABLE public.space_offers
  ADD COLUMN IF NOT EXISTS trigger_type TEXT NOT NULL DEFAULT 'pair_match',
  ADD COLUMN IF NOT EXISTS max_redemptions INT,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'space_offers_trigger_type_check'
      AND conrelid = 'public.space_offers'::regclass
  ) THEN
    ALTER TABLE public.space_offers
      ADD CONSTRAINT space_offers_trigger_type_check
      CHECK (trigger_type IN ('pair_match', 'game_winner', 'puzzle_match', 'general'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'space_offers_max_redemptions_check'
      AND conrelid = 'public.space_offers'::regclass
  ) THEN
    ALTER TABLE public.space_offers
      ADD CONSTRAINT space_offers_max_redemptions_check
      CHECK (max_redemptions IS NULL OR max_redemptions > 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS space_offers_space_active_idx
  ON public.space_offers (space_id, active, created_at DESC);

ALTER TABLE public.offer_redemptions
  DROP CONSTRAINT IF EXISTS offer_redemptions_unique;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'offer_redemptions_offer_context_unique'
      AND conrelid = 'public.offer_redemptions'::regclass
  ) THEN
    ALTER TABLE public.offer_redemptions
      ADD CONSTRAINT offer_redemptions_offer_context_unique
      UNIQUE (offer_id, context_key);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.redeem_space_offer_atomic(
  p_offer_id UUID,
  p_space_id UUID,
  p_context_key TEXT,
  p_device_id UUID,
  p_user_id UUID
)
RETURNS TABLE (already_redeemed BOOLEAN, redemptions INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted_id UUID;
  v_count INT := 0;
  v_active BOOLEAN := false;
  v_max INT := NULL;
  v_expires_at TIMESTAMPTZ := NULL;
BEGIN
  SELECT so.redemptions_count, so.active, so.max_redemptions, so.expires_at
  INTO v_count, v_active, v_max, v_expires_at
  FROM public.space_offers so
  WHERE so.id = p_offer_id AND so.space_id = p_space_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0;
    RETURN;
  END IF;

  IF NOT v_active OR (v_expires_at IS NOT NULL AND v_expires_at <= now()) THEN
    RETURN QUERY SELECT true, COALESCE(v_count, 0);
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.offer_redemptions r
    WHERE r.offer_id = p_offer_id AND r.context_key = p_context_key
  ) THEN
    RETURN QUERY SELECT true, COALESCE(v_count, 0);
    RETURN;
  END IF;

  IF v_max IS NOT NULL AND COALESCE(v_count, 0) >= v_max THEN
    RETURN QUERY SELECT true, COALESCE(v_count, 0);
    RETURN;
  END IF;

  INSERT INTO public.offer_redemptions (
    offer_id,
    space_id,
    context_key,
    redeemed_by_device,
    redeemed_by_user
  )
  VALUES (
    p_offer_id,
    p_space_id,
    p_context_key,
    p_device_id,
    p_user_id
  )
  ON CONFLICT (offer_id, context_key) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NOT NULL THEN
    UPDATE public.space_offers
    SET redemptions_count = redemptions_count + 1
    WHERE id = p_offer_id
    RETURNING redemptions_count INTO v_count;

    RETURN QUERY SELECT false, COALESCE(v_count, 1);
    RETURN;
  END IF;

  RETURN QUERY SELECT true, COALESCE(v_count, 0);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.redeem_space_offer_atomic(UUID, UUID, TEXT, UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_space_offer_atomic(UUID, UUID, TEXT, UUID, UUID)
  TO service_role;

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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS space_posts_feed_idx
  ON public.space_posts (space_id, status, pinned DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS space_posts_expires_at_idx
  ON public.space_posts (expires_at);
CREATE INDEX IF NOT EXISTS space_posts_author_idx
  ON public.space_posts (author_user_id);

DROP TRIGGER IF EXISTS space_posts_touch_updated_at ON public.space_posts;
CREATE TRIGGER space_posts_touch_updated_at
  BEFORE UPDATE ON public.space_posts
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.space_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.space_posts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.space_posts TO service_role;

CREATE TABLE IF NOT EXISTS public.space_post_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.space_posts(id) ON DELETE CASCADE,
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  author_device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 300),
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'hidden', 'removed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS space_post_comments_post_idx
  ON public.space_post_comments (post_id, created_at ASC);
CREATE INDEX IF NOT EXISTS space_post_comments_space_idx
  ON public.space_post_comments (space_id);

ALTER TABLE public.space_post_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.space_post_comments FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.space_post_comments TO service_role;

CREATE TABLE IF NOT EXISTS public.space_post_votes (
  post_id UUID NOT NULL REFERENCES public.space_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  value SMALLINT NOT NULL CHECK (value IN (-1, 1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

ALTER TABLE public.space_post_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.space_post_votes FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.space_post_votes TO service_role;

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
  ON public.space_member_mutes (expires_at)
  WHERE expires_at IS NOT NULL;

ALTER TABLE public.space_member_mutes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.space_member_mutes FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.space_member_mutes TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Update Unified Purge Function (preserves all Migration 06 cleanup)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_expired_data()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_chats INT := 0;
  v_orphaned_messages INT := 0;
  v_qr_codes INT := 0;
  v_pairing_codes INT := 0;
  v_device_challenges INT := 0;
  v_pool_checkins INT := 0;
  v_spaces INT := 0;
  v_space_posts INT := 0;
  v_space_mutes INT := 0;
  v_contact_requests INT := 0;
  v_push_subscriptions INT := 0;
  v_anonymous_devices INT := 0;
  v_candidate_device_ids UUID[] := '{}'::UUID[];
  v_candidate_anon_tokens TEXT[] := '{}'::TEXT[];
  v_qr_device_ids UUID[] := '{}'::UUID[];
  v_qr_anon_tokens TEXT[] := '{}'::TEXT[];
BEGIN
  WITH deleted_chats AS (
    DELETE FROM public.chats c
    WHERE (c.expires_at IS NOT NULL AND c.expires_at <= now())
       OR (c.kind = 'contact' AND c.last_activity_at < now() - INTERVAL '30 days')
    RETURNING c.id, c.device_a, c.device_b, c.anon_token_a, c.anon_token_b
  )
  SELECT
    count(DISTINCT chat_candidates.chat_id),
    COALESCE(array_remove(array_agg(DISTINCT chat_candidates.d_id), NULL), '{}'::UUID[]),
    COALESCE(array_remove(array_agg(DISTINCT chat_candidates.a_tok), NULL), '{}'::TEXT[])
  INTO v_chats, v_candidate_device_ids, v_candidate_anon_tokens
  FROM (
    SELECT dc.id AS chat_id, dc.device_a AS d_id, dc.anon_token_a AS a_tok FROM deleted_chats dc
    UNION ALL
    SELECT dc.id AS chat_id, dc.device_b AS d_id, dc.anon_token_b AS a_tok FROM deleted_chats dc
  ) chat_candidates;

  WITH deleted_msgs AS (
    DELETE FROM public.messages m
    WHERE NOT EXISTS (SELECT 1 FROM public.chats c WHERE c.id = m.chat_id)
    RETURNING m.id
  )
  SELECT count(*) INTO v_orphaned_messages FROM deleted_msgs;

  WITH deleted_qrs AS (
    DELETE FROM public.qr_codes q
    WHERE q.kind = 'note'
      AND (
        q.expires_at <= now()
        OR (
          NOT EXISTS (SELECT 1 FROM public.chats c WHERE c.qr_code_id = q.id)
          AND (q.locked = true OR q.claims_used >= q.claim_limit)
        )
      )
    RETURNING q.id, q.owner_device_id, q.owner_anon_token
  )
  SELECT
    count(*),
    COALESCE(array_remove(array_agg(DISTINCT owner_device_id), NULL), '{}'::UUID[]),
    COALESCE(array_remove(array_agg(DISTINCT owner_anon_token), NULL), '{}'::TEXT[])
  INTO v_qr_codes, v_qr_device_ids, v_qr_anon_tokens
  FROM deleted_qrs;

  v_candidate_device_ids := v_candidate_device_ids || v_qr_device_ids;
  v_candidate_anon_tokens := v_candidate_anon_tokens || v_qr_anon_tokens;

  WITH deleted_pairing AS (
    DELETE FROM public.pairing_codes p
    WHERE p.expires_at <= now()
       OR (p.claimed_at IS NOT NULL AND p.claimed_at < now() - INTERVAL '24 hours')
    RETURNING p.code
  )
  SELECT count(*) INTO v_pairing_codes FROM deleted_pairing;

  WITH deleted_challenges AS (
    DELETE FROM public.device_challenges dc
    WHERE dc.expires_at <= now()
       OR (dc.used_at IS NOT NULL AND dc.created_at < now() - INTERVAL '1 hour')
    RETURNING dc.nonce
  )
  SELECT count(*) INTO v_device_challenges FROM deleted_challenges;

  WITH deleted_checkins AS (
    DELETE FROM public.pool_checkins pc
    WHERE pc.last_seen_at < now() - INTERVAL '2 hours'
       OR (pc.expires_at IS NOT NULL AND pc.expires_at <= now())
    RETURNING pc.space_id
  )
  SELECT count(*) INTO v_pool_checkins FROM deleted_checkins;

  WITH deleted_posts AS (
    DELETE FROM public.space_posts sp
    WHERE sp.expires_at <= now()
    RETURNING sp.id
  )
  SELECT count(*) INTO v_space_posts FROM deleted_posts;

  WITH deleted_mutes AS (
    DELETE FROM public.space_member_mutes sm
    WHERE sm.expires_at IS NOT NULL AND sm.expires_at <= now()
    RETURNING sm.space_id
  )
  SELECT count(*) INTO v_space_mutes FROM deleted_mutes;

  WITH deleted_spaces AS (
    DELETE FROM public.spaces s
    WHERE s.short_id <> 'open'
      AND (
        (s.ends_at IS NOT NULL AND s.ends_at < now() - INTERVAL '1 hour')
        OR (s.active = false AND s.updated_at < now() - INTERVAL '7 days')
      )
    RETURNING s.id
  )
  SELECT count(*) INTO v_spaces FROM deleted_spaces;

  WITH deleted_requests AS (
    DELETE FROM public.contact_requests cr
    WHERE (cr.status <> 'pending' AND cr.updated_at < now() - INTERVAL '30 days')
       OR (cr.status = 'pending' AND cr.created_at < now() - INTERVAL '30 days')
       OR (cr.status = 'accepted' AND cr.chat_id IS NULL AND cr.updated_at < now() - INTERVAL '1 day')
       OR (cr.chat_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.chats c WHERE c.id = cr.chat_id))
    RETURNING cr.id
  )
  SELECT count(*) INTO v_contact_requests FROM deleted_requests;

  WITH deleted_push AS (
    DELETE FROM public.push_subscriptions ps
    WHERE ps.device_id IS NULL AND ps.user_id IS NULL
    RETURNING ps.id
  )
  SELECT count(*) INTO v_push_subscriptions FROM deleted_push;

  v_anonymous_devices := public.cleanup_expired_anonymous_devices(
    v_candidate_device_ids,
    v_candidate_anon_tokens,
    true
  );

  RETURN jsonb_build_object(
    'chats', v_chats,
    'orphaned_messages', v_orphaned_messages,
    'qr_codes', v_qr_codes,
    'pairing_codes', v_pairing_codes,
    'device_challenges', v_device_challenges,
    'pool_checkins', v_pool_checkins,
    'space_posts', v_space_posts,
    'space_mutes', v_space_mutes,
    'spaces', v_spaces,
    'contact_requests', v_contact_requests,
    'push_subscriptions', v_push_subscriptions,
    'anonymous_devices', v_anonymous_devices
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purge_expired_data() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_data() TO service_role;
