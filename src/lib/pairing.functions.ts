import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Device pairing — link a second phone to the same anonymous identity
 * without creating an account.
 *
 * The existing device mints a short-lived code. The new device (which already
 * has its own keypair + device session) claims it, and inherits the same
 * ownership token, so every chat/contact resolves on both devices.
 */

export const createPairingCode = createServerFn({ method: "POST" })
  .inputValidator((d: { anonToken?: string }) =>
    z.object({ anonToken: z.string().min(16).max(128).optional() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requireIdentity } = await import("./identity.server");
    const { makeShortId } = await import("./server-utils");
    const { maybeRunScheduledCleanup } = await import("./cleanup.server");
    void maybeRunScheduledCleanup().catch(() => {});
    const identity = await requireIdentity(data.anonToken);
    if (!identity.deviceId) throw new Error("This device isn't set up yet.");

    await supabaseAdmin
      .from("pairing_codes")
      .delete()
      .eq("source_device", identity.deviceId)
      .lt("expires_at", new Date().toISOString());

    let code = makeShortId(6);
    for (let i = 0; i < 5; i++) {
      const { data: clash } = await supabaseAdmin
        .from("pairing_codes")
        .select("code")
        .eq("code", code)
        .maybeSingle();
      if (!clash) break;
      code = makeShortId(6);
    }

    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const { error } = await supabaseAdmin.from("pairing_codes").insert({
      code,
      source_device: identity.deviceId,
      expires_at: expiresAt,
    });
    if (error) throw new Error(error.message);

    return { code, expiresAt };
  });

// ============================================================================
// STATUS — the originating device polls until the other phone joins
// ============================================================================
export const getPairingStatus = createServerFn({ method: "POST" })
  .inputValidator((d: { code: string }) =>
    z.object({ code: z.string().min(4).max(16) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requireIdentity } = await import("./identity.server");
    const identity = await requireIdentity();

    const { data: row } = await supabaseAdmin
      .from("pairing_codes")
      .select("code, source_device, claimed_at, expires_at")
      .eq("code", data.code)
      .maybeSingle();
    if (!row || row.source_device !== identity.deviceId) {
      return { status: "unknown" as const };
    }
    if (row.claimed_at) return { status: "paired" as const };
    if (new Date(row.expires_at).getTime() < Date.now()) {
      await supabaseAdmin.from("pairing_codes").delete().eq("code", row.code);
      return { status: "expired" as const };
    }
    return { status: "waiting" as const };
  });

// ============================================================================
// CLAIM — on the new device
// ============================================================================
export const claimPairingCode = createServerFn({ method: "POST" })
  .inputValidator((d: { code: string; anonToken?: string }) =>
    z
      .object({
        code: z.string().min(4).max(16),
        anonToken: z.string().min(16).max(128).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requireIdentity } = await import("./identity.server");
    const identity = await requireIdentity(data.anonToken);
    if (!identity.deviceId) throw new Error("This device isn't set up yet.");

    const code = data.code.trim().toLowerCase();
    const { data: row } = await supabaseAdmin
      .from("pairing_codes")
      .select("code, source_device, claimed_at, expires_at")
      .eq("code", code)
      .maybeSingle();

    if (!row) throw new Error("That pairing code doesn't exist.");
    if (row.claimed_at) throw new Error("That pairing code was already used.");
    if (new Date(row.expires_at).getTime() < Date.now()) {
      await supabaseAdmin.from("pairing_codes").delete().eq("code", code);
      throw new Error("That pairing code expired. Generate a new one.");
    }
    if (row.source_device === identity.deviceId)
      throw new Error("That's this device's own pairing code.");

    const { data: source } = await supabaseAdmin
      .from("devices")
      .select("id, user_id, legacy_anon_token, revoked_at")
      .eq("id", row.source_device)
      .maybeSingle();
    if (!source || source.revoked_at || !source.legacy_anon_token)
      throw new Error("The other device is no longer available.");

    // Inherit the shared ownership token (and account, if there is one) so
    // chats, contacts and codes resolve identically on this device.
    const { error: updateError } = await supabaseAdmin
      .from("devices")
      .update({
        legacy_anon_token: source.legacy_anon_token,
        user_id: source.user_id,
      })
      .eq("id", identity.deviceId);
    if (updateError) throw new Error(updateError.message);

    await supabaseAdmin
      .from("pairing_codes")
      .update({ claimed_at: new Date().toISOString(), claimed_by_device: identity.deviceId })
      .eq("code", code);

    await supabaseAdmin
      .from("pairing_codes")
      .delete()
      .eq("source_device", row.source_device)
      .neq("code", code);

    return { paired: true as const };
  });
