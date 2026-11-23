import { z } from "zod";
import { parseDevicePresence } from "../../utils/spaces";
import type { AvatarCustomConfig } from "~~/shared/identity/types";
import type { GenderOption } from "~~/shared/matchbox/types";

const schema = z.object({ anonToken: safeAnonTokenSchema.optional() });

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema, { allowEmpty: true });
  const identity = await resolveIdentity(event, data.anonToken);
  const targetFilters: string[] = [];
  if (isSafePostgrestValue(identity.deviceId)) {
    targetFilters.push(`to_device.eq.${identity.deviceId}`);
  }
  if (isSafePostgrestValue(identity.userId)) {
    targetFilters.push(`to_user.eq.${identity.userId}`);
  }
  if (!targetFilters.length) return { requests: [] };

  const { data: rows } = await supabaseAdmin
    .from("contact_requests")
    .select("id, from_device, from_user, created_at")
    .or(targetFilters.join(","))
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  const staleCutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const staleRows: typeof rows = [];
  const list: NonNullable<typeof rows> = [];
  for (const r of rows ?? []) {
    const createdTs = Date.parse(r.created_at);
    if (Number.isFinite(createdTs) && createdTs <= staleCutoffMs) {
      staleRows.push(r);
    } else {
      list.push(r);
    }
  }
  if (staleRows.length > 0) {
    const staleIds = staleRows.map((r) => r.id);
    void supabaseAdmin
      .from("contact_requests")
      .delete()
      .in("id", staleIds)
      .then(() => {}, () => {});
    void pruneDmNotesForDeletedRequests(staleRows).catch(() => {});
  }
  if (list.length === 0) return { requests: [] };

  const userIds = Array.from(new Set(list.map((r) => r.from_user).filter((v): v is string => !!v)));
  const deviceIds = Array.from(
    new Set(list.map((r) => r.from_device).filter((v): v is string => !!v)),
  );

  const profileMap = new Map<
    string,
    {
      first_name: string | null;
      age: number | null;
      gender: GenderOption | null;
      photo_url: string | null;
      avatar_mode: "photo" | "cartoon";
    }
  >();
  if (userIds.length) {
    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("id, first_name, age, gender, photo_url, avatar_mode")
      .in("id", userIds);
    for (const p of profiles ?? []) {
      profileMap.set(p.id, {
        first_name: p.first_name ?? null,
        age: typeof p.age === "number" ? p.age : null,
        gender:
          p.gender === "woman" ||
          p.gender === "man" ||
          p.gender === "nonbinary" ||
          p.gender === "other"
            ? p.gender
            : null,
        photo_url: p.photo_url ?? null,
        avatar_mode: p.avatar_mode === "photo" && p.photo_url ? "photo" : "cartoon",
      });
    }
  }

  const deviceMetaMap = new Map<string, ReturnType<typeof parseDevicePresence>>();
  if (deviceIds.length) {
    const { data: devs } = await supabaseAdmin
      .from("devices")
      .select("id, label")
      .in("id", deviceIds);
    for (const d of devs ?? []) {
      deviceMetaMap.set(d.id, parseDevicePresence(d.label));
    }
  }

  return {
    requests: list.map((r) => {
      const prof = r.from_user ? profileMap.get(r.from_user) : undefined;
      const meta = r.from_device ? deviceMetaMap.get(r.from_device) : undefined;
      const dmEntry = meta?.dmNotes?.[r.id];
      const anonymity = meta?.anonymity ?? 0.2;
      return {
        id: r.id,
        created_at: r.created_at,
        display_name: prof?.first_name ?? meta?.displayHint ?? null,
        age: prof?.age ?? null,
        gender: prof?.gender ?? null,
        avatar_mode: (prof?.avatar_mode ?? "cartoon") as "photo" | "cartoon",
        photo_url: prof?.avatar_mode === "photo" ? (prof.photo_url ?? null) : null,
        avatar_config: (meta?.avatarConfig ?? null) as AvatarCustomConfig | null,
        avatar_seed: meta?.avatarSeed ?? r.from_device ?? r.id,
        anonymity,
        note: dmEntry?.note ?? null,
        space_name: dmEntry?.spaceName ?? null,
        kind: (dmEntry?.note ? "dm" : "contact") as "dm" | "contact",
      };
    }),
  };
});
