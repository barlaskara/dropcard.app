-- ============================================================================
-- Migration 17: User-level Radar opt-in flag (`public.users.radar_enabled`)
--   Radar is disabled by default per user; users can explicitly enable or
--   disable it from the Radar page or Profile/Account settings.
-- ============================================================================

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS radar_enabled BOOLEAN NOT NULL DEFAULT false;
