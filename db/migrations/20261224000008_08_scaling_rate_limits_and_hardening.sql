-- ============================================================================
-- Migration 08: Shared Rate Limiting, Purge Advisory Lock & Schema Hardening
-- Adds PostgreSQL-backed rate limiting tables (Better Auth auth_rate_limits +
-- atomic Nitro rate_limit_buckets + consume_rate_limit_atomic RPC), safety-net
-- messages.updated_at trigger, anonymous abuse_reports deduplication index,
-- advisory-locked purge_expired_data() with 90-day push_subscriptions pruning
-- and expired rate-limit cleanup, and strict RLS + dropnote_app grants.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Better Auth Shared Rate Limit Storage (all 3 auth planes)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  count INT NOT NULL DEFAULT 0,
  last_request BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS auth_rate_limits_last_request_idx
  ON public.auth_rate_limits(last_request);

-- ----------------------------------------------------------------------------
-- 2. Shared Nitro Fixed-Window Rate Limit Buckets + Atomic RPC
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  count INT NOT NULL DEFAULT 1,
  reset_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS rate_limit_buckets_reset_at_idx
  ON public.rate_limit_buckets(reset_at);

CREATE OR REPLACE FUNCTION public.consume_rate_limit_atomic(
  p_key TEXT,
  p_max INT,
  p_window_ms BIGINT
)
RETURNS TABLE (
  allowed BOOLEAN,
  current_count INT,
  retry_after_ms INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_window INTERVAL := make_interval(secs => GREATEST(1.0, COALESCE(p_window_ms, 60000)::DOUBLE PRECISION / 1000.0));
  v_count INT;
  v_reset_at TIMESTAMPTZ;
BEGIN
  INSERT INTO public.rate_limit_buckets (bucket_key, count, reset_at)
  VALUES (p_key, 1, v_now + v_window)
  ON CONFLICT (bucket_key) DO UPDATE
    SET
      count = CASE
        WHEN public.rate_limit_buckets.reset_at <= v_now THEN 1
        ELSE public.rate_limit_buckets.count + 1
      END,
      reset_at = CASE
        WHEN public.rate_limit_buckets.reset_at <= v_now THEN v_now + v_window
        ELSE public.rate_limit_buckets.reset_at
      END
  RETURNING public.rate_limit_buckets.count, public.rate_limit_buckets.reset_at
  INTO v_count, v_reset_at;

  RETURN QUERY SELECT
    (v_count <= GREATEST(1, p_max)),
    v_count,
    GREATEST(0, CEIL(EXTRACT(EPOCH FROM (v_reset_at - v_now)) * 1000))::INT;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Schema Hardening: messages.updated_at trigger + anon abuse report dedupe
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS messages_touch_updated_at ON public.messages;
CREATE TRIGGER messages_touch_updated_at
  BEFORE UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE UNIQUE INDEX IF NOT EXISTS abuse_reports_unique_reporter_device
  ON public.abuse_reports(reporter_key, reported_device_id)
  WHERE reported_user_id IS NULL AND reported_device_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. Hardened purge_expired_data()
--    - Non-blocking advisory lock prevents concurrent multi-node lock pileups
--    - Prunes stale push_subscriptions older than 90 days
--    - Prunes expired rate_limit_buckets and auth_rate_limits rows
-- ----------------------------------------------------------------------------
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
  v_rate_limit_buckets INT := 0;
  v_auth_rate_limits INT := 0;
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
  IF NOT pg_try_advisory_xact_lock(hashtext('dropnote:purge_expired_data')) THEN
    RETURN jsonb_build_object('skipped', true, 'reason', 'lock_busy');
  END IF;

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
    WHERE (ps.device_id IS NULL AND ps.user_id IS NULL)
       OR ps.updated_at < now() - INTERVAL '90 days'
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

  WITH deleted_rate_limits AS (
    DELETE FROM public.rate_limit_buckets rlb
    WHERE rlb.reset_at <= now()
    RETURNING rlb.bucket_key
  )
  SELECT count(*) INTO v_rate_limit_buckets FROM deleted_rate_limits;

  WITH deleted_auth_rate_limits AS (
    DELETE FROM public.auth_rate_limits arl
    WHERE arl.last_request < (EXTRACT(EPOCH FROM now()) * 1000)::BIGINT - 86400000
    RETURNING arl.id
  )
  SELECT count(*) INTO v_auth_rate_limits FROM deleted_auth_rate_limits;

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
    'rate_limit_buckets', v_rate_limit_buckets,
    'auth_rate_limits', v_auth_rate_limits,
    'anonymous_devices', v_anonymous_devices
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. RLS Enable, Privilege Lockdown & Least-Privilege dropnote_app Grants
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  v_has_anon BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon');
  v_has_auth BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated');
  v_has_svc  BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role');
  v_has_app  BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dropnote_app');
BEGIN
  FOREACH t IN ARRAY ARRAY['auth_rate_limits', 'rate_limit_buckets'] LOOP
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
    IF v_has_app THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO dropnote_app', t);
      EXECUTE format('DROP POLICY IF EXISTS dropnote_app_rw ON public.%I', t);
      EXECUTE format(
        'CREATE POLICY dropnote_app_rw ON public.%I FOR ALL TO dropnote_app USING (true) WITH CHECK (true)',
        t
      );
    END IF;
  END LOOP;

  REVOKE EXECUTE ON FUNCTION public.consume_rate_limit_atomic(TEXT, INT, BIGINT) FROM PUBLIC;
  IF v_has_anon THEN
    REVOKE EXECUTE ON FUNCTION public.consume_rate_limit_atomic(TEXT, INT, BIGINT) FROM anon;
  END IF;
  IF v_has_auth THEN
    REVOKE EXECUTE ON FUNCTION public.consume_rate_limit_atomic(TEXT, INT, BIGINT) FROM authenticated;
  END IF;
  IF v_has_svc THEN
    GRANT EXECUTE ON FUNCTION public.consume_rate_limit_atomic(TEXT, INT, BIGINT) TO service_role;
  END IF;
  IF v_has_app THEN
    GRANT EXECUTE ON FUNCTION public.consume_rate_limit_atomic(TEXT, INT, BIGINT) TO dropnote_app;
  END IF;
END $$;
