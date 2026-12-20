-- ============================================================================
-- Migration 20: Remove All Legacy 48h Chat/Contact Hard-Deletes
-- - Re-enforces public.chats.expires_at DEFAULT NULL.
-- - Clears ALL legacy non-null chats.expires_at values across both `note` and
--   `contact` rows unconditionally.
-- - Extends active unclaimed note QR codes (kind = 'note') from old 48h/7d
--   windows to 30 days from creation.
-- - Raises anonymous idle device cleanup cutoff from 48 hours to 30 days.
-- - Removes `(c.expires_at IS NOT NULL AND c.expires_at <= now())` from
--   public.purge_expired_data() so chats are ONLY deleted by explicit user
--   action or the 30-day unkept-inactivity archive policy, and mutually kept
--   `contact` chats are 100% immune.
-- ============================================================================

ALTER TABLE public.chats
  ALTER COLUMN expires_at SET DEFAULT NULL;

UPDATE public.chats
SET expires_at = NULL
WHERE expires_at IS NOT NULL;

UPDATE public.qr_codes q
SET expires_at = GREATEST(q.expires_at, q.created_at + INTERVAL '30 days')
WHERE q.kind = 'note'
  AND q.locked = false
  AND q.claims_used < q.claim_limit
  AND q.expires_at < q.created_at + INTERVAL '30 days';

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
        OR (p_include_idle = true AND d.last_seen_at < now() - INTERVAL '30 days')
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
  v_qr_device_ids UUID[] := '{}'::UUID[];
  v_qr_anon_tokens TEXT[] := '{}'::TEXT[];
BEGIN
  -- Step A: One-sided 30-day inactivity auto-leave (kept peer keeps read-only history)
  UPDATE public.chats c
  SET left_a_at = now(),
      archived_a_at = NULL
  WHERE c.kind = 'note'
    AND COALESCE(c.keep_a, false) = false
    AND COALESCE(c.keep_b, false) = true
    AND c.left_a_at IS NULL
    AND c.left_b_at IS NULL
    AND NOT (c.anon_token_b IS NULL AND c.device_b IS NULL AND c.participant_b_id IS NULL)
    AND GREATEST(c.last_activity_at, COALESCE(c.unarchived_a_at, c.created_at)) <= now() - INTERVAL '30 days';

  UPDATE public.chats c
  SET left_b_at = now(),
      archived_b_at = NULL
  WHERE c.kind = 'note'
    AND COALESCE(c.keep_b, false) = false
    AND COALESCE(c.keep_a, false) = true
    AND c.left_a_at IS NULL
    AND c.left_b_at IS NULL
    AND NOT (c.anon_token_b IS NULL AND c.device_b IS NULL AND c.participant_b_id IS NULL)
    AND GREATEST(c.last_activity_at, COALESCE(c.unarchived_b_at, c.created_at)) <= now() - INTERVAL '30 days';

  -- Step B: Hard-delete ONLY 30d-inactive/orphaned/QR-expired pending notes and
  -- joined note chats where BOTH slots are either left or unkept-and-30d-inactive.
  -- Legacy chats.expires_at is intentionally ignored, and mutually kept `contact`
  -- chats are never auto-deleted.
  WITH deleted_chats AS (
    DELETE FROM public.chats c
    WHERE (
         c.kind = 'note'
         AND c.anon_token_b IS NULL
         AND c.device_b IS NULL
         AND c.participant_b_id IS NULL
         AND (
           GREATEST(c.last_activity_at, COALESCE(c.unarchived_a_at, c.created_at)) <= now() - INTERVAL '30 days'
           OR c.qr_code_id IS NULL
           OR EXISTS (
             SELECT 1 FROM public.qr_codes q
             WHERE q.id = c.qr_code_id AND q.expires_at <= now()
           )
         )
       )
       OR (
         c.kind = 'note'
         AND NOT (c.anon_token_b IS NULL AND c.device_b IS NULL AND c.participant_b_id IS NULL)
         AND (
           c.left_a_at IS NOT NULL
           OR (
             COALESCE(c.keep_a, false) = false
             AND GREATEST(c.last_activity_at, COALESCE(c.unarchived_a_at, c.created_at)) <= now() - INTERVAL '30 days'
           )
         )
         AND (
           c.left_b_at IS NOT NULL
           OR (
             COALESCE(c.keep_b, false) = false
             AND GREATEST(c.last_activity_at, COALESCE(c.unarchived_b_at, c.created_at)) <= now() - INTERVAL '30 days'
           )
         )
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

REVOKE EXECUTE ON FUNCTION public.purge_expired_data() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_data() TO service_role;
