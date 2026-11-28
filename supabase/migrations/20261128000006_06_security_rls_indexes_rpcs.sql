-- ============================================================================
-- Migration 06: RLS Lockdown, Missing Indexes, Cleanup Fixes & Atomic RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Lock Down Over-Permissive PostgREST Grants & RLS Policies
--    (All mutations and sensitive reads run through Nitro service_role.)
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.devices FROM anon, authenticated;
REVOKE ALL ON TABLE public.qr_codes FROM anon, authenticated;
REVOKE ALL ON TABLE public.contact_requests FROM anon, authenticated;
REVOKE ALL ON TABLE public.spaces FROM anon, authenticated;
REVOKE ALL ON TABLE public.pool_checkins FROM anon, authenticated;
REVOKE ALL ON TABLE public.space_offers FROM anon, authenticated;
REVOKE ALL ON TABLE public.offer_redemptions FROM anon, authenticated;
REVOKE ALL ON TABLE public.push_subscriptions FROM anon, authenticated;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.chats FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.messages FROM anon, authenticated;

-- Retain authenticated SELECT on chats & messages while postgres_changes is active
GRANT SELECT ON TABLE public.chats TO authenticated;
GRANT SELECT ON TABLE public.messages TO authenticated;

DROP POLICY IF EXISTS "participants can insert chats" ON public.chats;
DROP POLICY IF EXISTS "participants can update chats" ON public.chats;
DROP POLICY IF EXISTS "participants can insert chat messages" ON public.messages;

DROP POLICY IF EXISTS "authenticated read pool checkins" ON public.pool_checkins;
DROP POLICY IF EXISTS "users manage own pool checkins" ON public.pool_checkins;

DROP POLICY IF EXISTS "owner can read own codes" ON public.qr_codes;
DROP POLICY IF EXISTS "owner creates qr codes" ON public.qr_codes;
DROP POLICY IF EXISTS "owner updates qr codes" ON public.qr_codes;
DROP POLICY IF EXISTS "owner deletes qr codes" ON public.qr_codes;

DROP POLICY IF EXISTS "active spaces readable" ON public.spaces;
DROP POLICY IF EXISTS "host creates spaces" ON public.spaces;
DROP POLICY IF EXISTS "host updates spaces" ON public.spaces;
DROP POLICY IF EXISTS "host deletes spaces" ON public.spaces;

DROP POLICY IF EXISTS "active offers readable" ON public.space_offers;
DROP POLICY IF EXISTS "hosts manage space offers" ON public.space_offers;

DROP POLICY IF EXISTS "users read own redemptions" ON public.offer_redemptions;
DROP POLICY IF EXISTS "participants read own contact requests" ON public.contact_requests;
DROP POLICY IF EXISTS "Users can view their own devices" ON public.devices;

-- Restrict profiles SELECT to own profile only (server service_role handles peer cards)
DROP POLICY IF EXISTS "profiles readable when relevant" ON public.profiles;

-- Harden push_subscriptions RLS in case grants are ever enabled in future
DROP POLICY IF EXISTS "users manage own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "users manage own push subscriptions"
  ON public.push_subscriptions FOR ALL TO authenticated
  USING (
    user_id = auth.uid()
    AND (
      device_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.devices d
        WHERE d.id = device_id AND d.user_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    AND (
      device_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.devices d
        WHERE d.id = device_id AND d.user_id = auth.uid()
      )
    )
  );

-- Remove unused / sensitive tables from supabase_realtime publication
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime DROP TABLE public.chats;
EXCEPTION WHEN undefined_object THEN
  NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime DROP TABLE public.space_offers;
EXCEPTION WHEN undefined_object THEN
  NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime DROP TABLE public.pool_checkins;
EXCEPTION WHEN undefined_object THEN
  NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Storage Bucket Limits & Utility Clamping
-- ----------------------------------------------------------------------------
UPDATE storage.buckets
SET
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'profile-photos';

DROP POLICY IF EXISTS "users update own profile photo" ON storage.objects;
CREATE POLICY "users update own profile photo"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE OR REPLACE FUNCTION public.haversine_m(
  lat1 DOUBLE PRECISION,
  lon1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION,
  lon2 DOUBLE PRECISION
)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT 2 * 6371000 * asin(LEAST(1.0::DOUBLE PRECISION, sqrt(
    sin(radians((lat2 - lat1) / 2))^2 +
    cos(radians(lat1)) * cos(radians(lat2)) * sin(radians((lon2 - lon1) / 2))^2
  )));
$$;

-- ----------------------------------------------------------------------------
-- 3. Missing Hot-Path & Cascade Indexes
-- ----------------------------------------------------------------------------
DROP INDEX IF EXISTS public.qr_codes_short_id_idx;

CREATE INDEX IF NOT EXISTS chats_participant_b_idx
  ON public.chats(participant_b_id) WHERE participant_b_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS chats_anon_token_a_idx
  ON public.chats(anon_token_a);
CREATE INDEX IF NOT EXISTS chats_anon_token_b_idx
  ON public.chats(anon_token_b) WHERE anon_token_b IS NOT NULL;
CREATE INDEX IF NOT EXISTS chats_contact_last_activity_idx
  ON public.chats(last_activity_at) WHERE kind = 'contact';

CREATE INDEX IF NOT EXISTS qr_codes_owner_anon_token_idx
  ON public.qr_codes(owner_anon_token) WHERE owner_anon_token IS NOT NULL;

CREATE INDEX IF NOT EXISTS contact_requests_to_device_idx
  ON public.contact_requests(to_device) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS contact_requests_to_user_idx
  ON public.contact_requests(to_user) WHERE to_user IS NOT NULL AND status = 'pending';
CREATE INDEX IF NOT EXISTS contact_requests_from_user_idx
  ON public.contact_requests(from_user) WHERE from_user IS NOT NULL;
CREATE INDEX IF NOT EXISTS contact_requests_chat_id_idx
  ON public.contact_requests(chat_id) WHERE chat_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS devices_anon_last_seen_idx
  ON public.devices(last_seen_at) WHERE user_id IS NULL;
CREATE INDEX IF NOT EXISTS pool_checkins_user_idx
  ON public.pool_checkins(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS pool_checkins_device_idx
  ON public.pool_checkins(device_id) WHERE device_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS device_challenges_device_idx
  ON public.device_challenges(device_id);
CREATE INDEX IF NOT EXISTS offer_redemptions_user_idx
  ON public.offer_redemptions(redeemed_by_user) WHERE redeemed_by_user IS NOT NULL;
CREATE INDEX IF NOT EXISTS offer_redemptions_device_idx
  ON public.offer_redemptions(redeemed_by_device) WHERE redeemed_by_device IS NOT NULL;

DO $$
BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS spaces_short_id_lower_idx
    ON public.spaces (lower(short_id));
EXCEPTION WHEN unique_violation THEN
  CREATE INDEX IF NOT EXISTS spaces_short_id_lower_lookup_idx
    ON public.spaces (lower(short_id));
END $$;

-- ----------------------------------------------------------------------------
-- 4. Fix Cleanup Active-Device Grace Window & Double-Counted Metrics
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cleanup_expired_anonymous_devices(
  p_candidate_device_ids UUID[] DEFAULT NULL,
  p_candidate_anon_tokens TEXT[] DEFAULT NULL,
  p_include_idle BOOLEAN DEFAULT true
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted_devices INT := 0;
  v_deleted_tokens TEXT[] := '{}'::TEXT[];
BEGIN
  WITH eligible AS (
    SELECT d.id, d.legacy_anon_token
    FROM public.devices d
    WHERE d.user_id IS NULL
      AND (
        (
          (
            (p_candidate_device_ids IS NOT NULL AND d.id = ANY(p_candidate_device_ids))
            OR (
              p_candidate_anon_tokens IS NOT NULL
              AND d.legacy_anon_token IS NOT NULL
              AND d.legacy_anon_token = ANY(p_candidate_anon_tokens)
            )
          )
          AND d.last_seen_at < now() - INTERVAL '24 hours'
        )
        OR (p_include_idle = true AND d.last_seen_at < now() - INTERVAL '48 hours')
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.chats c
        WHERE c.device_a = d.id
           OR c.device_b = d.id
           OR (
             d.legacy_anon_token IS NOT NULL
             AND (c.anon_token_a = d.legacy_anon_token OR c.anon_token_b = d.legacy_anon_token)
           )
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.qr_codes q
        WHERE q.kind = 'note'
          AND q.expires_at > now()
          AND (
            q.owner_device_id = d.id
            OR (d.legacy_anon_token IS NOT NULL AND q.owner_anon_token = d.legacy_anon_token)
          )
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.pool_checkins pc
        WHERE pc.device_id = d.id
          AND pc.last_seen_at >= now() - INTERVAL '2 hours'
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.spaces s WHERE s.host_device_id = d.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.contact_requests cr
        WHERE cr.status = 'pending'
          AND (cr.from_device = d.id OR cr.to_device = d.id)
      )
  ),
  deleted AS (
    DELETE FROM public.devices d
    USING eligible e
    WHERE d.id = e.id
      AND d.user_id IS NULL
    RETURNING d.id, d.legacy_anon_token
  )
  SELECT
    count(*),
    COALESCE(array_remove(array_agg(DISTINCT legacy_anon_token), NULL), '{}'::TEXT[])
  INTO v_deleted_devices, v_deleted_tokens
  FROM deleted;

  IF cardinality(v_deleted_tokens) > 0 THEN
    DELETE FROM public.qr_codes q
    WHERE q.owner_id IS NULL
      AND q.owner_device_id IS NULL
      AND q.owner_anon_token = ANY(v_deleted_tokens);
  END IF;

  RETURN v_deleted_devices;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cleanup_expired_anonymous_devices(UUID[], TEXT[], BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_anonymous_devices(UUID[], TEXT[], BOOLEAN)
  TO service_role;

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
    RETURNING pc.space_id
  )
  SELECT count(*) INTO v_pool_checkins FROM deleted_checkins;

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
    'spaces', v_spaces,
    'contact_requests', v_contact_requests,
    'push_subscriptions', v_push_subscriptions,
    'anonymous_devices', v_anonymous_devices
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purge_expired_data() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_data() TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Atomic RPCs (Claims, Mutual Keep, Offer Redemption, Chat Summaries, Device Migration)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.increment_qr_claims_atomic(p_note_id UUID)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_claims_used INT;
BEGIN
  UPDATE public.qr_codes
  SET claims_used = claims_used + 1
  WHERE id = p_note_id
    AND claims_used < claim_limit
    AND locked = false
    AND expires_at > now()
  RETURNING claims_used INTO v_claims_used;

  RETURN v_claims_used;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.increment_qr_claims_atomic(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_qr_claims_atomic(UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.toggle_chat_keep_atomic(
  p_chat_id UUID,
  p_slot TEXT,
  p_keep BOOLEAN,
  p_now TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE (keep_a BOOLEAN, keep_b BOOLEAN, kind TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_slot = 'a' THEN
    RETURN QUERY
    UPDATE public.chats c
    SET
      keep_a = p_keep,
      kind = CASE WHEN p_keep AND c.keep_b THEN 'contact' ELSE c.kind END,
      expires_at = CASE WHEN p_keep AND c.keep_b THEN NULL ELSE c.expires_at END,
      last_activity_at = CASE WHEN p_keep AND c.keep_b THEN p_now ELSE c.last_activity_at END
    WHERE c.id = p_chat_id
    RETURNING c.keep_a, c.keep_b, c.kind;
  ELSE
    RETURN QUERY
    UPDATE public.chats c
    SET
      keep_b = p_keep,
      kind = CASE WHEN c.keep_a AND p_keep THEN 'contact' ELSE c.kind END,
      expires_at = CASE WHEN c.keep_a AND p_keep THEN NULL ELSE c.expires_at END,
      last_activity_at = CASE WHEN c.keep_a AND p_keep THEN p_now ELSE c.last_activity_at END
    WHERE c.id = p_chat_id
    RETURNING c.keep_a, c.keep_b, c.kind;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.toggle_chat_keep_atomic(UUID, TEXT, BOOLEAN, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_chat_keep_atomic(UUID, TEXT, BOOLEAN, TIMESTAMPTZ)
  TO service_role;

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
BEGIN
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
  ON CONFLICT (space_id, context_key) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NOT NULL THEN
    UPDATE public.space_offers
    SET redemptions_count = redemptions_count + 1
    WHERE id = p_offer_id
    RETURNING redemptions_count INTO v_count;

    RETURN QUERY SELECT false, COALESCE(v_count, 1);
    RETURN;
  END IF;

  SELECT COALESCE(so.redemptions_count, 0)
  INTO v_count
  FROM public.space_offers so
  WHERE so.id = p_offer_id;

  RETURN QUERY SELECT true, COALESCE(v_count, 0);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.redeem_space_offer_atomic(UUID, UUID, TEXT, UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_space_offer_atomic(UUID, UUID, TEXT, UUID, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.list_chat_summaries(
  p_chat_ids UUID[],
  p_incoming_limit INT DEFAULT 20
)
RETURNS TABLE (
  chat_id UUID,
  message_count BIGINT,
  last_body TEXT,
  last_at TIMESTAMPTZ,
  last_sender_slot TEXT,
  slot_a_ats TIMESTAMPTZ[],
  slot_b_ats TIMESTAMPTZ[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c_id AS chat_id,
    COALESCE(cnt.total_count, 0) AS message_count,
    latest.body AS last_body,
    latest.created_at AS last_at,
    latest.sender_slot AS last_sender_slot,
    COALESCE(a_ats.ats, '{}'::TIMESTAMPTZ[]) AS slot_a_ats,
    COALESCE(b_ats.ats, '{}'::TIMESTAMPTZ[]) AS slot_b_ats
  FROM unnest(p_chat_ids) AS c_id
  LEFT JOIN LATERAL (
    SELECT count(*) AS total_count
    FROM public.messages m
    WHERE m.chat_id = c_id
  ) cnt ON true
  LEFT JOIN LATERAL (
    SELECT m.body, m.created_at, m.sender_slot
    FROM public.messages m
    WHERE m.chat_id = c_id
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT 1
  ) latest ON true
  LEFT JOIN LATERAL (
    SELECT array_agg(sub.created_at ORDER BY sub.created_at DESC) AS ats
    FROM (
      SELECT m.created_at
      FROM public.messages m
      WHERE m.chat_id = c_id AND m.sender_slot = 'a'
      ORDER BY m.created_at DESC
      LIMIT GREATEST(1, p_incoming_limit)
    ) sub
  ) a_ats ON true
  LEFT JOIN LATERAL (
    SELECT array_agg(sub.created_at ORDER BY sub.created_at DESC) AS ats
    FROM (
      SELECT m.created_at
      FROM public.messages m
      WHERE m.chat_id = c_id AND m.sender_slot = 'b'
      ORDER BY m.created_at DESC
      LIMIT GREATEST(1, p_incoming_limit)
    ) sub
  ) b_ats ON true;
$$;

REVOKE EXECUTE ON FUNCTION public.list_chat_summaries(UUID[], INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_chat_summaries(UUID[], INT) TO service_role;

CREATE OR REPLACE FUNCTION public.migrate_devices_into_target_atomic(
  p_user_id UUID,
  p_target_device_id UUID,
  p_source_device_ids UUID[],
  p_merged_label TEXT DEFAULT NULL
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_valid_sources UUID[];
  v_all_devices UUID[];
  v_canonical_qr_id UUID;
  v_now TIMESTAMPTZ := now();
BEGIN
  -- Lock target device row (must be unbound or owned by p_user_id)
  PERFORM 1
  FROM public.devices d
  WHERE d.id = p_target_device_id
    AND (d.user_id IS NULL OR d.user_id = p_user_id)
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- Lock & filter valid source devices
  SELECT COALESCE(array_agg(d.id), '{}'::UUID[])
  INTO v_valid_sources
  FROM (
    SELECT d2.id
    FROM public.devices d2
    WHERE d2.id = ANY(p_source_device_ids)
      AND d2.id <> p_target_device_id
      AND (d2.user_id IS NULL OR d2.user_id = p_user_id)
    ORDER BY d2.id
    FOR UPDATE
  ) d;

  IF cardinality(v_valid_sources) = 0 THEN
    RETURN 0;
  END IF;

  v_all_devices := array_append(v_valid_sources, p_target_device_id);

  UPDATE public.devices
  SET
    label = COALESCE(p_merged_label, label),
    user_id = p_user_id
  WHERE id = p_target_device_id
    AND (user_id IS NULL OR user_id = p_user_id);

  -- Reassign chats before device delete
  UPDATE public.chats
  SET
    device_a = p_target_device_id,
    participant_a_id = p_user_id,
    bound_at = CASE WHEN participant_b_id IS NOT NULL AND bound_at IS NULL THEN v_now ELSE bound_at END
  WHERE device_a = ANY(v_valid_sources);

  UPDATE public.chats
  SET
    device_b = p_target_device_id,
    participant_b_id = p_user_id,
    bound_at = CASE WHEN participant_a_id IS NOT NULL AND bound_at IS NULL THEN v_now ELSE bound_at END
  WHERE device_b = ANY(v_valid_sources);

  -- Reconcile personal contact QR (unique partial index on owner_device_id WHERE kind = 'contact')
  SELECT q.id
  INTO v_canonical_qr_id
  FROM public.qr_codes q
  WHERE q.kind = 'contact'
    AND (q.owner_id = p_user_id OR q.owner_device_id = ANY(v_all_devices))
  ORDER BY
    (CASE WHEN q.owner_id = p_user_id THEN 0 ELSE 1 END),
    (CASE WHEN q.owner_device_id = p_target_device_id THEN 0 ELSE 1 END),
    q.created_at ASC
  LIMIT 1
  FOR UPDATE;

  IF v_canonical_qr_id IS NOT NULL THEN
    DELETE FROM public.qr_codes q
    WHERE q.kind = 'contact'
      AND q.id <> v_canonical_qr_id
      AND (q.owner_id = p_user_id OR q.owner_device_id = ANY(v_all_devices));

    UPDATE public.qr_codes
    SET owner_id = p_user_id, owner_device_id = p_target_device_id
    WHERE id = v_canonical_qr_id;
  END IF;

  UPDATE public.qr_codes
  SET owner_id = p_user_id, owner_device_id = p_target_device_id
  WHERE kind = 'note'
    AND owner_device_id = ANY(v_valid_sources);

  -- Deduplicate & reassign contact_requests cleanly
  DELETE FROM public.contact_requests cr
  WHERE (cr.from_device = ANY(v_valid_sources) AND cr.to_device = ANY(v_all_devices))
     OR (cr.to_device = ANY(v_valid_sources) AND cr.from_device = ANY(v_all_devices));

  DELETE FROM public.contact_requests cr
  WHERE cr.status = 'pending'
    AND cr.from_device = ANY(v_valid_sources)
    AND EXISTS (
      SELECT 1 FROM public.contact_requests ex
      WHERE ex.from_device = p_target_device_id
        AND ex.to_device = cr.to_device
        AND ex.status = 'pending'
    );

  WITH ranked_out AS (
    SELECT cr.id,
           row_number() OVER (PARTITION BY cr.to_device ORDER BY cr.created_at ASC, cr.id ASC) AS rn
    FROM public.contact_requests cr
    WHERE cr.status = 'pending'
      AND cr.from_device = ANY(v_valid_sources)
  )
  DELETE FROM public.contact_requests cr
  USING ranked_out ro
  WHERE cr.id = ro.id AND ro.rn > 1;

  UPDATE public.contact_requests
  SET from_device = p_target_device_id, from_user = p_user_id
  WHERE from_device = ANY(v_valid_sources);

  DELETE FROM public.contact_requests cr
  WHERE cr.status = 'pending'
    AND cr.to_device = ANY(v_valid_sources)
    AND EXISTS (
      SELECT 1 FROM public.contact_requests ex
      WHERE ex.to_device = p_target_device_id
        AND ex.from_device = cr.from_device
        AND ex.status = 'pending'
    );

  WITH ranked_in AS (
    SELECT cr.id,
           row_number() OVER (PARTITION BY cr.from_device ORDER BY cr.created_at ASC, cr.id ASC) AS rn
    FROM public.contact_requests cr
    WHERE cr.status = 'pending'
      AND cr.to_device = ANY(v_valid_sources)
  )
  DELETE FROM public.contact_requests cr
  USING ranked_in ri
  WHERE cr.id = ri.id AND ri.rn > 1;

  UPDATE public.contact_requests
  SET to_device = p_target_device_id, to_user = p_user_id
  WHERE to_device = ANY(v_valid_sources);

  -- Reassign hosted spaces & offer redemptions
  UPDATE public.spaces
  SET host_id = p_user_id, host_device_id = p_target_device_id
  WHERE host_device_id = ANY(v_valid_sources);

  UPDATE public.offer_redemptions
  SET redeemed_by_device = p_target_device_id
  WHERE redeemed_by_device = ANY(v_valid_sources);

  -- Clean up device-specific records & delete retired devices (both owned & unbound sources)
  DELETE FROM public.pool_checkins WHERE device_id = ANY(v_valid_sources);
  DELETE FROM public.push_subscriptions WHERE device_id = ANY(v_valid_sources);
  DELETE FROM public.device_challenges WHERE device_id = ANY(v_valid_sources);
  DELETE FROM public.pairing_codes WHERE source_device = ANY(v_valid_sources);
  UPDATE public.pairing_codes SET claimed_by_device = NULL WHERE claimed_by_device = ANY(v_valid_sources);

  DELETE FROM public.devices
  WHERE id = ANY(v_valid_sources)
    AND (user_id = p_user_id OR user_id IS NULL);

  RETURN cardinality(v_valid_sources);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.migrate_devices_into_target_atomic(UUID, UUID, UUID[], TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.migrate_devices_into_target_atomic(UUID, UUID, UUID[], TEXT)
  TO service_role;
