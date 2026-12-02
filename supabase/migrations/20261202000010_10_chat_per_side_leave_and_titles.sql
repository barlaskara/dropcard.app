-- ============================================================================
-- Migration 10: Per-Side Soft Chat Leave & Private Per-Side Custom Titles
-- Allows one participant to delete/leave their side of a conversation while
-- keeping read-only history + a "party left" notice for the remaining peer,
-- and stores private user-scoped custom titles per chat slot (a / b).
-- ============================================================================

ALTER TABLE public.chats
  ADD COLUMN IF NOT EXISTS left_a_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS left_b_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS title_a TEXT,
  ADD COLUMN IF NOT EXISTS title_b TEXT;

CREATE INDEX IF NOT EXISTS chats_left_a_at_idx
  ON public.chats(left_a_at) WHERE left_a_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS chats_left_b_at_idx
  ON public.chats(left_b_at) WHERE left_b_at IS NOT NULL;
