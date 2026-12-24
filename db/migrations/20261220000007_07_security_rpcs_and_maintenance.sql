-- ============================================================================
-- Migration 07: Security Lockdown, Atomic RPCs & Scheduled Maintenance
-- Provider-independent RLS & privilege lockdown across all 40 public tables
-- (guarding optional Supabase roles anon/authenticated/service_role), cross-
-- table device revoke trigger, all 7 final atomic/maintenance RPCs, and
-- guarded pg_cron schedule.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Cross-Table Device Revoke Cleanup Trigger
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cleanup_revoked_device_artifacts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL THEN
    DELETE FROM public.device_challenges WHERE device_id = NEW.id;
    DELETE FROM public.pairing_codes WHERE source_device = NEW.id;
    DELETE FROM public.pool_checkins WHERE device_id = NEW.id;
    DELETE FROM public.push_subscriptions WHERE device_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS devices_cleanup_on_revoke ON public.devices;
CREATE TRIGGER devices_cleanup_on_revoke
  AFTER UPDATE OF revoked_at ON public.devices
  FOR EACH ROW
  WHEN (NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL)
  EXECUTE FUNCTION public.cleanup_revoked_device_artifacts();

-- ----------------------------------------------------------------------------
-- 2. Uniform RLS Enable & Privilege Lockdown (All 40 Active Public Tables)
--    All reads and mutations execute via Nitro server (DB owner / service_role).
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  v_has_anon BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon');
  v_has_auth BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated');
  v_has_svc  BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role');
BEGIN
  FOREACH t IN ARRAY ARRAY[
    -- Migration 01: Core Identity, Auth, Profiles, Devices
    'users', 'auth_sessions', 'auth_accounts', 'auth_verifications', 'user_passkeys',
    'banned_email_hashes', 'profiles', 'devices', 'device_challenges', 'pairing_codes',
    -- Migration 02: Notes, Chats, Messages, Contacts, Push
    'qr_codes', 'chats', 'messages', 'contact_requests', 'push_subscriptions',
    -- Migration 03: Safety & Moderation
    'user_blocks', 'abuse_reports',
    -- Migration 04: Host Portal & Admin Console
    'host_users', 'host_sessions', 'host_accounts', 'host_verifications', 'host_passkeys',
    'host_organizations',
    'console_users', 'console_sessions', 'console_accounts', 'console_verifications',
    'console_passkeys', 'admin_audit_logs',
    -- Migration 05: Spaces & Feed
    'spaces', 'pool_checkins', 'space_offers', 'offer_redemptions',
    'space_posts', 'space_post_comments', 'space_post_votes', 'space_member_mutes',
    -- Migration 06: AirNotes
    'air_notes', 'air_note_comments', 'air_note_votes'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', t);
    IF v_has_anon THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', t);
    END IF;
    IF v_has_auth THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', t);
    END IF;
    IF v_has_svc THEN
      EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 3. Atomic RPCs (QR Claims, Mutual Keep, Offer Redemption, Chat Summaries,
--    Device Consolidation)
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
      archived_a_at = CASE WHEN p_keep THEN NULL ELSE c.archived_a_at END,
      archived_b_at = CASE WHEN p_keep AND c.keep_b THEN NULL ELSE c.archived_b_at END,
      kind = CASE WHEN p_keep AND c.keep_b THEN 'contact' ELSE c.kind END,
      expires_at = NULL,
      last_activity_at = CASE WHEN p_keep AND c.keep_b THEN p_now ELSE c.last_activity_at END
    WHERE c.id = p_chat_id
    RETURNING c.keep_a, c.keep_b, c.kind;
  ELSE
    RETURN QUERY
    UPDATE public.chats c
    SET
      keep_b = p_keep,
      archived_b_at = CASE WHEN p_keep THEN NULL ELSE c.archived_b_at END,
      archived_a_at = CASE WHEN c.keep_a AND p_keep THEN NULL ELSE c.archived_a_at END,
      kind = CASE WHEN c.keep_a AND p_keep THEN 'contact' ELSE c.kind END,
      expires_at = NULL,
      last_activity_at = CASE WHEN c.keep_a AND p_keep THEN p_now ELSE c.last_activity_at END
    WHERE c.id = p_chat_id
    RETURNING c.keep_a, c.keep_b, c.kind;
  END IF;
END;
$$;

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
    WHERE m.chat_id = c_id AND m.deleted_at IS NULL
  ) cnt ON true
  LEFT JOIN LATERAL (
    SELECT
      CASE WHEN m.deleted_at IS NOT NULL THEN 'This message was deleted' ELSE m.body END AS body,
      m.created_at,
      m.sender_slot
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
      WHERE m.chat_id = c_id AND m.sender_slot = 'a' AND m.deleted_at IS NULL
      ORDER BY m.created_at DESC
      LIMIT GREATEST(1, p_incoming_limit)
    ) sub
  ) a_ats ON true
  LEFT JOIN LATERAL (
    SELECT array_agg(sub.created_at ORDER BY sub.created_at DESC) AS ats
    FROM (
      SELECT m.created_at
      FROM public.messages m
      WHERE m.chat_id = c_id AND m.sender_slot = 'b' AND m.deleted_at IS NULL
      ORDER BY m.created_at DESC
      LIMIT GREATEST(1, p_incoming_limit)
    ) sub
  ) b_ats ON true;
$$;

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
  PERFORM 1
  FROM public.devices d
  WHERE d.id = p_target_device_id
    AND (d.user_id IS NULL OR d.user_id = p_user_id)
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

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

  UPDATE public.spaces
  SET host_id = p_user_id, host_device_id = p_target_device_id
  WHERE host_device_id = ANY(v_valid_sources);

  UPDATE public.offer_redemptions
  SET redeemed_by_device = p_target_device_id
  WHERE redeemed_by_device = ANY(v_valid_sources);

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

-- ----------------------------------------------------------------------------
-- 4. Maintenance RPCs (Anonymous Device Cleanup & WhatsApp-Style Retention)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cleanup_expired_anonymous_devices(
  p_candidate_device_ids UUID[] DEFAULT NULL,
  p_candidate_anon_tokens TEXT[] DEFAULT NULL,
  p_include_idle BOOLEAN DEFAULT true,
  p_idle_days INT DEFAULT 30
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted_devices INT := 0;
  v_deleted_tokens TEXT[] := '{}'::TEXT[];
  v_idle_interval INTERVAL := make_interval(days => GREATEST(1, COALESCE(p_idle_days, 30)));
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
        OR (p_include_idle = true AND d.last_seen_at < now() - v_idle_interval)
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

CREATE OR REPLACE FUNCTION public.purge_expired_data(
  p_pending_note_delete_days INT DEFAULT 30,
  p_anon_inactivity_delete_days INT DEFAULT 30
)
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
  v_air_notes INT := 0;
  v_contact_requests INT := 0;
  v_push_subscriptions INT := 0;
  v_auth_verifications INT := 0;
  v_auth_sessions INT := 0;
  v_host_verifications INT := 0;
  v_host_sessions INT := 0;
  v_console_verifications INT := 0;
  v_console_sessions INT := 0;
  v_banned_email_hashes INT := 0;
  v_anonymous_devices INT := 0;
  v_candidate_device_ids UUID[] := '{}'::UUID[];
  v_candidate_anon_tokens TEXT[] := '{}'::TEXT[];
  v_anon_slot_device_ids UUID[] := '{}'::UUID[];
  v_anon_slot_tokens TEXT[] := '{}'::TEXT[];
  v_qr_device_ids UUID[] := '{}'::UUID[];
  v_qr_anon_tokens TEXT[] := '{}'::TEXT[];
  v_pending_interval INTERVAL := make_interval(days => GREATEST(1, COALESCE(p_pending_note_delete_days, 30)));
  v_anon_interval INTERVAL := make_interval(days => GREATEST(1, COALESCE(p_anon_inactivity_delete_days, 30)));
BEGIN
  -- Step A: One-sided anonymous user purge across ALL chats AND contacts.
  WITH expired_anon_devices AS (
    SELECT d.id
    FROM public.devices d
    WHERE d.user_id IS NULL
      AND d.last_seen_at <= now() - v_anon_interval
  ),
  expired_anon_slots AS (
    SELECT
      c.id AS chat_id,
      'a'::TEXT AS slot,
      c.device_a AS device_id,
      c.anon_token_a AS anon_token
    FROM public.chats c
    WHERE c.participant_a_id IS NULL
      AND c.left_a_at IS NULL
      AND (c.device_a IS NOT NULL OR c.anon_token_a IS NOT NULL)
      AND NOT (
        c.kind = 'note'
        AND c.left_b_at IS NULL
        AND c.anon_token_b IS NULL
        AND c.device_b IS NULL
        AND c.participant_b_id IS NULL
      )
      AND (
        c.device_a IN (SELECT id FROM expired_anon_devices)
        OR (
          c.device_a IS NULL
          AND GREATEST(c.last_activity_at, COALESCE(c.unarchived_a_at, c.created_at)) <= now() - v_anon_interval
        )
      )
    UNION ALL
    SELECT
      c.id AS chat_id,
      'b'::TEXT AS slot,
      c.device_b AS device_id,
      c.anon_token_b AS anon_token
    FROM public.chats c
    WHERE c.participant_b_id IS NULL
      AND c.left_b_at IS NULL
      AND (c.device_b IS NOT NULL OR c.anon_token_b IS NOT NULL)
      AND (
        c.device_b IN (SELECT id FROM expired_anon_devices)
        OR (
          c.device_b IS NULL
          AND GREATEST(c.last_activity_at, COALESCE(c.unarchived_b_at, c.created_at)) <= now() - v_anon_interval
        )
      )
  ),
  deleted_anon_msgs AS (
    DELETE FROM public.messages m
    USING expired_anon_slots s
    WHERE m.chat_id = s.chat_id
      AND m.sender_slot = s.slot
    RETURNING m.id
  ),
  aggregated_slots AS (
    SELECT
      s.chat_id,
      bool_or(s.slot = 'a') AS purge_a,
      bool_or(s.slot = 'b') AS purge_b
    FROM expired_anon_slots s
    GROUP BY s.chat_id
  ),
  updated_anon_chats AS (
    UPDATE public.chats c
    SET
      left_a_at = CASE WHEN a.purge_a THEN now() ELSE c.left_a_at END,
      device_a = CASE WHEN a.purge_a THEN NULL ELSE c.device_a END,
      anon_token_a = CASE WHEN a.purge_a THEN NULL ELSE c.anon_token_a END,
      keep_a = CASE WHEN a.purge_a THEN false ELSE c.keep_a END,
      archived_a_at = CASE WHEN a.purge_a THEN NULL ELSE c.archived_a_at END,
      left_b_at = CASE WHEN a.purge_b THEN now() ELSE c.left_b_at END,
      device_b = CASE WHEN a.purge_b THEN NULL ELSE c.device_b END,
      anon_token_b = CASE WHEN a.purge_b THEN NULL ELSE c.anon_token_b END,
      keep_b = CASE WHEN a.purge_b THEN false ELSE c.keep_b END,
      archived_b_at = CASE WHEN a.purge_b THEN NULL ELSE c.archived_b_at END
    FROM aggregated_slots a
    WHERE c.id = a.chat_id
    RETURNING c.id
  )
  SELECT
    COALESCE(array_remove(array_agg(DISTINCT s.device_id), NULL), '{}'::UUID[]),
    COALESCE(array_remove(array_agg(DISTINCT s.anon_token), NULL), '{}'::TEXT[])
  INTO v_anon_slot_device_ids, v_anon_slot_tokens
  FROM expired_anon_slots s;

  -- Step B: Hard-delete chats ONLY when pending unjoined note expired/orphaned
  -- or BOTH sides have left / been purged.
  WITH deleted_chats AS (
    DELETE FROM public.chats c
    WHERE (
         c.kind = 'note'
         AND c.left_b_at IS NULL
         AND c.anon_token_b IS NULL
         AND c.device_b IS NULL
         AND c.participant_b_id IS NULL
         AND (
           GREATEST(c.last_activity_at, COALESCE(c.unarchived_a_at, c.created_at)) <= now() - v_pending_interval
           OR c.qr_code_id IS NULL
           OR EXISTS (
             SELECT 1 FROM public.qr_codes q
             WHERE q.id = c.qr_code_id AND q.expires_at <= now()
           )
         )
       )
       OR (
         c.left_a_at IS NOT NULL
         AND c.left_b_at IS NOT NULL
       )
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

  v_candidate_device_ids := v_candidate_device_ids || v_anon_slot_device_ids;
  v_candidate_anon_tokens := v_candidate_anon_tokens || v_anon_slot_tokens;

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
        OR q.locked = true
        OR q.claims_used >= q.claim_limit
        OR EXISTS (
          SELECT 1 FROM public.chats c
          WHERE c.qr_code_id = q.id
            AND (
              c.left_a_at IS NOT NULL
              OR (q.claim_limit <= 1 AND (c.left_b_at IS NOT NULL OR c.frozen_at IS NOT NULL))
            )
        )
        OR (
          q.created_at < now() - INTERVAL '5 minutes'
          AND NOT EXISTS (SELECT 1 FROM public.chats c WHERE c.qr_code_id = q.id)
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

  WITH deleted_air_notes AS (
    DELETE FROM public.air_notes an
    WHERE an.expires_at <= now()
       OR (an.status = 'removed' AND an.updated_at < now() - INTERVAL '7 days')
    RETURNING an.id
  )
  SELECT count(*) INTO v_air_notes FROM deleted_air_notes;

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

  WITH deleted_verifications AS (
    DELETE FROM public.auth_verifications av
    WHERE av.expires_at <= now()
    RETURNING av.id
  )
  SELECT count(*) INTO v_auth_verifications FROM deleted_verifications;

  WITH deleted_sessions AS (
    DELETE FROM public.auth_sessions s
    WHERE s.expires_at <= now()
    RETURNING s.id
  )
  SELECT count(*) INTO v_auth_sessions FROM deleted_sessions;

  WITH deleted_host_verifications AS (
    DELETE FROM public.host_verifications hv
    WHERE hv.expires_at <= now()
    RETURNING hv.id
  )
  SELECT count(*) INTO v_host_verifications FROM deleted_host_verifications;

  WITH deleted_host_sessions AS (
    DELETE FROM public.host_sessions hs
    WHERE hs.expires_at <= now()
    RETURNING hs.id
  )
  SELECT count(*) INTO v_host_sessions FROM deleted_host_sessions;

  WITH deleted_console_verifications AS (
    DELETE FROM public.console_verifications cv
    WHERE cv.expires_at <= now()
    RETURNING cv.id
  )
  SELECT count(*) INTO v_console_verifications FROM deleted_console_verifications;

  WITH deleted_console_sessions AS (
    DELETE FROM public.console_sessions cs
    WHERE cs.expires_at <= now()
    RETURNING cs.id
  )
  SELECT count(*) INTO v_console_sessions FROM deleted_console_sessions;

  WITH deleted_banned_hashes AS (
    DELETE FROM public.banned_email_hashes b
    WHERE b.expires_at IS NOT NULL AND b.expires_at <= now()
    RETURNING b.email_hmac
  )
  SELECT count(*) INTO v_banned_email_hashes FROM deleted_banned_hashes;

  v_anonymous_devices := public.cleanup_expired_anonymous_devices(
    v_candidate_device_ids,
    v_candidate_anon_tokens,
    true,
    GREATEST(1, COALESCE(p_anon_inactivity_delete_days, 30))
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
    'air_notes', v_air_notes,
    'spaces', v_spaces,
    'contact_requests', v_contact_requests,
    'push_subscriptions', v_push_subscriptions,
    'auth_verifications', v_auth_verifications,
    'auth_sessions', v_auth_sessions,
    'host_verifications', v_host_verifications,
    'host_sessions', v_host_sessions,
    'console_verifications', v_console_verifications,
    'console_sessions', v_console_sessions,
    'banned_email_hashes', v_banned_email_hashes,
    'anonymous_devices', v_anonymous_devices
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Portable Function Execute Privileges (Guarded for Optional Roles)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  fn_sig TEXT;
  v_has_anon BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon');
  v_has_auth BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated');
  v_has_svc  BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role');
BEGIN
  -- SECURITY DEFINER trigger functions: block direct execution
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.handle_new_user()',
    'public.cleanup_after_chat_delete()',
    'public.cleanup_inactive_pool_checkins_on_space_disable()',
    'public.cleanup_revoked_device_artifacts()'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', fn_sig);
    IF v_has_anon THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', fn_sig);
    END IF;
    IF v_has_auth THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', fn_sig);
    END IF;
  END LOOP;

  -- Server-only atomic & maintenance RPCs
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.increment_qr_claims_atomic(UUID)',
    'public.toggle_chat_keep_atomic(UUID, TEXT, BOOLEAN, TIMESTAMPTZ)',
    'public.redeem_space_offer_atomic(UUID, UUID, TEXT, UUID, UUID)',
    'public.list_chat_summaries(UUID[], INT)',
    'public.migrate_devices_into_target_atomic(UUID, UUID, UUID[], TEXT)',
    'public.cleanup_expired_anonymous_devices(UUID[], TEXT[], BOOLEAN, INT)',
    'public.purge_expired_data(INT, INT)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', fn_sig);
    IF v_has_anon THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', fn_sig);
    END IF;
    IF v_has_auth THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', fn_sig);
    END IF;
    IF v_has_svc THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn_sig);
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 6. Guarded pg_cron Schedule (no-op when pg_cron extension is absent)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('matchbox-purge-expired-data')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'matchbox-purge-expired-data');

    PERFORM cron.schedule(
      'matchbox-purge-expired-data',
      '*/15 * * * *',
      'SELECT public.purge_expired_data();'
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 7. Guarded Least-Privilege Runtime Role Setup (dropnote_app)
--    No-op unless a non-owner `dropnote_app` role exists in the cluster.
--    Blocks DDL (CREATE/ALTER/DROP/TRUNCATE) and audit-log UPDATE/DELETE while
--    allowing runtime DML and EXECUTE on the 7 RPCs + helpers.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  fn_sig TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dropnote_app') THEN
    RETURN;
  END IF;

  REVOKE CREATE ON SCHEMA public FROM PUBLIC;
  REVOKE CREATE ON SCHEMA public FROM dropnote_app;
  GRANT USAGE ON SCHEMA public TO dropnote_app;

  REVOKE ALL ON ALL TABLES IN SCHEMA public FROM dropnote_app;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO dropnote_app;

  -- 39 read/write runtime tables (excludes append-only admin_audit_logs)
  FOREACH t IN ARRAY ARRAY[
    'users', 'auth_sessions', 'auth_accounts', 'auth_verifications', 'user_passkeys',
    'banned_email_hashes', 'profiles', 'devices', 'device_challenges', 'pairing_codes',
    'qr_codes', 'chats', 'messages', 'contact_requests', 'push_subscriptions',
    'user_blocks', 'abuse_reports',
    'host_users', 'host_sessions', 'host_accounts', 'host_verifications', 'host_passkeys',
    'host_organizations',
    'console_users', 'console_sessions', 'console_accounts', 'console_verifications',
    'console_passkeys',
    'spaces', 'pool_checkins', 'space_offers', 'offer_redemptions',
    'space_posts', 'space_post_comments', 'space_post_votes', 'space_member_mutes',
    'air_notes', 'air_note_comments', 'air_note_votes'
  ] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO dropnote_app', t);
    EXECUTE format('DROP POLICY IF EXISTS dropnote_app_rw ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY dropnote_app_rw ON public.%I FOR ALL TO dropnote_app USING (true) WITH CHECK (true)',
      t
    );
  END LOOP;

  -- Append-only admin_audit_logs (SELECT + INSERT only; no UPDATE/DELETE/TRUNCATE)
  GRANT SELECT, INSERT ON TABLE public.admin_audit_logs TO dropnote_app;
  DROP POLICY IF EXISTS dropnote_app_audit_select ON public.admin_audit_logs;
  CREATE POLICY dropnote_app_audit_select
    ON public.admin_audit_logs FOR SELECT TO dropnote_app USING (true);
  DROP POLICY IF EXISTS dropnote_app_audit_insert ON public.admin_audit_logs;
  CREATE POLICY dropnote_app_audit_insert
    ON public.admin_audit_logs FOR INSERT TO dropnote_app WITH CHECK (true);

  -- Helper & runtime RPC execute grants (trigger functions remain ungranted)
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.haversine_m(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION)',
    'public.touch_updated_at()',
    'public.increment_qr_claims_atomic(UUID)',
    'public.toggle_chat_keep_atomic(UUID, TEXT, BOOLEAN, TIMESTAMPTZ)',
    'public.redeem_space_offer_atomic(UUID, UUID, TEXT, UUID, UUID)',
    'public.list_chat_summaries(UUID[], INT)',
    'public.migrate_devices_into_target_atomic(UUID, UUID, UUID[], TEXT)',
    'public.cleanup_expired_anonymous_devices(UUID[], TEXT[], BOOLEAN, INT)',
    'public.purge_expired_data(INT, INT)'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO dropnote_app', fn_sig);
  END LOOP;

  -- Defensive runtime timeouts on dropnote_app (prevent runaway queries/locks)
  BEGIN
    ALTER ROLE dropnote_app SET statement_timeout = '15s';
    ALTER ROLE dropnote_app SET lock_timeout = '5s';
    ALTER ROLE dropnote_app SET idle_in_transaction_session_timeout = '30s';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping ALTER ROLE dropnote_app timeout defaults (insufficient_privilege)';
  END;
END $$;
