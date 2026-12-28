-- ============================================================================
-- Migration 18: Atomic Radar Waves, Check-In Coarse Geo & Trigger Cleanup
-- 1. Creates public.radar_waves to replace non-atomic devices.label waveLog/waveTo
--    tracking with expiring, race-free per-pair rows (RLS + least-privilege
--    dropnote_app grants; zero table grants to dropnote_maintenance).
-- 2. Adds coarse lat/lng columns + partial geo index on public.pool_checkins
--    so Open Nearby peer queries can bounding-box filter in SQL.
-- 3. Drops the redundant/inconsistent spaces_cleanup_checkins_on_disable trigger
--    and cleanup_inactive_pool_checkins_on_space_disable() function.
-- 4. Updates public.purge_expired_data(INT, INT) to prune expired radar_waves.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Atomic Expiring Radar Waves Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.radar_waves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  from_device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  to_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  to_device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT radar_waves_no_self CHECK (from_user_id <> to_user_id),
  CONSTRAINT radar_waves_pair_unique UNIQUE (from_user_id, to_user_id)
);

CREATE INDEX IF NOT EXISTS radar_waves_from_expires_idx
  ON public.radar_waves(from_user_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS radar_waves_to_from_expires_idx
  ON public.radar_waves(to_user_id, from_user_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS radar_waves_expires_at_idx
  ON public.radar_waves(expires_at);

ALTER TABLE public.radar_waves ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.radar_waves FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.radar_waves FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.radar_waves FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dropnote_maintenance') THEN
    REVOKE ALL ON TABLE public.radar_waves FROM dropnote_maintenance;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE public.radar_waves TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dropnote_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.radar_waves TO dropnote_app;
    DROP POLICY IF EXISTS dropnote_app_all ON public.radar_waves;
    CREATE POLICY dropnote_app_all ON public.radar_waves
      FOR ALL TO dropnote_app USING (true) WITH CHECK (true);
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Coarse Geo Columns & Partial Index on pool_checkins
-- ----------------------------------------------------------------------------
ALTER TABLE public.pool_checkins
  ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION CHECK (lat IS NULL OR lat BETWEEN -90 AND 90),
  ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION CHECK (lng IS NULL OR lng BETWEEN -180 AND 180);

CREATE INDEX IF NOT EXISTS pool_checkins_open_geo_idx
  ON public.pool_checkins(space_id, lat, lng, last_seen_at DESC)
  WHERE paused_at IS NULL AND lat IS NOT NULL AND lng IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. Drop Redundant Space Disable Trigger & Function
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS spaces_cleanup_checkins_on_disable ON public.spaces;
DROP FUNCTION IF EXISTS public.cleanup_inactive_pool_checkins_on_space_disable();

-- ----------------------------------------------------------------------------
-- 4. Update purge_expired_data(INT, INT) to Prune Expired radar_waves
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
  v_radar_waves INT := 0;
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

  WITH deleted_waves AS (
    DELETE FROM public.radar_waves rw
    WHERE rw.expires_at <= now()
    RETURNING rw.id
  )
  SELECT count(*) INTO v_radar_waves FROM deleted_waves;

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
    'radar_waves', v_radar_waves,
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
-- 5. Re-Apply Execute Lockdown & Grants for purge_expired_data(INT, INT)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_has_anon  BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon');
  v_has_auth  BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated');
  v_has_svc   BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role');
  v_has_app   BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dropnote_app');
  v_has_maint BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dropnote_maintenance');
BEGIN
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
