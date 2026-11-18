import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const anonTokenSchema = z.string().min(16).max(128).optional();

export const getPushPublicKey = createServerFn({ method: "POST" }).handler(async () => {
  const { getVapidConfig } = await import("./push.server");
  const { publicKey } = await getVapidConfig();
  return { publicKey };
});

export const savePushSubscription = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      endpoint: string;
      p256dh: string;
      auth: string;
      anonToken?: string;
    }) =>
      z
        .object({
          endpoint: z.string().url().max(2048),
          p256dh: z.string().min(8).max(512),
          auth: z.string().min(4).max(256),
          anonToken: anonTokenSchema,
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requireIdentity } = await import("./identity.server");
    const identity = await requireIdentity(data.anonToken);

    const { error } = await supabaseAdmin.from("push_subscriptions").upsert(
      {
        endpoint: data.endpoint,
        p256dh: data.p256dh,
        auth: data.auth,
        device_id: identity.deviceId ?? null,
        user_id: identity.userId ?? null,
      },
      { onConflict: "endpoint" },
    );

    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const removePushSubscription = createServerFn({ method: "POST" })
  .inputValidator((d: { endpoint: string }) =>
    z.object({ endpoint: z.string().url().max(2048) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("push_subscriptions").delete().eq("endpoint", data.endpoint);
    return { ok: true as const };
  });

export const sendTestPush = createServerFn({ method: "POST" })
  .inputValidator((d: { anonToken?: string }) =>
    z.object({ anonToken: anonTokenSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const { resolveIdentity } = await import("./identity.server");
    const { notifyDevicesPush } = await import("./push.server");
    const identity = await resolveIdentity(data.anonToken);
    if (!identity.deviceId && !identity.userId) {
      throw new Error("Device identity isn't ready yet.");
    }
    const res = await notifyDevicesPush({
      deviceIds: [identity.deviceId],
      userIds: [identity.userId],
      payload: {
        title: "Matchbox Notifications Ready",
        body: "You'll receive instant alerts when new messages or mutual matches arrive.",
        url: "/chats",
        tag: "matchbox-test",
      },
    });
    return { sent: res.sent };
  });
