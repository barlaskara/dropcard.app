-- ============================================================================
-- Migration 21: WhatsApp-Style Retention & One-Sided Anonymous Purge
-- - Registered users' joined chats (`kind = 'note'`) and contacts
--   (`kind = 'contact'`) are NEVER auto-archived or auto-deleted; they stay
--   until explicitly deleted by the user (hard-deleted only once both sides
--   have left/been purged).
-- - Pending unjoined DropCode/QR notes auto-archive at 7d (client/policy) and
--   are deleted with their attached qr_codes after `p_pending_note_delete_days`
--   (default 30 days total).
-- - Anonymous users (`devices.user_id IS NULL` / `participant_*_id IS NULL`)
--   inactive for `p_anon_inactivity_delete_days` (default 30 days) have their
--   anonymous device deleted, ONLY their messages deleted (`sender_slot`), and
--   ONLY their side cleared/marked left on every chat & contact — leaving the
--   other party read-only history showing "This user and their messages were
--   deleted".
-- - Drops legacy 0-arg / 3-arg overloads before creating parameterized functions
--   so `pg_cron` (`SELECT public.purge_expired_data();`) unambiguously invokes
--   the new defaults while server cleanup can pass configured env timers.
-- ============================================================================

ALTER TABLE public.chats
  ALTER COLUMN anon_token_a DROP NOT NULL;

DROP FUNCTION IF EXISTS public.purge_expired_data();
DROP FUNCTION IF EXISTS public.cleanup_expired_anonymous_devices(UUID[], TEXT[], BOOLEAN);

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

REVOKE EXECUTE ON FUNCTION public.cleanup_expired_anonymous_devices(UUID[], TEXT[], BOOLEAN, INT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_anonymous_devices(UUID[], TEXT[], BOOLEAN, INT)
  TO service_role;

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
  -- Deletes ONLY the inactive anonymous user's messages and detaches ONLY
  -- their slot so the other party keeps read-only history showing
  -- "This user and their messages were deleted".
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

  -- Step B: Hard-delete chats ONLY when:
  --  1) Pending unjoined DropCode/QR note is past p_pending_note_delete_days,
  --     orphaned (qr_code_id IS NULL), or its qr_codes row expired.
  --  2) BOTH sides have left / been purged (left_a_at IS NOT NULL AND left_b_at IS NOT NULL).
  -- Registered users' joined chats and contacts are NEVER auto-deleted.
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

REVOKE EXECUTE ON FUNCTION public.purge_expired_data(INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_data(INT, INT) TO service_role;
