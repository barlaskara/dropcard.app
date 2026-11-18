-- ============================================================================
-- Migration 02: Paper Sparks (QR & Geofenced DrawCodes), Chats & Messages
-- Covers qr_codes (notes, contact QRs, and hand-drawn 64x64 DrawCodes with
-- optional GPS pinning), ephemeral/permanent chats, messages,
-- contact requests, and stale chat purging.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. QR Notes & Location-Pinned DrawCodes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.qr_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  short_id TEXT NOT NULL UNIQUE,
  label TEXT,
  kind TEXT NOT NULL DEFAULT 'note',
  owner_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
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
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '48 hours')
);

DO $$
BEGIN
  ALTER TABLE public.qr_codes DROP CONSTRAINT IF EXISTS qr_codes_owner_device_id_fkey;
  ALTER TABLE public.qr_codes
    ADD CONSTRAINT qr_codes_owner_device_id_fkey
    FOREIGN KEY (owner_device_id) REFERENCES public.devices(id) ON DELETE CASCADE;
EXCEPTION WHEN undefined_table OR undefined_object THEN
  NULL;
END $$;

CREATE INDEX IF NOT EXISTS qr_codes_short_id_idx ON public.qr_codes(short_id);
CREATE INDEX IF NOT EXISTS qr_codes_owner_idx ON public.qr_codes(owner_id);
CREATE INDEX IF NOT EXISTS qr_codes_owner_device_idx ON public.qr_codes(owner_device_id);
CREATE UNIQUE INDEX IF NOT EXISTS qr_codes_contact_per_device
  ON public.qr_codes(owner_device_id) WHERE kind = 'contact';
CREATE INDEX IF NOT EXISTS qr_codes_doodle_active_idx
  ON public.qr_codes(expires_at) WHERE doodle_hex IS NOT NULL AND locked = false;
CREATE INDEX IF NOT EXISTS qr_codes_note_expires_idx
  ON public.qr_codes(expires_at) WHERE kind = 'note';
CREATE INDEX IF NOT EXISTS qr_codes_geo_idx
  ON public.qr_codes(lat, lng) WHERE lat IS NOT NULL AND lng IS NOT NULL;

REVOKE ALL ON TABLE public.qr_codes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.qr_codes TO authenticated;
GRANT ALL ON public.qr_codes TO service_role;

ALTER TABLE public.qr_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner can read own codes" ON public.qr_codes;
CREATE POLICY "owner can read own codes"
  ON public.qr_codes FOR SELECT TO authenticated
  USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "owner creates qr codes" ON public.qr_codes;
CREATE POLICY "owner creates qr codes"
  ON public.qr_codes FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "owner updates qr codes" ON public.qr_codes;
CREATE POLICY "owner updates qr codes"
  ON public.qr_codes FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "owner deletes qr codes" ON public.qr_codes;
CREATE POLICY "owner deletes qr codes"
  ON public.qr_codes FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 2. Ephemeral & Synced Chats
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  qr_code_id UUID REFERENCES public.qr_codes(id) ON DELETE SET NULL,
  anon_token_a TEXT NOT NULL,
  anon_token_b TEXT,
  device_a UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  device_b UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  participant_a_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  participant_b_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'note',
  keep_a BOOLEAN NOT NULL DEFAULT false,
  keep_b BOOLEAN NOT NULL DEFAULT false,
  bound_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ DEFAULT (now() + INTERVAL '48 hours')
);

CREATE INDEX IF NOT EXISTS chats_participants_idx ON public.chats(participant_a_id, participant_b_id);
CREATE INDEX IF NOT EXISTS chats_device_a_idx ON public.chats(device_a);
CREATE INDEX IF NOT EXISTS chats_device_b_idx ON public.chats(device_b);
CREATE INDEX IF NOT EXISTS chats_qr_code_id_idx ON public.chats(qr_code_id) WHERE qr_code_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS chats_expires_at_idx ON public.chats(expires_at) WHERE expires_at IS NOT NULL;

REVOKE ALL ON TABLE public.chats FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.chats TO authenticated;
GRANT ALL ON public.chats TO service_role;

ALTER TABLE public.chats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "participants can read own chats" ON public.chats;
CREATE POLICY "participants can read own chats"
  ON public.chats FOR SELECT TO authenticated
  USING (auth.uid() = participant_a_id OR auth.uid() = participant_b_id);

DROP POLICY IF EXISTS "participants can insert chats" ON public.chats;
CREATE POLICY "participants can insert chats"
  ON public.chats FOR INSERT TO authenticated
  WITH CHECK (participant_a_id = auth.uid() OR participant_b_id = auth.uid());

DROP POLICY IF EXISTS "participants can update chats" ON public.chats;
CREATE POLICY "participants can update chats"
  ON public.chats FOR UPDATE TO authenticated
  USING (participant_a_id = auth.uid() OR participant_b_id = auth.uid())
  WITH CHECK (participant_a_id = auth.uid() OR participant_b_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 3. Chat Messages
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id UUID NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  sender_slot TEXT NOT NULL CHECK (sender_slot IN ('a', 'b')),
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS messages_chat_idx ON public.messages(chat_id, created_at);

REVOKE ALL ON TABLE public.messages FROM anon;
GRANT SELECT, INSERT ON public.messages TO authenticated;
GRANT ALL ON public.messages TO service_role;

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "participants can read chat messages" ON public.messages;
CREATE POLICY "participants can read chat messages"
  ON public.messages FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.chats c
      WHERE c.id = chat_id
        AND (c.participant_a_id = auth.uid() OR c.participant_b_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "participants can insert chat messages" ON public.messages;
CREATE POLICY "participants can insert chat messages"
  ON public.messages FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.chats c
      WHERE c.id = chat_id
        AND (c.participant_a_id = auth.uid() OR c.participant_b_id = auth.uid())
    )
  );

-- ----------------------------------------------------------------------------
-- 4. Personal Contact Requests & Stale Thread Maintenance
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contact_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_device UUID NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  to_device UUID NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  from_user UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  to_user UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  chat_id UUID REFERENCES public.chats(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  ALTER TABLE public.contact_requests DROP CONSTRAINT IF EXISTS contact_requests_chat_id_fkey;
  ALTER TABLE public.contact_requests
    ADD CONSTRAINT contact_requests_chat_id_fkey
    FOREIGN KEY (chat_id) REFERENCES public.chats(id) ON DELETE CASCADE;
EXCEPTION WHEN undefined_table OR undefined_object THEN
  NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS contact_requests_pair_pending
  ON public.contact_requests(from_device, to_device) WHERE status = 'pending';

REVOKE ALL ON TABLE public.contact_requests FROM anon;
GRANT SELECT ON public.contact_requests TO authenticated;
GRANT ALL ON public.contact_requests TO service_role;

ALTER TABLE public.contact_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "participants read own contact requests" ON public.contact_requests;
CREATE POLICY "participants read own contact requests"
  ON public.contact_requests FOR SELECT TO authenticated
  USING (from_user = auth.uid() OR to_user = auth.uid());

DROP TRIGGER IF EXISTS contact_requests_touch_updated_at ON public.contact_requests;
CREATE TRIGGER contact_requests_touch_updated_at
  BEFORE UPDATE ON public.contact_requests
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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
      AND NOT EXISTS (
        SELECT 1 FROM public.chats c WHERE c.qr_code_id = OLD.qr_code_id
      )
      AND (
        q.claim_limit <= 1
        OR q.claims_used >= q.claim_limit
        OR q.expires_at < now()
        OR q.locked = true
        OR OLD.anon_token_b IS NULL
      );
  END IF;
  RETURN OLD;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cleanup_after_chat_delete() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS chats_cleanup_orphaned_qr_after_delete ON public.chats;
CREATE TRIGGER chats_cleanup_orphaned_qr_after_delete
  AFTER DELETE ON public.chats
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_after_chat_delete();
