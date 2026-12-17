-- ============================================================================
-- Migration 18: Chat Message Edit & Soft-Delete Support
-- Adds edited_at, deleted_at, and updated_at columns to public.messages so
-- individual messages can be edited or soft-deleted (wiping body text in DB
-- while rendering a subtle deleted placeholder and preserving cursor sync +
-- anonymous receiver reply quota).
-- ============================================================================

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE public.messages
SET updated_at = COALESCE(deleted_at, edited_at, created_at)
WHERE updated_at <> COALESCE(deleted_at, edited_at, created_at);

CREATE INDEX IF NOT EXISTS messages_chat_updated_idx
  ON public.messages (chat_id, updated_at);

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

REVOKE EXECUTE ON FUNCTION public.list_chat_summaries(UUID[], INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_chat_summaries(UUID[], INT) TO service_role;
