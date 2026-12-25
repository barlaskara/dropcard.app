-- ============================================================================
-- Migration 13: Retire legacy_anon_token & anon_token_* Columns
-- Uses Expand -> Verify -> Contract inside a single safe migration:
--   1. Idempotently backfills any NULL device_a / device_b / owner_device_id
--      (and matching participant_*_id / owner_id) via exact legacy_anon_token
--      match before dropping the columns.
--   2. Updates cleanup_after_chat_delete() trigger function and recreates
--      chats_pending_unjoined_note_idx without anon_token_b.
--   3. Replaces 4-arg cleanup_expired_anonymous_devices(UUID[], TEXT[], BOOLEAN, INT)
--      with 3-arg cleanup_expired_anonymous_devices(UUID[], BOOLEAN, INT) and
--      updates purge_expired_data(INT, INT) (preserving all Migration 08
--      enhancements: advisory lock, 90d push_subscriptions pruning,
--      rate_limit_buckets, and auth_rate_limits cleanup).
--   4. Re-applies least-privilege execute lockdown & grants (zero grants to
--      dropnote_maintenance on cleanup_expired_anonymous_devices).
--   5. Drops legacy indexes and columns:
--        - devices.legacy_anon_token
--        - chats.anon_token_a
--        - chats.anon_token_b
--        - qr_codes.owner_anon_token
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Idempotent Safety Backfill Before Column Drop
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'devices' AND column_name = 'legacy_anon_token'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'chats' AND column_name = 'anon_token_a'
    ) THEN
      UPDATE public.chats c
      SET
        device_a = COALESCE(c.device_a, d.id),
        participant_a_id = COALESCE(c.participant_a_id, d.user_id)
      FROM public.devices d
      WHERE d.legacy_anon_token IS NOT NULL
        AND c.anon_token_a = d.legacy_anon_token
        AND (c.device_a IS NULL OR (c.participant_a_id IS NULL AND d.user_id IS NOT NULL));
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'chats' AND column_name = 'anon_token_b'
    ) THEN
      UPDATE public.chats c
      SET
        device_b = COALESCE(c.device_b, d.id),
        participant_b_id = COALESCE(c.participant_b_id, d.user_id)
      FROM public.devices d
      WHERE d.legacy_anon_token IS NOT NULL
        AND c.anon_token_b = d.legacy_anon_token
        AND (c.device_b IS NULL OR (c.participant_b_id IS NULL AND d.user_id IS NOT NULL));
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'qr_codes' AND column_name = 'owner_anon_token'
    ) THEN
      UPDATE public.qr_codes q
      SET
        owner_device_id = COALESCE(q.owner_device_id, d.id),
        owner_id = COALESCE(q.owner_id, d.user_id)
      FROM public.devices d
      WHERE d.legacy_anon_token IS NOT NULL
        AND q.owner_anon_token = d.legacy_anon_token
        AND (q.owner_device_id IS NULL OR (q.owner_id IS NULL AND d.user_id IS NOT NULL));
    END IF;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Update Trigger Function & Partial Index
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cleanup_after_chat_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.qr_code_id IS NOT NULL THEN
    DELETE FROM public.qr_codes q
    WHERE q.id = OLD.qr_code_id
      AND q.kind = 'note'
      AND (
        q.claim_limit <= 1
        OR q.claims_used >= q.claim_limit
        OR q.expires_at <= now()
        OR q.locked = true
        OR (
          OLD.device_b IS NULL
          AND OLD.participant_b_id IS NULL
        )
        OR NOT EXISTS (
          SELECT 1 FROM public.chats c WHERE c.qr_code_id = OLD.qr_code_id
        )
      );
  END IF;
  RETURN OLD;
END;
$$;

DROP INDEX IF EXISTS public.chats_pending_unjoined_note_idx;
CREATE INDEX IF NOT EXISTS chats_pending_unjoined_note_idx
  ON public.chats(qr_code_id)
  WHERE kind = 'note'
    AND expires_at IS NULL
    AND device_b IS NULL
    AND participant_b_id IS NULL;

-- ----------------------------------------------------------------------------
-- 3. Update Maintenance RPCs (3-arg cleanup_expired_anonymous_devices + purge_expired_data)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.cleanup_expired_anonymous_devices(UUID[], TEXT[], BOOLEAN, INT);

CREATE OR REPLACE FUNCTION public.cleanup_expired_anonymous_devices(
  p_candidate_device_ids UUID[] DEFAULT NULL,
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
  v_idle_interval INTERVAL := make_interval(days => GREATEST(1, COALESCE(p_idle_days, 30)));
BEGIN
  WITH eligible AS (
    SELECT d.id
    FROM public.devices d
    WHERE d.user_id IS NULL
      AND (
        (
          p_candidate_device_ids IS NOT NULL
          AND d.id = ANY(p_candidate_device_ids)
          AND d.last_seen_at < now() - INTERVAL '24 hours'
        )
        OR (p_include_idle = true AND d.last_seen_at < now() - v_idle_interval)
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.chats c
        WHERE c.device_a = d.id
           OR c.device_b = d.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.qr_codes q
        WHERE q.kind = 'note'
          AND q.expires_at > now()
          AND q.owner_device_id = d.id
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
    RETURNING d.id
  )
  SELECT count(*) INTO v_deleted_devices FROM deleted;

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
-- 4. Re-Apply Execute Lockdown & Least-Privilege Grants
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
  REVOKE EXECUTE ON FUNCTION public.cleanup_after_chat_delete() FROM PUBLIC;
  IF v_has_anon THEN
    REVOKE EXECUTE ON FUNCTION public.cleanup_after_chat_delete() FROM anon;
  END IF;
  IF v_has_auth THEN
    REVOKE EXECUTE ON FUNCTION public.cleanup_after_chat_delete() FROM authenticated;
  END IF;

  -- 3-arg anonymous device cleanup RPC (zero grants to dropnote_maintenance)
  REVOKE EXECUTE ON FUNCTION public.cleanup_expired_anonymous_devices(UUID[], BOOLEAN, INT) FROM PUBLIC;
  IF v_has_anon THEN
    REVOKE EXECUTE ON FUNCTION public.cleanup_expired_anonymous_devices(UUID[], BOOLEAN, INT) FROM anon;
  END IF;
  IF v_has_auth THEN
    REVOKE EXECUTE ON FUNCTION public.cleanup_expired_anonymous_devices(UUID[], BOOLEAN, INT) FROM authenticated;
  END IF;
  IF v_has_svc THEN
    GRANT EXECUTE ON FUNCTION public.cleanup_expired_anonymous_devices(UUID[], BOOLEAN, INT) TO service_role;
  END IF;
  IF v_has_app THEN
    GRANT EXECUTE ON FUNCTION public.cleanup_expired_anonymous_devices(UUID[], BOOLEAN, INT) TO dropnote_app;
  END IF;
  IF v_has_maint THEN
    REVOKE EXECUTE ON FUNCTION public.cleanup_expired_anonymous_devices(UUID[], BOOLEAN, INT) FROM dropnote_maintenance;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5. Contract: Drop Legacy Indexes & Columns
-- ----------------------------------------------------------------------------
DROP INDEX IF EXISTS public.devices_legacy_token_idx;
DROP INDEX IF EXISTS public.chats_anon_token_a_idx;
DROP INDEX IF EXISTS public.chats_anon_token_b_idx;
DROP INDEX IF EXISTS public.qr_codes_owner_anon_token_idx;

ALTER TABLE public.devices DROP COLUMN IF EXISTS legacy_anon_token;
ALTER TABLE public.chats DROP COLUMN IF EXISTS anon_token_a;
ALTER TABLE public.chats DROP COLUMN IF EXISTS anon_token_b;
ALTER TABLE public.qr_codes DROP COLUMN IF EXISTS owner_anon_token;
