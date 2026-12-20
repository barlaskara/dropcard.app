import type { GenderOptionDto } from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import { ConflictError, InternalError } from "../../../kernel/errors";
import { isSafeFilterValue, type ChatRowRecord } from "../../chats";
import type {
  ContactChatRecord,
  ContactDevicePresenceSummary,
  ContactProfileSummary,
  ContactQrRecord,
  ContactRepository,
  ContactRequestRecord,
} from "../ports/ContactRepository";

export interface SupabaseContactRepositoryDeps {
  supabase: any;
  findContactChat: (
    deviceX: string | null | undefined,
    deviceY: string | null | undefined,
    options?: { userX?: string | null; userY?: string | null },
  ) => Promise<string | null>;
  acceptRequest: (
    requestId: string,
    options?: { accepterDeviceId?: string | null },
  ) => Promise<string>;
  parseDevicePresence: (label: string | null | undefined) => ContactDevicePresenceSummary;
  cleanupExpiredNote: (noteId: string) => Promise<void>;
  cleanupChat: (args: {
    chatId: string;
    qrCodeId: string | null;
    wasPendingUnjoined: boolean;
    pruneExpiredDevices?: boolean;
    forceDeleteQr?: boolean;
  }) => Promise<void>;
  pruneDmNotesForDeletedRequests: (
    rows: Array<{ id?: string | null; from_device?: string | null }>,
  ) => Promise<void>;
}

function normalizeGender(val: unknown): GenderOptionDto | null {
  return val === "woman" || val === "man" || val === "nonbinary" || val === "other" ? val : null;
}

export class SupabaseContactRepository implements ContactRepository {
  constructor(private readonly deps: SupabaseContactRepositoryDeps) {}

  async findContactQrByUser(userId: string): Promise<{ id: string; short_id: string } | null> {
    const { data } = await this.deps.supabase
      .from("qr_codes")
      .select("id, short_id")
      .eq("kind", "contact")
      .eq("owner_id", userId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    return (data ?? null) as { id: string; short_id: string } | null;
  }

  async findContactQrByDevice(
    deviceId: string,
  ): Promise<{ id: string; short_id: string; owner_id: string | null } | null> {
    const { data } = await this.deps.supabase
      .from("qr_codes")
      .select("id, short_id, owner_id")
      .eq("kind", "contact")
      .eq("owner_device_id", deviceId)
      .maybeSingle();
    return (data ?? null) as { id: string; short_id: string; owner_id: string | null } | null;
  }

  async bindContactQrOwner(qrId: string, userId: string): Promise<void> {
    await this.deps.supabase
      .from("qr_codes")
      .update({ owner_id: userId })
      .eq("id", qrId)
      .is("owner_id", null);
  }

  async shortIdExists(shortId: string): Promise<boolean> {
    const { data } = await this.deps.supabase
      .from("qr_codes")
      .select("id")
      .eq("short_id", shortId)
      .maybeSingle();
    return Boolean(data);
  }

  async createContactQr(input: {
    short_id: string;
    owner_device_id: string;
    owner_anon_token: string | null;
    owner_id: string | null;
    expires_at: string;
  }): Promise<{ short_id: string }> {
    const { data: row, error } = await this.deps.supabase
      .from("qr_codes")
      .insert({
        short_id: input.short_id,
        kind: "contact",
        message: "Personal contact code",
        claim_limit: 50,
        owner_device_id: input.owner_device_id,
        owner_anon_token: input.owner_anon_token,
        owner_id: input.owner_id,
        expires_at: input.expires_at,
      })
      .select("short_id")
      .single();

    if (error?.code === "23505") {
      const existing = await this.findContactQrByDevice(input.owner_device_id);
      if (existing && (!existing.owner_id || existing.owner_id === input.owner_id)) {
        return { short_id: existing.short_id };
      }
      throw new ConflictError("A personal code already exists for this device.");
    }
    if (error || !row) {
      throw new InternalError("Could not create your code.");
    }
    return row as { short_id: string };
  }

  async findQrByShortIdVariants(
    variants: string[],
    kind?: "note" | "contact",
  ): Promise<ContactQrRecord | null> {
    let query = this.deps.supabase
      .from("qr_codes")
      .select(
        "id, kind, message, label, doodle_hex, owner_device_id, owner_anon_token, owner_id, expires_at, locked, claim_limit, claims_used, short_id, lat, lng, radius_m, location_label",
      )
      .in("short_id", variants);

    if (kind) {
      query = query.eq("kind", kind);
    }

    const { data } = await query.maybeSingle();
    return (data ?? null) as ContactQrRecord | null;
  }

  async cleanupExpiredNote(noteId: string): Promise<void> {
    await this.deps.cleanupExpiredNote(noteId);
  }

  async findChatsByQrCodeId(qrCodeId: string): Promise<ChatRowRecord[]> {
    const { data } = await this.deps.supabase
      .from("chats")
      .select(
        "id, kind, qr_code_id, anon_token_a, anon_token_b, device_a, device_b, participant_a_id, participant_b_id, left_a_at, left_b_at, expires_at, last_activity_at",
      )
      .eq("qr_code_id", qrCodeId);
    return (data ?? []) as ChatRowRecord[];
  }

  async findProfileFirstName(userId: string): Promise<string | null> {
    const { data } = await this.deps.supabase
      .from("profiles")
      .select("first_name")
      .eq("id", userId)
      .maybeSingle();
    return (data?.first_name as string | null | undefined) ?? null;
  }

  async findLatestDeviceForUser(userId: string): Promise<string | null> {
    const { data } = await this.deps.supabase
      .from("devices")
      .select("id")
      .eq("user_id", userId)
      .order("last_seen_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (data?.id as string | undefined) ?? null;
  }

  async findExistingContactChat(
    deviceX: string | null | undefined,
    deviceY: string | null | undefined,
    options?: { userX?: string | null; userY?: string | null },
  ): Promise<string | null> {
    return this.deps.findContactChat(deviceX, deviceY, options);
  }

  async findPendingRequest(filter: {
    fromUser?: string | null;
    toUser?: string | null;
    fromDevice?: string | null;
    toDevice?: string | null;
  }): Promise<{ id: string } | null> {
    let query = this.deps.supabase
      .from("contact_requests")
      .select("id")
      .eq("status", "pending");

    if (filter.fromUser && filter.toUser) {
      query = query.eq("from_user", filter.fromUser).eq("to_user", filter.toUser);
    } else if (filter.fromDevice && filter.toDevice) {
      query = query.eq("from_device", filter.fromDevice).eq("to_device", filter.toDevice);
    } else {
      return null;
    }

    const { data } = await query.maybeSingle();
    return (data ?? null) as { id: string } | null;
  }

  async createContactRequest(input: {
    from_device: string;
    to_device: string;
    from_user: string | null;
    to_user: string | null;
  }): Promise<{ id: string }> {
    const { data, error } = await this.deps.supabase
      .from("contact_requests")
      .insert({
        from_device: input.from_device,
        to_device: input.to_device,
        from_user: input.from_user,
        to_user: input.to_user,
      })
      .select("id")
      .single();

    if (error?.code === "23505") {
      const existing = await this.findPendingRequest({
        fromDevice: input.from_device,
        toDevice: input.to_device,
      });
      if (existing) return existing;
    }
    if (error || !data) {
      throw new InternalError("Could not send connect request.");
    }
    return data as { id: string };
  }

  async findRequestById(requestId: string): Promise<ContactRequestRecord | null> {
    const { data } = await this.deps.supabase
      .from("contact_requests")
      .select("id, from_device, from_user, to_device, to_user, status, created_at")
      .eq("id", requestId)
      .maybeSingle();
    return (data ?? null) as ContactRequestRecord | null;
  }

  async updateRequestStatus(requestId: string, status: "ignored" | "accepted"): Promise<void> {
    await this.deps.supabase
      .from("contact_requests")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", requestId);
  }

  async acceptRequest(
    requestId: string,
    options?: { accepterDeviceId?: string | null },
  ): Promise<string> {
    return this.deps.acceptRequest(requestId, options);
  }

  async findIncomingPendingRequests(
    actor: Pick<ActorIdentity, "deviceId" | "userId">,
  ): Promise<
    Array<{ id: string; from_device: string | null; from_user: string | null; created_at: string }>
  > {
    const targetFilters: string[] = [];
    if (isSafeFilterValue(actor.deviceId)) {
      targetFilters.push(`to_device.eq.${actor.deviceId}`);
    }
    if (isSafeFilterValue(actor.userId)) {
      targetFilters.push(`to_user.eq.${actor.userId}`);
    }
    if (targetFilters.length === 0) return [];

    const { data } = await this.deps.supabase
      .from("contact_requests")
      .select("id, from_device, from_user, to_user, created_at")
      .or(targetFilters.join(","))
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    const rows = (data ?? []) as Array<{
      id: string;
      from_device: string | null;
      from_user: string | null;
      to_user: string | null;
      created_at: string;
    }>;

    return rows
      .filter((r) => r.to_user == null || (Boolean(actor.userId) && r.to_user === actor.userId))
      .map((r) => ({
        id: r.id,
        from_device: r.from_device,
        from_user: r.from_user,
        created_at: r.created_at,
      }));
  }

  async deleteStaleRequests(
    rows: Array<{ id: string; from_device: string | null }>,
  ): Promise<void> {
    if (rows.length === 0) return;
    const staleIds = rows.map((r) => r.id);
    await this.deps.supabase.from("contact_requests").delete().in("id", staleIds);
    await this.deps.pruneDmNotesForDeletedRequests(rows).catch(() => {});
  }

  async findProfilesByIds(userIds: string[]): Promise<Map<string, ContactProfileSummary>> {
    const profileMap = new Map<string, ContactProfileSummary>();
    if (userIds.length === 0) return profileMap;

    const { data: profiles } = await this.deps.supabase
      .from("profiles")
      .select("id, first_name, age, gender, photo_url, avatar_mode")
      .in("id", userIds);

    for (const p of (profiles ?? []) as Array<{
      id: string;
      first_name?: string | null;
      age?: number | null;
      gender?: unknown;
      photo_url?: string | null;
      avatar_mode?: string | null;
    }>) {
      profileMap.set(p.id, {
        first_name: p.first_name ?? null,
        age: typeof p.age === "number" ? p.age : null,
        gender: normalizeGender(p.gender),
        photo_url: p.photo_url ?? null,
        avatar_mode: p.avatar_mode === "photo" && p.photo_url ? "photo" : "cartoon",
      });
    }
    return profileMap;
  }

  async findDevicePresenceByIds(
    deviceIds: string[],
  ): Promise<Map<string, ContactDevicePresenceSummary>> {
    const deviceMetaMap = new Map<string, ContactDevicePresenceSummary>();
    if (deviceIds.length === 0) return deviceMetaMap;

    const { data: devs } = await this.deps.supabase
      .from("devices")
      .select("id, label")
      .in("id", deviceIds);

    for (const d of (devs ?? []) as Array<{ id: string; label?: string | null }>) {
      deviceMetaMap.set(d.id, this.deps.parseDevicePresence(d.label));
    }
    return deviceMetaMap;
  }

  async findChatById(chatId: string): Promise<ContactChatRecord | null> {
    const { data } = await this.deps.supabase
      .from("chats")
      .select(
        "id, kind, qr_code_id, keep_a, keep_b, expires_at, last_activity_at, created_at, left_a_at, left_b_at, archived_a_at, archived_b_at, unarchived_a_at, unarchived_b_at, device_a, device_b, anon_token_a, anon_token_b, participant_a_id, participant_b_id, qr_codes(expires_at, claim_limit, claims_used)",
      )
      .eq("id", chatId)
      .maybeSingle();
    return (data ?? null) as ContactChatRecord | null;
  }

  async updateChatKeep(
    chatId: string,
    patch: {
      slot: "a" | "b";
      keep: boolean;
      nowIso: string;
    },
  ): Promise<{ keep_a: boolean; keep_b: boolean; kind: "note" | "contact" }> {
    const { data: rpcRows, error: rpcErr } = await this.deps.supabase.rpc(
      "toggle_chat_keep_atomic",
      {
        p_chat_id: chatId,
        p_slot: patch.slot,
        p_keep: patch.keep,
        p_now: patch.nowIso,
      },
    );

    if (!rpcErr && Array.isArray(rpcRows) && rpcRows[0]) {
      const row = rpcRows[0] as { keep_a: boolean; keep_b: boolean; kind: string };
      return {
        keep_a: Boolean(row.keep_a),
        keep_b: Boolean(row.keep_b),
        kind: row.kind === "contact" ? "contact" : "note",
      };
    }

    if (rpcErr && rpcErr.code !== "42883") {
      throw new InternalError("Could not update chat.");
    }

    const col = patch.slot === "a" ? "keep_a" : "keep_b";
    const archiveCol = patch.slot === "a" ? "archived_a_at" : "archived_b_at";
    const updatePayload: Record<string, unknown> = {
      [col]: patch.keep,
      expires_at: null,
      ...(patch.keep ? { [archiveCol]: null } : {}),
    };
    const { data: updated, error } = await this.deps.supabase
      .from("chats")
      .update(updatePayload)
      .eq("id", chatId)
      .select("keep_a, keep_b, kind")
      .single();

    if (error || !updated) {
      throw new InternalError("Could not update chat.");
    }

    const keepA = Boolean(updated.keep_a);
    const keepB = Boolean(updated.keep_b);
    let kind: "note" | "contact" = updated.kind === "contact" ? "contact" : "note";
    if (keepA && keepB && kind !== "contact") {
      const { error: promErr } = await this.deps.supabase
        .from("chats")
        .update({
          kind: "contact",
          expires_at: null,
          archived_a_at: null,
          archived_b_at: null,
          last_activity_at: patch.nowIso,
        })
        .eq("id", chatId);
      if (!promErr) kind = "contact";
    }

    return { keep_a: keepA, keep_b: keepB, kind };
  }

  async markChatSlotLeft(chatId: string, slot: "a" | "b", nowIso: string): Promise<void> {
    const col = slot === "a" ? "left_a_at" : "left_b_at";
    const { error } = await this.deps.supabase
      .from("chats")
      .update({ [col]: nowIso })
      .eq("id", chatId);
    if (error) {
      throw new InternalError("Could not update chat leave status.");
    }
  }

  async deleteNoteQr(qrCodeId: string): Promise<void> {
    await this.deps.supabase
      .from("qr_codes")
      .delete()
      .eq("id", qrCodeId)
      .eq("kind", "note");
  }

  async cleanupChat(args: {
    chatId: string;
    qrCodeId: string | null;
    wasPendingUnjoined: boolean;
    pruneExpiredDevices?: boolean;
    forceDeleteQr?: boolean;
  }): Promise<void> {
    await this.deps.cleanupChat(args);
  }
}
