-- ============================================================================
-- Migration 14: Retire pairing_codes table, chats.expires_at, and profiles.cartoon_url
--   1. Updates cleanup_revoked_device_artifacts() and migrate_devices_into_target_atomic()
--      to drop references to public.pairing_codes.
--   2. Updates toggle_chat_keep_atomic() to stop writing chats.expires_at = NULL.
--   3. Updates purge_expired_data(INT, INT) (preserving all Migration 08 and 13
--      enhancements: advisory lock, Step A/B, 90d push_subscriptions pruning,
--      rate_limit_buckets, auth_rate_limits, and 3-arg
--      cleanup_expired_anonymous_devices) to remove pairing_codes cleanup.
--   4. Re-applies least-privilege execute lockdown & grants.
--   5. Recreates chats_pending_unjoined_note_idx without expires_at IS NULL.
--   6. Drops chats_expires_at_idx, chats.expires_at, profiles.cartoon_url,
--      and public.pairing_codes.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Update Trigger & Atomic RPCs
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
    DELETE FROM public.pool_checkins WHERE device_id = NEW.id;
    DELETE FROM public.push_subscriptions WHERE device_id = NEW.id;
  END IF;
  RETURN NEW;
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
      last_activity_at = CASE WHEN c.keep_a AND p_keep THEN p_now ELSE c.last_activity_at END
    WHERE c.id = p_chat_id
    RETURNING c.keep_a, c.keep_b, c.kind;
  END IF;
END;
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

  DELETE FROM public.devices
  WHERE id = ANY(v_valid_sources)
    AND (user_id = p_user_id OR user_id IS NULL);

  RETURN cardinality(v_valid_sources);
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Update purge_expired_data(INT, INT) Without pairing_codes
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
  v_anon_slot_device_ids UUID[] := '{}'::UUID[];
  v_qr_device_ids UUID[] := '{}'::UUID[];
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
      c.device_a AS device_id
    FROM public.chats c
    WHERE c.participant_a_id IS NULL
      AND c.left_a_at IS NULL
      AND c.device_a IS NOT NULL
      AND NOT (
        c.kind = 'note'
        AND c.left_b_at IS NULL
        AND c.device_b IS NULL
        AND c.participant_b_id IS NULL
      )
      AND c.device_a IN (SELECT id FROM expired_anon_devices)
    UNION ALL
    SELECT
      c.id AS chat_id,
      'b'::TEXT AS slot,
      c.device_b AS device_id
    FROM public.chats c
    WHERE c.participant_b_id IS NULL
      AND c.left_b_at IS NULL
      AND c.device_b IS NOT NULL
      AND c.device_b IN (SELECT id FROM expired_anon_devices)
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
      keep_a = CASE WHEN a.purge_a THEN false ELSE c.keep_a END,
      archived_a_at = CASE WHEN a.purge_a THEN NULL ELSE c.archived_a_at END,
      left_b_at = CASE WHEN a.purge_b THEN now() ELSE c.left_b_at END,
      device_b = CASE WHEN a.purge_b THEN NULL ELSE c.device_b END,
      keep_b = CASE WHEN a.purge_b THEN false ELSE c.keep_b END,
      archived_b_at = CASE WHEN a.purge_b THEN NULL ELSE c.archived_b_at END
    FROM aggregated_slots a
    WHERE c.id = a.chat_id
    RETURNING c.id
  )
  SELECT COALESCE(array_remove(array_agg(DISTINCT s.device_id), NULL), '{}'::UUID[])
  INTO v_anon_slot_device_ids
  FROM expired_anon_slots s;

  -- Step B: Hard-delete chats ONLY when pending unjoined note expired/orphaned
  -- or BOTH sides have left / been purged.
  WITH deleted_chats AS (
    DELETE FROM public.chats c
    WHERE (
         c.kind = 'note'
         AND c.left_b_at IS NULL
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
    RETURNING c.id, c.device_a, c.device_b
  )
  SELECT
    count(DISTINCT chat_candidates.chat_id),
    COALESCE(array_remove(array_agg(DISTINCT chat_candidates.d_id), NULL), '{}'::UUID[])
  INTO v_chats, v_candidate_device_ids
  FROM (
    SELECT dc.id AS chat_id, dc.device_a AS d_id FROM deleted_chats dc
    UNION ALL
    SELECT dc.id AS chat_id, dc.device_b AS d_id FROM deleted_chats dc
  ) chat_candidates;

  v_candidate_device_ids := v_candidate_device_ids || v_anon_slot_device_ids;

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
    RETURNING q.id, q.owner_device_id
  )
  SELECT
    count(*),
    COALESCE(array_remove(array_agg(DISTINCT owner_device_id), NULL), '{}'::UUID[])
  INTO v_qr_codes, v_qr_device_ids
  FROM deleted_qrs;

  v_candidate_device_ids := v_candidate_device_ids || v_qr_device_ids;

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
    true,
    GREATEST(1, COALESCE(p_anon_inactivity_delete_days, 30))
  );

  RETURN jsonb_build_object(
    'chats', v_chats,
    'orphaned_messages', v_orphaned_messages,
    'qr_codes', v_qr_codes,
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
-- 3. Re-Apply Execute Lockdown & Least-Privilege Grants
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_has_anon  BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon');
  v_has_auth  BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated');
  v_has_svc   BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role');
  v_has_app   BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dropnote_app');
  v_has_maint BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dropnote_maintenance');
BEGIN
  -- Trigger function remains ungranted
  REVOKE EXECUTE ON FUNCTION public.cleanup_revoked_device_artifacts() FROM PUBLIC;
  IF v_has_anon THEN
    REVOKE EXECUTE ON FUNCTION public.cleanup_revoked_device_artifacts() FROM anon;
  END IF;
  IF v_has_auth THEN
    REVOKE EXECUTE ON FUNCTION public.cleanup_revoked_device_artifacts() FROM authenticated;
  END IF;
  IF v_has_app THEN
    REVOKE EXECUTE ON FUNCTION public.cleanup_revoked_device_artifacts() FROM dropnote_app;
  END IF;
  IF v_has_maint THEN
    REVOKE EXECUTE ON FUNCTION public.cleanup_revoked_device_artifacts() FROM dropnote_maintenance;
  END IF;

  -- Runtime RPCs: toggle_chat_keep_atomic & migrate_devices_into_target_atomic
  REVOKE EXECUTE ON FUNCTION public.toggle_chat_keep_atomic(UUID, TEXT, BOOLEAN, TIMESTAMPTZ) FROM PUBLIC;
  REVOKE EXECUTE ON FUNCTION public.migrate_devices_into_target_atomic(UUID, UUID, UUID[], TEXT) FROM PUBLIC;
  IF v_has_anon THEN
    REVOKE EXECUTE ON FUNCTION public.toggle_chat_keep_atomic(UUID, TEXT, BOOLEAN, TIMESTAMPTZ) FROM anon;
    REVOKE EXECUTE ON FUNCTION public.migrate_devices_into_target_atomic(UUID, UUID, UUID[], TEXT) FROM anon;
  END IF;
  IF v_has_auth THEN
    REVOKE EXECUTE ON FUNCTION public.toggle_chat_keep_atomic(UUID, TEXT, BOOLEAN, TIMESTAMPTZ) FROM authenticated;
    REVOKE EXECUTE ON FUNCTION public.migrate_devices_into_target_atomic(UUID, UUID, UUID[], TEXT) FROM authenticated;
  END IF;
  IF v_has_maint THEN
    REVOKE EXECUTE ON FUNCTION public.toggle_chat_keep_atomic(UUID, TEXT, BOOLEAN, TIMESTAMPTZ) FROM dropnote_maintenance;
    REVOKE EXECUTE ON FUNCTION public.migrate_devices_into_target_atomic(UUID, UUID, UUID[], TEXT) FROM dropnote_maintenance;
  END IF;
  IF v_has_app THEN
    GRANT EXECUTE ON FUNCTION public.toggle_chat_keep_atomic(UUID, TEXT, BOOLEAN, TIMESTAMPTZ) TO dropnote_app;
    GRANT EXECUTE ON FUNCTION public.migrate_devices_into_target_atomic(UUID, UUID, UUID[], TEXT) TO dropnote_app;
  END IF;
  IF v_has_svc THEN
    GRANT EXECUTE ON FUNCTION public.toggle_chat_keep_atomic(UUID, TEXT, BOOLEAN, TIMESTAMPTZ) TO service_role;
    GRANT EXECUTE ON FUNCTION public.migrate_devices_into_target_atomic(UUID, UUID, UUID[], TEXT) TO service_role;
  END IF;

  -- Maintenance RPC: purge_expired_data(INT, INT)
  REVOKE EXECUTE ON FUNCTION public.purge_expired_data(INT, INT) FROM PUBLIC;
  IF v_has_anon THEN
    REVOKE EXECUTE ON FUNCTION public.purge_expired_data(INT, INT) FROM anon;
  END IF;
  IF v_has_auth THEN
    REVOKE EXECUTE ON FUNCTION public.purge_expired_data(INT, INT) FROM authenticated;
  END IF;
  IF v_has_app THEN
    GRANT EXECUTE ON FUNCTION public.purge_expired_data(INT, INT) TO dropnote_app;
  END IF;
  IF v_has_maint THEN
    GRANT EXECUTE ON FUNCTION public.purge_expired_data(INT, INT) TO dropnote_maintenance;
  END IF;
  IF v_has_svc THEN
    GRANT EXECUTE ON FUNCTION public.purge_expired_data(INT, INT) TO service_role;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Recreate Partial Index Without expires_at IS NULL
-- ----------------------------------------------------------------------------
DROP INDEX IF EXISTS public.chats_pending_unjoined_note_idx;
CREATE INDEX IF NOT EXISTS chats_pending_unjoined_note_idx
  ON public.chats(qr_code_id)
  WHERE kind = 'note'
    AND device_b IS NULL
    AND participant_b_id IS NULL;

-- ----------------------------------------------------------------------------
-- 5. Contract: Drop Retired Index, Columns & Table
-- ----------------------------------------------------------------------------
DROP INDEX IF EXISTS public.chats_expires_at_idx;
ALTER TABLE public.chats DROP COLUMN IF EXISTS expires_at;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS cartoon_url;
DROP TABLE IF EXISTS public.pairing_codes CASCADE;
