-- ============================================================================
-- Migration 16: Mirror avatar studio fields onto public.profiles
--   Enables single-query peer avatar lookups on chat list/room endpoints
--   without touching public.devices for registered peers.
-- ============================================================================

-- 1. Add avatar_seed, avatar_config, and anonymity columns to public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_seed TEXT,
  ADD COLUMN IF NOT EXISTS avatar_config JSONB,
  ADD COLUMN IF NOT EXISTS anonymity DOUBLE PRECISION;

-- 2. Enforce anonymity range [0, 1] when non-null (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_anonymity_range_chk'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_anonymity_range_chk
      CHECK (anonymity IS NULL OR (anonymity >= 0 AND anonymity <= 1));
  END IF;
END $$;

-- 3. Idempotently backfill from the most recent valid JSON devices.label per user
WITH latest_device_meta AS (
  SELECT DISTINCT ON (d.user_id)
    d.user_id,
    CASE
      WHEN pg_input_is_valid(d.label, 'jsonb') THEN d.label::jsonb
      ELSE NULL
    END AS meta
  FROM public.devices d
  WHERE d.user_id IS NOT NULL
    AND d.label IS NOT NULL
    AND pg_input_is_valid(d.label, 'jsonb')
  ORDER BY d.user_id, d.last_seen_at DESC NULLS LAST, d.created_at DESC NULLS LAST
)
UPDATE public.profiles p
SET
  avatar_seed = COALESCE(
    p.avatar_seed,
    NULLIF(btrim(ldm.meta->>'avatarSeed'), '')
  ),
  avatar_config = COALESCE(
    p.avatar_config,
    CASE
      WHEN jsonb_typeof(ldm.meta->'avatarConfig') = 'object' THEN ldm.meta->'avatarConfig'
      ELSE NULL
    END
  ),
  anonymity = COALESCE(
    p.anonymity,
    CASE
      WHEN jsonb_typeof(ldm.meta->'anonymity') = 'number'
        AND (ldm.meta->>'anonymity')::double precision >= 0
        AND (ldm.meta->>'anonymity')::double precision <= 1
      THEN (ldm.meta->>'anonymity')::double precision
      ELSE NULL
    END
  )
FROM latest_device_meta ldm
WHERE p.id = ldm.user_id
  AND (
    (p.avatar_seed IS NULL AND NULLIF(btrim(ldm.meta->>'avatarSeed'), '') IS NOT NULL)
    OR (p.avatar_config IS NULL AND jsonb_typeof(ldm.meta->'avatarConfig') = 'object')
    OR (
      p.anonymity IS NULL
      AND jsonb_typeof(ldm.meta->'anonymity') = 'number'
      AND (ldm.meta->>'anonymity')::double precision >= 0
      AND (ldm.meta->>'anonymity')::double precision <= 1
    )
  );
