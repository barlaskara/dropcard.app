import { z } from "zod";
import { normalizeNoteLabel } from "../../../shared/matchbox/noteLabel";

const schema = z.object({
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema, { allowEmpty: true });
  void maybeRunScheduledCleanup().catch(() => {});
  const identity = await resolveIdentity(event, data.anonToken);
  const ors = chatParticipantOrFilters(identity);
  if (!ors.length) return { chats: [] };

  const nowMs = Date.now();
  const { data: rows } = await supabaseAdmin
    .from("chats")
    .select(
      "id, kind, qr_code_id, keep_a, keep_b, last_activity_at, expires_at, created_at, bound_at, device_a, device_b, anon_token_a, anon_token_b, participant_a_id, participant_b_id, qr_codes(message, short_id, label, claim_limit, claims_used, doodle_hex, lat, lng, radius_m, location_label)",
    )
    .or(ors.join(","))
    .or(`expires_at.is.null,expires_at.gt.${new Date(nowMs).toISOString()}`)
    .order("created_at", { ascending: false });

  const list: NonNullable<typeof rows> = [];
  const expiredInList: NonNullable<typeof rows> = [];
  for (const r of rows ?? []) {
    if (isChatExpired(r, nowMs)) {
      if (slotFor(r, identity) !== null) {
        expiredInList.push(r);
      }
      continue;
    }
    if (slotFor(r, identity) !== null) {
      list.push(r);
    }
  }
  if (expiredInList.length > 0) {
    void Promise.all(
      expiredInList.map((c) =>
        cleanupChatArtifacts({
          chatId: c.id,
          qrCodeId: c.qr_code_id,
          wasPendingUnjoined:
            c.anon_token_b == null && c.device_b == null && c.participant_b_id == null,
          pruneExpiredDevices: true,
        }).catch(() => {}),
      ),
    );
  }
  if (!list.length) return { chats: [] };

  const { data: msgs } = await supabaseAdmin
    .from("messages")
    .select("chat_id, body, created_at, sender_slot")
    .in(
      "chat_id",
      list.map((c) => c.id),
    )
    .order("created_at", { ascending: false });

  const last = new Map<string, { body: string; created_at: string; sender_slot: string }>();
  const counts = new Map<string, number>();
  const incomingByChat = new Map<string, { slot: string; at: string }[]>();
  for (const m of msgs ?? []) {
    if (!last.has(m.chat_id)) last.set(m.chat_id, m);
    counts.set(m.chat_id, (counts.get(m.chat_id) ?? 0) + 1);
    const arr = incomingByChat.get(m.chat_id);
    if (arr) {
      if (arr.length < 40) arr.push({ slot: m.sender_slot, at: m.created_at });
    } else {
      incomingByChat.set(m.chat_id, [{ slot: m.sender_slot, at: m.created_at }]);
    }
  }

  const chats = list.map((c) => {
    const mine = slotFor(c, identity) ?? "b";
    const l = last.get(c.id);
    const qr = c.qr_codes as {
      message?: string;
      short_id?: string;
      label?: string;
      claim_limit?: number;
      claims_used?: number;
      doodle_hex?: string | null;
      radius_m?: number | null;
      location_label?: string | null;
    } | null;
    const waitingForJoin =
      (c.kind ?? "note") === "note" &&
      c.anon_token_b == null &&
      c.device_b == null &&
      c.participant_b_id == null;
    const incomingAts = (incomingByChat.get(c.id) ?? [])
      .filter((entry) => entry.slot !== mine)
      .slice(0, 20)
      .map((entry) => entry.at);

    return {
      id: c.id,
      kind: (c.kind ?? "note") as "note" | "contact",
      waiting_for_join: waitingForJoin,
      my_keep: mine === "a" ? !!c.keep_a : !!c.keep_b,
      their_keep: mine === "a" ? !!c.keep_b : !!c.keep_a,
      last_activity_at: c.last_activity_at,
      expires_at: c.expires_at,
      bound: c.bound_at != null,
      opener: qr?.message ?? null,
      short_id: qr?.short_id ?? null,
      label: normalizeNoteLabel(qr?.label) ?? null,
      doodle_hex: qr?.doodle_hex ?? null,
      radius_m: qr?.radius_m ?? null,
      location_label: qr?.location_label ?? null,
      claim_limit: qr?.claim_limit ?? null,
      claims_used: qr?.claims_used ?? null,
      role: mine,
      message_count: counts.get(c.id) ?? 0,
      last_body: l?.body ?? null,
      last_at: l?.created_at ?? c.created_at,
      last_from_me: l ? l.sender_slot === mine : false,
      incoming_ats: incomingAts,
      peer_name: null as string | null,
    };
  });

  chats.sort((a, b) => +new Date(b.last_at) - +new Date(a.last_at));
  return { chats };
});
