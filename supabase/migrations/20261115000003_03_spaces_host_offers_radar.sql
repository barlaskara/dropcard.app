-- ============================================================================
-- Migration 03: Hosted Spaces, Pool Check-Ins, Pair Coupons & Push Subscriptions
-- Covers spaces (cafes, festivals, parties, campuses), unified pool_checkins
-- (anonymous device-only and authenticated), space_offers + offer_redemptions,
-- participant profile visibility, and Web Push subscriptions.
-- ============================================================================

-- Remove superseded auth-only space_members table & helper (replaced by unified pool_checkins)
DROP TABLE IF EXISTS public.space_members CASCADE;
DROP FUNCTION IF EXISTS public.is_space_member(UUID, UUID);

-- ----------------------------------------------------------------------------
-- 1. Spaces (Host Mode Venues, Festivals, Parties & Campus Pools)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.spaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  short_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'other',
  host_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  host_device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  radius_m INT NOT NULL DEFAULT 300,
  active BOOLEAN NOT NULL DEFAULT true,
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS spaces_host_device_idx
  ON public.spaces(host_device_id) WHERE host_device_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS spaces_host_id_idx
  ON public.spaces(host_id) WHERE host_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS spaces_ends_at_idx
  ON public.spaces(ends_at) WHERE ends_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS spaces_inactive_idx
  ON public.spaces(updated_at) WHERE active = false;

REVOKE ALL ON TABLE public.spaces FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.spaces TO authenticated;
GRANT ALL ON public.spaces TO service_role;

ALTER TABLE public.spaces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "active spaces readable" ON public.spaces;
CREATE POLICY "active spaces readable"
  ON public.spaces FOR SELECT TO authenticated
  USING (active OR host_id = auth.uid());

DROP POLICY IF EXISTS "host creates spaces" ON public.spaces;
CREATE POLICY "host creates spaces"
  ON public.spaces FOR INSERT TO authenticated
  WITH CHECK (host_id = auth.uid());

DROP POLICY IF EXISTS "host updates spaces" ON public.spaces;
CREATE POLICY "host updates spaces"
  ON public.spaces FOR UPDATE TO authenticated
  USING (host_id = auth.uid())
  WITH CHECK (host_id = auth.uid());

DROP POLICY IF EXISTS "host deletes spaces" ON public.spaces;
CREATE POLICY "host deletes spaces"
  ON public.spaces FOR DELETE TO authenticated
  USING (host_id = auth.uid());

DROP TRIGGER IF EXISTS spaces_touch_updated_at ON public.spaces;
CREATE TRIGGER spaces_touch_updated_at
  BEFORE UPDATE ON public.spaces
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Unified Pool Check-Ins (Anonymous Devices + Signed-In Accounts)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pool_checkins (
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  visitor_key TEXT NOT NULL,
  device_id UUID REFERENCES public.devices(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (space_id, visitor_key)
);

DROP FUNCTION IF EXISTS public.cleanup_inactive_pool_checkins_on_space_disable() CASCADE;
CREATE OR REPLACE FUNCTION public.cleanup_inactive_pool_checkins_on_space_disable()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.active = false AND OLD.active = true THEN
    DELETE FROM public.pool_checkins
    WHERE space_id = NEW.id
      AND last_seen_at < now() - INTERVAL '30 minutes';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cleanup_inactive_pool_checkins_on_space_disable() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS spaces_cleanup_checkins_on_disable ON public.spaces;
CREATE TRIGGER spaces_cleanup_checkins_on_disable
  AFTER UPDATE OF active ON public.spaces
  FOR EACH ROW
  WHEN (NEW.active = false AND OLD.active = true)
  EXECUTE FUNCTION public.cleanup_inactive_pool_checkins_on_space_disable();

CREATE INDEX IF NOT EXISTS pool_checkins_live_idx
  ON public.pool_checkins(space_id, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS pool_checkins_last_seen_idx
  ON public.pool_checkins(last_seen_at);

REVOKE ALL ON TABLE public.pool_checkins FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pool_checkins TO authenticated;
GRANT ALL ON public.pool_checkins TO service_role;

ALTER TABLE public.pool_checkins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated read pool checkins" ON public.pool_checkins;
CREATE POLICY "authenticated read pool checkins"
  ON public.pool_checkins FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "users manage own pool checkins" ON public.pool_checkins;
CREATE POLICY "users manage own pool checkins"
  ON public.pool_checkins FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 3. Matched-Pair Discounts, Coupons & Redemptions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.space_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id UUID NOT NULL UNIQUE REFERENCES public.spaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  discount_label TEXT NOT NULL,
  code TEXT NOT NULL,
  terms TEXT NOT NULL DEFAULT 'Order together at the counter & show your mutual match.',
  active BOOLEAN NOT NULL DEFAULT true,
  redemptions_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE public.space_offers FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.space_offers TO authenticated;
GRANT ALL ON public.space_offers TO service_role;

ALTER TABLE public.space_offers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "active offers readable" ON public.space_offers;
CREATE POLICY "active offers readable"
  ON public.space_offers FOR SELECT TO authenticated
  USING (
    active = true
    OR EXISTS (
      SELECT 1 FROM public.spaces s
      WHERE s.id = space_id AND s.host_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "hosts manage space offers" ON public.space_offers;
CREATE POLICY "hosts manage space offers"
  ON public.space_offers FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.spaces s
      WHERE s.id = space_id AND s.host_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.spaces s
      WHERE s.id = space_id AND s.host_id = auth.uid()
    )
  );

DROP TRIGGER IF EXISTS space_offers_touch_updated_at ON public.space_offers;
CREATE TRIGGER space_offers_touch_updated_at
  BEFORE UPDATE ON public.space_offers
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.offer_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES public.space_offers(id) ON DELETE CASCADE,
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  context_key TEXT NOT NULL,
  redeemed_by_device UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  redeemed_by_user UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT offer_redemptions_unique UNIQUE (space_id, context_key)
);

CREATE INDEX IF NOT EXISTS offer_redemptions_space_idx
  ON public.offer_redemptions(space_id, created_at DESC);

REVOKE ALL ON TABLE public.offer_redemptions FROM anon;
GRANT SELECT ON public.offer_redemptions TO authenticated;
GRANT ALL ON public.offer_redemptions TO service_role;

ALTER TABLE public.offer_redemptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users read own redemptions" ON public.offer_redemptions;
CREATE POLICY "users read own redemptions"
  ON public.offer_redemptions FOR SELECT TO authenticated
  USING (redeemed_by_user = auth.uid());

-- ----------------------------------------------------------------------------
-- 4. Web Push Subscriptions (PWA Chat Notifications)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID REFERENCES public.devices(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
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

REVOKE ALL ON TABLE public.push_subscriptions FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subscriptions TO authenticated;
GRANT ALL ON public.push_subscriptions TO service_role;

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users manage own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "users manage own push subscriptions"
  ON public.push_subscriptions FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP TRIGGER IF EXISTS push_subscriptions_touch_updated_at ON public.push_subscriptions;
CREATE TRIGGER push_subscriptions_touch_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Chat Participant Profile Visibility
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "profiles readable when relevant" ON public.profiles;
CREATE POLICY "profiles readable when relevant"
  ON public.profiles FOR SELECT TO authenticated
  USING (
    auth.uid() = id
    OR EXISTS (
      SELECT 1 FROM public.chats c
      WHERE (c.participant_a_id = auth.uid() AND c.participant_b_id = profiles.id)
         OR (c.participant_b_id = auth.uid() AND c.participant_a_id = profiles.id)
    )
  );
