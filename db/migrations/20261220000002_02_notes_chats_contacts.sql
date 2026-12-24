-- ============================================================================
-- Migration 02: Notes / DropCodes, Chats, Messages, Contacts & Push
-- Provider-independent schema capturing the final WhatsApp-style retention
-- model (no 48h chat timer, 30d default unclaimed note window, per-side leave,
-- private custom titles, archive/restore timestamps, message edit/soft-delete,
-- nullable anon_token_a for one-sided anonymous purges, and immediate note QR
-- cleanup on chat deletion).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. QR Notes, Personal Contact QRs & Location-Pinned DropCodes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.qr_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  short_id TEXT NOT NULL UNIQUE,
  label TEXT,
  kind TEXT NOT NULL DEFAULT 'note',
  owner_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  owner_anon_token TEXT,
  owner_device_id UUID REFERENCES public.devices(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  claim_limit INT NOT NULL DEFAULT 1,
  claims_used INT NOT NULL DEFAULT 0,
  locked BOOLEAN NOT NULL DEFAULT false,
  doodle_hex TEXT,
  doodle_variants_hex TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  radius_m INT,
  location_label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '30 days')
);

CREATE INDEX IF NOT EXISTS qr_codes_owner_idx ON public.qr_codes(owner_id);
CREATE INDEX IF NOT EXISTS qr_codes_owner_device_idx ON public.qr_codes(owner_device_id);
CREATE INDEX IF NOT EXISTS qr_codes_owner_anon_token_idx
  ON public.qr_codes(owner_anon_token) WHERE owner_anon_token IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS qr_codes_contact_per_device
  ON public.qr_codes(owner_device_id) WHERE kind = 'contact';
CREATE INDEX IF NOT EXISTS qr_codes_doodle_active_idx
  ON public.qr_codes(expires_at) WHERE doodle_hex IS NOT NULL AND locked = false;
CREATE INDEX IF NOT EXISTS qr_codes_note_expires_idx
  ON public.qr_codes(expires_at) WHERE kind = 'note';
CREATE INDEX IF NOT EXISTS qr_codes_geo_idx
  ON public.qr_codes(lat, lng) WHERE lat IS NOT NULL AND lng IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Chats (Per-Side Archive/Leave/Titles, Freeze State, Nullable anon_token_a)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  qr_code_id UUID REFERENCES public.qr_codes(id) ON DELETE SET NULL,
  anon_token_a TEXT,
  anon_token_b TEXT,
  device_a UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  device_b UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  participant_a_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  participant_b_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'note',
  keep_a BOOLEAN NOT NULL DEFAULT false,
  keep_b BOOLEAN NOT NULL DEFAULT false,
  bound_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ DEFAULT NULL,
  frozen_at TIMESTAMPTZ,
  frozen_reason TEXT,
  left_a_at TIMESTAMPTZ,
  left_b_at TIMESTAMPTZ,
  title_a TEXT,
  title_b TEXT,
  archived_a_at TIMESTAMPTZ,
  archived_b_at TIMESTAMPTZ,
  unarchived_a_at TIMESTAMPTZ,
  unarchived_b_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS chats_participants_idx
  ON public.chats(participant_a_id, participant_b_id);
CREATE INDEX IF NOT EXISTS chats_participant_b_idx
  ON public.chats(participant_b_id) WHERE participant_b_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS chats_device_a_idx ON public.chats(device_a);
CREATE INDEX IF NOT EXISTS chats_device_b_idx ON public.chats(device_b);
CREATE INDEX IF NOT EXISTS chats_anon_token_a_idx ON public.chats(anon_token_a);
CREATE INDEX IF NOT EXISTS chats_anon_token_b_idx
  ON public.chats(anon_token_b) WHERE anon_token_b IS NOT NULL;
CREATE INDEX IF NOT EXISTS chats_qr_code_id_idx
  ON public.chats(qr_code_id) WHERE qr_code_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS chats_expires_at_idx
  ON public.chats(expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS chats_contact_last_activity_idx
  ON public.chats(last_activity_at) WHERE kind = 'contact';
CREATE INDEX IF NOT EXISTS chats_note_activity_idx
  ON public.chats(last_activity_at) WHERE kind = 'note';
CREATE INDEX IF NOT EXISTS chats_frozen_at_idx
  ON public.chats(frozen_at) WHERE frozen_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS chats_left_a_at_idx
  ON public.chats(left_a_at) WHERE left_a_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS chats_left_b_at_idx
  ON public.chats(left_b_at) WHERE left_b_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS chats_archived_a_at_idx
  ON public.chats(archived_a_at) WHERE archived_a_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS chats_archived_b_at_idx
  ON public.chats(archived_b_at) WHERE archived_b_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS chats_pending_unjoined_note_idx
  ON public.chats(qr_code_id)
  WHERE kind = 'note'
    AND expires_at IS NULL
    AND anon_token_b IS NULL
    AND device_b IS NULL
    AND participant_b_id IS NULL;

-- ----------------------------------------------------------------------------
-- 3. Chat Messages (Edit & Soft-Delete Support)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id UUID NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  sender_slot TEXT NOT NULL CHECK (sender_slot IN ('a', 'b')),
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  edited_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS messages_chat_idx ON public.messages(chat_id, created_at);
CREATE INDEX IF NOT EXISTS messages_chat_updated_idx ON public.messages(chat_id, updated_at);

-- ----------------------------------------------------------------------------
-- 4. Personal Contact Requests
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contact_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_device UUID NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  to_device UUID NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  from_user UUID REFERENCES public.users(id) ON DELETE SET NULL,
  to_user UUID REFERENCES public.users(id) ON DELETE SET NULL,
  chat_id UUID REFERENCES public.chats(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS contact_requests_pair_pending
  ON public.contact_requests(from_device, to_device) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS contact_requests_to_device_idx
  ON public.contact_requests(to_device) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS contact_requests_to_user_idx
  ON public.contact_requests(to_user) WHERE to_user IS NOT NULL AND status = 'pending';
CREATE INDEX IF NOT EXISTS contact_requests_from_user_idx
  ON public.contact_requests(from_user) WHERE from_user IS NOT NULL;
CREATE INDEX IF NOT EXISTS contact_requests_chat_id_idx
  ON public.contact_requests(chat_id) WHERE chat_id IS NOT NULL;

DROP TRIGGER IF EXISTS contact_requests_touch_updated_at ON public.contact_requests;
CREATE TRIGGER contact_requests_touch_updated_at
  BEFORE UPDATE ON public.contact_requests
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Web Push Subscriptions (PWA Chat Notifications)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID REFERENCES public.devices(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS push_subscriptions_device_idx
  ON public.push_subscriptions(device_id) WHERE device_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx
  ON public.push_subscriptions(user_id) WHERE user_id IS NOT NULL;

DROP TRIGGER IF EXISTS push_subscriptions_touch_updated_at ON public.push_subscriptions;
CREATE TRIGGER push_subscriptions_touch_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Immediate Linked Note QR Cleanup Trigger on Chat Delete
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
          OLD.anon_token_b IS NULL
          AND OLD.device_b IS NULL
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

DROP TRIGGER IF EXISTS chats_cleanup_orphaned_qr_after_delete ON public.chats;
CREATE TRIGGER chats_cleanup_orphaned_qr_after_delete
  AFTER DELETE ON public.chats
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_after_chat_delete();
