import { z } from "zod";

const schema = z.object({ anonToken: z.string().min(16).max(128).optional() });

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema, { allowEmpty: true });
  const identity = await resolveIdentity(event, data.anonToken);
  if (!identity.deviceId) return { requests: [] };

  const { data: rows } = await supabaseAdmin
    .from("contact_requests")
    .select("id, from_user, created_at")
    .eq("to_device", identity.deviceId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  const list = rows ?? [];
  const names = new Map<string, string | null>();
  const userIds = list.map((r) => r.from_user).filter((v): v is string => !!v);
  if (userIds.length) {
    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("id, first_name")
      .in("id", userIds);
    for (const p of profiles ?? []) names.set(p.id, p.first_name);
  }

  return {
    requests: list.map((r) => ({
      id: r.id,
      created_at: r.created_at,
      display_name: r.from_user ? (names.get(r.from_user) ?? null) : null,
    })),
  };
});
