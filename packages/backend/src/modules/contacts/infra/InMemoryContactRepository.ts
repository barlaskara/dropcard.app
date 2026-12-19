import type { ActorIdentity } from "../../../kernel/context";
import { isChatRecordExpired, type ChatRowRecord } from "../../chats";
import type {
  ContactChatRecord,
  ContactDevicePresenceSummary,
  ContactProfileSummary,
  ContactQrRecord,
  ContactRepository,
  ContactRequestRecord,
} from "../ports/ContactRepository";

export class InMemoryContactRepository implements ContactRepository {
  qrCodes: ContactQrRecord[] = [];
  chats: ContactChatRecord[] = [];
  requests: ContactRequestRecord[] = [];
  profiles = new Map<string, ContactProfileSummary>();
  devices = new Map<string, { user_id: string | null; last_seen_at: string; presence: ContactDevicePresenceSummary }>();
  cleanedUpNotes: string[] = [];
  cleanedUpChats: string[] = [];
  deletedQrCodeIds: string[] = [];
  acceptedCounter = 0;

  async findContactQrByUser(userId: string): Promise<{ id: string; short_id: string } | null> {
    const match = this.qrCodes.find((q) => (q.kind ?? "note") === "contact" && q.owner_id === userId);
    return match ? { id: match.id, short_id: match.short_id } : null;
  }

  async findContactQrByDevice(
    deviceId: string,
  ): Promise<{ id: string; short_id: string; owner_id: string | null } | null> {
    const match = this.qrCodes.find(
      (q) => (q.kind ?? "note") === "contact" && q.owner_device_id === deviceId,
    );
    return match
      ? { id: match.id, short_id: match.short_id, owner_id: match.owner_id }
      : null;
  }

  async bindContactQrOwner(qrId: string, userId: string): Promise<void> {
    const match = this.qrCodes.find((q) => q.id === qrId && q.owner_id == null);
    if (match) match.owner_id = userId;
  }

  async shortIdExists(shortId: string): Promise<boolean> {
    return this.qrCodes.some((q) => q.short_id === shortId);
  }

  async createContactQr(input: {
    short_id: string;
    owner_device_id: string;
    owner_anon_token: string | null;
    owner_id: string | null;
    expires_at: string;
  }): Promise<{ short_id: string }> {
    const id = crypto.randomUUID();
    this.qrCodes.push({
      id,
      short_id: input.short_id,
      kind: "contact",
      message: "Personal contact code",
      label: null,
      doodle_hex: null,
      owner_device_id: input.owner_device_id,
      owner_anon_token: input.owner_anon_token,
      owner_id: input.owner_id,
      expires_at: input.expires_at,
      locked: false,
      claim_limit: 50,
      claims_used: 0,
      lat: null,
      lng: null,
      radius_m: null,
      location_label: null,
    });
    return { short_id: input.short_id };
  }

  async findQrByShortIdVariants(
    variants: string[],
    kind?: "note" | "contact",
  ): Promise<ContactQrRecord | null> {
    const match = this.qrCodes.find(
      (q) => variants.includes(q.short_id) && (!kind || (q.kind ?? "note") === kind),
    );
    return match ? { ...match } : null;
  }

  async cleanupExpiredNote(noteId: string): Promise<void> {
    this.cleanedUpNotes.push(noteId);
    this.qrCodes = this.qrCodes.filter((q) => q.id !== noteId);
  }

  async findChatsByQrCodeId(qrCodeId: string): Promise<ChatRowRecord[]> {
    return this.chats
      .filter((c) => c.qr_code_id === qrCodeId)
      .map((c) => ({
        ...c,
        bound_at: null,
        created_at: c.last_activity_at,
      }));
  }

  async findProfileFirstName(userId: string): Promise<string | null> {
    return this.profiles.get(userId)?.first_name ?? null;
  }

  async findLatestDeviceForUser(userId: string): Promise<string | null> {
    const entries = Array.from(this.devices.entries())
      .filter(([, dev]) => dev.user_id === userId)
      .sort((a, b) => Date.parse(b[1].last_seen_at) - Date.parse(a[1].last_seen_at));
    return entries[0]?.[0] ?? null;
  }

  async findExistingContactChat(
    deviceX: string | null | undefined,
    deviceY: string | null | undefined,
    options?: { userX?: string | null; userY?: string | null },
  ): Promise<string | null> {
    const userX = options?.userX ?? null;
    const userY = options?.userY ?? null;

    for (const c of this.chats) {
      if ((c.kind ?? "note") !== "contact") continue;
      if (c.left_a_at != null || c.left_b_at != null) continue;
      const sideAMatchesX =
        c.participant_a_id != null
          ? Boolean(userX && c.participant_a_id === userX)
          : Boolean(deviceX && c.device_a === deviceX);
      const sideBMatchesX =
        c.participant_b_id != null
          ? Boolean(userX && c.participant_b_id === userX)
          : Boolean(deviceX && c.device_b === deviceX);
      if (!sideAMatchesX && !sideBMatchesX) continue;

      const otherMatchesY =
        (sideAMatchesX &&
          ((Boolean(deviceY) && c.device_b === deviceY) ||
            (Boolean(userY) && c.participant_b_id === userY))) ||
        (sideBMatchesX &&
          ((Boolean(deviceY) && c.device_a === deviceY) ||
            (Boolean(userY) && c.participant_a_id === userY)));
      if (!otherMatchesY) continue;
      if (isChatRecordExpired(c)) continue;
      return c.id;
    }
    return null;
  }

  async findPendingRequest(filter: {
    fromUser?: string | null;
    toUser?: string | null;
    fromDevice?: string | null;
    toDevice?: string | null;
  }): Promise<{ id: string } | null> {
    const match = this.requests.find((r) => {
      if (r.status !== "pending") return false;
      if (filter.fromUser && filter.toUser) {
        return r.from_user === filter.fromUser && r.to_user === filter.toUser;
      }
      if (filter.fromDevice && filter.toDevice) {
        return r.from_device === filter.fromDevice && r.to_device === filter.toDevice;
      }
      return false;
    });
    return match ? { id: match.id } : null;
  }

  async createContactRequest(input: {
    from_device: string;
    to_device: string;
    from_user: string | null;
    to_user: string | null;
  }): Promise<{ id: string }> {
    const id = crypto.randomUUID();
    this.requests.push({
      id,
      from_device: input.from_device,
      to_device: input.to_device,
      from_user: input.from_user,
      to_user: input.to_user,
      status: "pending",
      created_at: new Date().toISOString(),
    });
    return { id };
  }

  async findRequestById(requestId: string): Promise<ContactRequestRecord | null> {
    const match = this.requests.find((r) => r.id === requestId);
    return match ? { ...match } : null;
  }

  async updateRequestStatus(requestId: string, status: "ignored" | "accepted"): Promise<void> {
    const match = this.requests.find((r) => r.id === requestId);
    if (match) match.status = status;
  }

  async acceptRequest(
    requestId: string,
    options?: { accepterDeviceId?: string | null },
  ): Promise<string> {
    const req = this.requests.find((r) => r.id === requestId);
    if (!req) throw new Error("Request not found.");

    const existing = await this.findExistingContactChat(req.from_device, req.to_device, {
      userX: req.from_user,
      userY: req.to_user,
    });
    if (existing) {
      req.status = "accepted";
      req.chat_id = existing;
      return existing;
    }

    this.acceptedCounter += 1;
    const chatId = `contact-chat-${this.acceptedCounter}`;
    const nowIso = new Date().toISOString();
    this.chats.push({
      id: chatId,
      kind: "contact",
      qr_code_id: null,
      keep_a: true,
      keep_b: true,
      expires_at: null,
      last_activity_at: nowIso,
      device_a: req.from_device,
      device_b: options?.accepterDeviceId ?? req.to_device,
      anon_token_a: req.from_device ? `device:${req.from_device}` : null,
      anon_token_b: (options?.accepterDeviceId ?? req.to_device)
        ? `device:${options?.accepterDeviceId ?? req.to_device}`
        : null,
      participant_a_id: req.from_user,
      participant_b_id: req.to_user,
    });
    req.status = "accepted";
    req.chat_id = chatId;
    return chatId;
  }

  async findIncomingPendingRequests(
    actor: Pick<ActorIdentity, "deviceId" | "userId">,
  ): Promise<
    Array<{ id: string; from_device: string | null; from_user: string | null; created_at: string }>
  > {
    return this.requests
      .filter(
        (r) =>
          r.status === "pending" &&
          (r.to_user != null
            ? Boolean(actor.userId) && r.to_user === actor.userId
            : Boolean(actor.deviceId) && r.to_device === actor.deviceId),
      )
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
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
    const ids = new Set(rows.map((r) => r.id));
    this.requests = this.requests.filter((r) => !ids.has(r.id));
    for (const row of rows) {
      if (!row.from_device) continue;
      const dev = this.devices.get(row.from_device);
      if (dev?.presence.dmNotes) {
        delete dev.presence.dmNotes[row.id];
      }
    }
  }

  async findProfilesByIds(userIds: string[]): Promise<Map<string, ContactProfileSummary>> {
    const out = new Map<string, ContactProfileSummary>();
    for (const uid of userIds) {
      const p = this.profiles.get(uid);
      if (p) out.set(uid, p);
    }
    return out;
  }

  async findDevicePresenceByIds(
    deviceIds: string[],
  ): Promise<Map<string, ContactDevicePresenceSummary>> {
    const out = new Map<string, ContactDevicePresenceSummary>();
    for (const did of deviceIds) {
      const d = this.devices.get(did);
      if (d) out.set(did, d.presence);
    }
    return out;
  }

  async findChatById(chatId: string): Promise<ContactChatRecord | null> {
    const match = this.chats.find((c) => c.id === chatId);
    if (!match) return null;
    const qr = match.qr_code_id
      ? this.qrCodes.find((q) => q.id === match.qr_code_id)
      : undefined;
    return {
      ...match,
      ...(qr && !match.qr_codes
        ? {
            qr_codes: {
              expires_at: qr.expires_at ?? null,
              claim_limit: qr.claim_limit,
              claims_used: qr.claims_used,
            },
          }
        : {}),
    };
  }

  async updateChatKeep(
    chatId: string,
    patch: {
      slot: "a" | "b";
      keep: boolean;
      nowIso: string;
    },
  ): Promise<{ keep_a: boolean; keep_b: boolean; kind: "note" | "contact" }> {
    const match = this.chats.find((c) => c.id === chatId);
    if (!match) {
      return { keep_a: false, keep_b: false, kind: "note" };
    }
    if (patch.slot === "a") {
      match.keep_a = patch.keep;
      if (patch.keep) match.archived_a_at = null;
    } else {
      match.keep_b = patch.keep;
      if (patch.keep) match.archived_b_at = null;
    }
    const keepA = Boolean(match.keep_a);
    const keepB = Boolean(match.keep_b);
    if (keepA && keepB) {
      match.kind = "contact";
      match.expires_at = null;
      match.archived_a_at = null;
      match.archived_b_at = null;
      match.last_activity_at = patch.nowIso;
    }
    return {
      keep_a: keepA,
      keep_b: keepB,
      kind: match.kind === "contact" ? "contact" : "note",
    };
  }

  async markChatSlotLeft(chatId: string, slot: "a" | "b", nowIso: string): Promise<void> {
    const match = this.chats.find((c) => c.id === chatId);
    if (!match) return;
    if (slot === "a") match.left_a_at = nowIso;
    else match.left_b_at = nowIso;
  }

  async deleteNoteQr(qrCodeId: string): Promise<void> {
    this.deletedQrCodeIds.push(qrCodeId);
    this.qrCodes = this.qrCodes.filter((q) => !(q.id === qrCodeId && (q.kind ?? "note") === "note"));
    for (const c of this.chats) {
      if (c.qr_code_id === qrCodeId) {
        c.qr_code_id = null;
      }
    }
  }

  async cleanupChat(args: {
    chatId: string;
    qrCodeId: string | null;
    wasPendingUnjoined: boolean;
    pruneExpiredDevices?: boolean;
    forceDeleteQr?: boolean;
  }): Promise<void> {
    this.cleanedUpChats.push(args.chatId);
    this.chats = this.chats.filter((c) => c.id !== args.chatId);
    if (args.forceDeleteQr && args.qrCodeId) {
      await this.deleteNoteQr(args.qrCodeId);
    }
  }
}
