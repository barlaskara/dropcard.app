import { deleteCookie, getCookie } from "h3";
import { getOptionalSupabaseAuth } from "../../utils/auth";
import { migrateDevicesIntoTarget } from "../../utils/device-consolidation";
import { DEVICE_COOKIE, verifyDeviceSession } from "../../utils/device-session";
import { supabaseAdmin } from "../../utils/supabase";

/**
 * Detaches the current browser's `mb_device` cookie on sign-out.
 * - Leaves all email-backed data intact on the server.
 * - Removes only this browser's Web Push subscription and active Space check-in.
 * - If the email account still has another active signed-in device, safely
 *   migrates references from this device onto that active device and retires
 *   only this signed-out device so other devices stay logged in seamlessly.
 * - If this was the account's sole device, keeps the device record on the server
 *   so permanent Contact QRs and saved threads stay intact until the next login.
 */
export default defineEventHandler(async (event) => {
  const [cookieDeviceId, auth] = await Promise.all([
    verifyDeviceSession(getCookie(event, DEVICE_COOKIE)),
    getOptionalSupabaseAuth(event),
  ]);

  deleteCookie(event, DEVICE_COOKIE, { path: "/" });

  if (!cookieDeviceId) {
    return { ok: true as const };
  }

  const { data: dev } = await supabaseAdmin
    .from("devices")
    .select("id, user_id")
    .eq("id", cookieDeviceId)
    .maybeSingle();

  if (!dev) {
    return { ok: true as const };
  }

  // Only allow detaching an email-owned device if caller proved ownership OR simply clear browser push/checkins cleanly
  const ownerUserId = dev.user_id;
  if (ownerUserId && (!auth || auth.userId !== ownerUserId)) {
    return { ok: true as const };
  }

  // Always remove push endpoint & live check-in tied to this specific signed-out browser
  await supabaseAdmin.from("push_subscriptions").delete().eq("device_id", dev.id);
  await supabaseAdmin.from("pool_checkins").delete().eq("device_id", dev.id);

  if (ownerUserId) {
    const { data: otherDevices } = await supabaseAdmin
      .from("devices")
      .select("id, last_seen_at")
      .eq("user_id", ownerUserId)
      .neq("id", dev.id)
      .order("last_seen_at", { ascending: false })
      .limit(1);

    const remainingActive = otherDevices?.[0];
    if (remainingActive?.id) {
      await migrateDevicesIntoTarget({
        userId: ownerUserId,
        targetDeviceId: remainingActive.id,
        sourceDeviceIds: [dev.id],
      });
    }
  }

  return { ok: true as const };
});
