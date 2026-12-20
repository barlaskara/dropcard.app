import type { ActorIdentity } from "../../../kernel/context";
import { InternalError } from "../../../kernel/errors";
import {
  isChatPendingUnjoined,
  isSafeFilterValue,
  type ChatMessageRecord,
  type ChatRowRecord,
} from "../domain/ChatPolicy";
import type { ChatMessageSummary, ChatRepository } from "../ports/ChatRepository";

export interface SupabaseChatRepositoryDeps {
  supabase: any;
  cleanupExpiredChat: (args: {
    chatId: string;
    qrCodeId: string | null;
    wasPendingUnjoined: boolean;
    forceDeleteQr?: boolean;
  }) => Promise<void>;
}

export class SupabaseChatRepository implements ChatRepository {
  constructor(private readonly deps: SupabaseChatRepositoryDeps) {}

  async findCandidateChatsForActor(
    actor: ActorIdentity,
    _nowIso: string,
  ): Promise<ChatRowRecord[]> {
    const ors: string[] = [];
    if (isSafeFilterValue(actor.deviceId)) {
      ors.push(`device_a.eq.${actor.deviceId}`, `device_b.eq.${actor.deviceId}`);
    }
    if (isSafeFilterValue(actor.userId)) {
      ors.push(`participant_a_id.eq.${actor.userId}`, `participant_b_id.eq.${actor.userId}`);
    }
    if (isSafeFilterValue(actor.anonToken)) {
      ors.push(`anon_token_a.eq.${actor.anonToken}`, `anon_token_b.eq.${actor.anonToken}`);
    }
    if (ors.length === 0) return [];

    const { data: rows } = await this.deps.supabase
      .from("chats")
      .select(
        "id, kind, qr_code_id, keep_a, keep_b, last_activity_at, expires_at, created_at, bound_at, frozen_at, frozen_reason, left_a_at, left_b_at, archived_a_at, archived_b_at, unarchived_a_at, unarchived_b_at, title_a, title_b, device_a, device_b, anon_token_a, anon_token_b, participant_a_id, participant_b_id, qr_codes(message, short_id, label, claim_limit, claims_used, doodle_hex, lat, lng, radius_m, location_label, expires_at)",
      )
      .or(ors.join(","))
      .order("created_at", { ascending: false });

    return (rows ?? []) as ChatRowRecord[];
  }

  async findMessagesForChats(
    chatIds: string[],
  ): Promise<Array<ChatMessageRecord & { chat_id: string }>> {
    if (chatIds.length === 0) return [];
    const { data } = await this.deps.supabase
      .from("messages")
      .select("chat_id, body, created_at, sender_slot, deleted_at")
      .in("chat_id", chatIds)
      .order("created_at", { ascending: false });
    return (data ?? []) as Array<ChatMessageRecord & { chat_id: string }>;
  }

  async findChatMessageSummaries(chatIds: string[]): Promise<Map<string, ChatMessageSummary>> {
    const out = new Map<string, ChatMessageSummary>();
    if (chatIds.length === 0) return out;

    const { data, error } = await this.deps.supabase.rpc("list_chat_summaries", {
      p_chat_ids: chatIds,
      p_incoming_limit: 20,
    });

    if (!error && Array.isArray(data)) {
      for (const row of data as Array<{
        chat_id: string;
        message_count: number | string;
        last_body: string | null;
        last_at: string | null;
        last_sender_slot: string | null;
        slot_a_ats: string[] | null;
        slot_b_ats: string[] | null;
      }>) {
        out.set(row.chat_id, {
          chat_id: row.chat_id,
          message_count: Number(row.message_count ?? 0),
          last_body: row.last_body ?? null,
          last_at: row.last_at ?? null,
          last_sender_slot: row.last_sender_slot ?? null,
          slot_a_ats: Array.isArray(row.slot_a_ats) ? row.slot_a_ats : [],
          slot_b_ats: Array.isArray(row.slot_b_ats) ? row.slot_b_ats : [],
        });
      }
      return out;
    }

    // Fallback when Migration 06 RPC is not yet applied
    const msgs = await this.findMessagesForChats(chatIds);
    for (const m of msgs) {
      let entry = out.get(m.chat_id);
      if (!entry) {
        entry = {
          chat_id: m.chat_id,
          message_count: 0,
          last_body: m.deleted_at ? "This message was deleted" : m.body,
          last_at: m.created_at,
          last_sender_slot: m.sender_slot,
          slot_a_ats: [],
          slot_b_ats: [],
        };
        out.set(m.chat_id, entry);
      }
      if (m.deleted_at) continue;
      entry.message_count += 1;
      if (m.sender_slot === "a" && entry.slot_a_ats.length < 20) {
        entry.slot_a_ats.push(m.created_at);
      } else if (m.sender_slot === "b" && entry.slot_b_ats.length < 20) {
        entry.slot_b_ats.push(m.created_at);
      }
    }
    return out;
  }

  async findPeerNames(userIds: string[]): Promise<Map<string, string | null>> {
    const out = new Map<string, string | null>();
    const unique = Array.from(new Set(userIds.filter(Boolean)));
    if (unique.length === 0) return out;

    const { data } = await this.deps.supabase
      .from("profiles")
      .select("id, first_name")
      .in("id", unique);
    for (const p of (data ?? []) as Array<{ id: string; first_name?: string | null }>) {
      out.set(p.id, p.first_name ?? null);
    }
    return out;
  }

  async findChatById(chatId: string): Promise<ChatRowRecord | null> {
    const { data } = await this.deps.supabase
      .from("chats")
      .select(
        "*, qr_codes(message, short_id, label, claim_limit, claims_used, doodle_hex, lat, lng, radius_m, location_label, expires_at)",
      )
      .eq("id", chatId)
      .maybeSingle();
    return (data ?? null) as ChatRowRecord | null;
  }

  async findMessagesForChat(
    chatId: string,
    options?: { limit?: number; beforeIso?: string },
  ): Promise<{ messages: ChatMessageRecord[]; hasMore: boolean }> {
    const limit = options?.limit;
    if (limit && limit > 0) {
      let query = this.deps.supabase
        .from("messages")
        .select("id, sender_slot, body, created_at, edited_at, deleted_at, updated_at")
        .eq("chat_id", chatId);

      if (options?.beforeIso) {
        query = query.lt("created_at", options.beforeIso);
      }

      const { data } = await query
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(limit + 1);

      const rows = (data ?? []) as ChatMessageRecord[];
      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      return { messages: sliced.reverse(), hasMore };
    }

    const { data } = await this.deps.supabase
      .from("messages")
      .select("id, sender_slot, body, created_at, edited_at, deleted_at, updated_at")
      .eq("chat_id", chatId)
      .order("created_at", { ascending: true });
    return { messages: (data ?? []) as ChatMessageRecord[], hasMore: false };
  }

  async countMessagesBySlot(chatId: string, senderSlot: "a" | "b"): Promise<number> {
    const { count } = await this.deps.supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("chat_id", chatId)
      .eq("sender_slot", senderSlot);
    return typeof count === "number" ? count : 0;
  }

  async findMessagesAfter(chatId: string, sinceIso: string): Promise<ChatMessageRecord[]> {
    const { data } = await this.deps.supabase
      .from("messages")
      .select("id, sender_slot, body, created_at, edited_at, deleted_at, updated_at")
      .eq("chat_id", chatId)
      .gt("updated_at", sinceIso)
      .order("created_at", { ascending: true });
    return (data ?? []) as ChatMessageRecord[];
  }

  async findMessageById(chatId: string, messageId: string): Promise<ChatMessageRecord | null> {
    const { data } = await this.deps.supabase
      .from("messages")
      .select("id, sender_slot, body, created_at, edited_at, deleted_at, updated_at")
      .eq("chat_id", chatId)
      .eq("id", messageId)
      .maybeSingle();
    return (data ?? null) as ChatMessageRecord | null;
  }

  async insertMessage(
    chatId: string,
    senderSlot: "a" | "b",
    body: string,
  ): Promise<ChatMessageRecord> {
    const { data: inserted, error } = await this.deps.supabase
      .from("messages")
      .insert({ chat_id: chatId, sender_slot: senderSlot, body })
      .select("id, sender_slot, body, created_at, edited_at, deleted_at, updated_at")
      .single();

    if (error || !inserted) {
      throw new InternalError("Could not send message.");
    }
    return inserted as ChatMessageRecord;
  }

  async updateMessageBody(
    chatId: string,
    messageId: string,
    body: string,
    editedAtIso: string,
  ): Promise<ChatMessageRecord> {
    const { data: updated, error } = await this.deps.supabase
      .from("messages")
      .update({ body, edited_at: editedAtIso, updated_at: editedAtIso })
      .eq("chat_id", chatId)
      .eq("id", messageId)
      .is("deleted_at", null)
      .select("id, sender_slot, body, created_at, edited_at, deleted_at, updated_at")
      .single();

    if (error || !updated) {
      throw new InternalError("Could not update message.");
    }
    return updated as ChatMessageRecord;
  }

  async softDeleteMessage(
    chatId: string,
    messageId: string,
    deletedAtIso: string,
  ): Promise<ChatMessageRecord> {
    const { data: deleted, error } = await this.deps.supabase
      .from("messages")
      .update({ body: "", deleted_at: deletedAtIso, updated_at: deletedAtIso })
      .eq("chat_id", chatId)
      .eq("id", messageId)
      .select("id, sender_slot, body, created_at, edited_at, deleted_at, updated_at")
      .single();

    if (error || !deleted) {
      throw new InternalError("Could not delete message.");
    }
    return deleted as ChatMessageRecord;
  }

  async touchChatActivity(chatId: string, nowIso: string): Promise<void> {
    await this.deps.supabase
      .from("chats")
      .update({
        last_activity_at: nowIso,
        archived_a_at: null,
        archived_b_at: null,
      })
      .eq("id", chatId);
  }

  async markSlotLeft(chatId: string, slot: "a" | "b", nowIso: string): Promise<void> {
    const patch =
      slot === "a"
        ? { left_a_at: nowIso, archived_a_at: null }
        : { left_b_at: nowIso, archived_b_at: null };
    const { error } = await this.deps.supabase
      .from("chats")
      .update(patch)
      .eq("id", chatId);
    if (error) {
      throw new InternalError("Could not update chat leave status.");
    }
  }

  async purgeAnonymousSlot(chatId: string, slot: "a" | "b", nowIso: string): Promise<void> {
    await this.deps.supabase
      .from("messages")
      .delete()
      .eq("chat_id", chatId)
      .eq("sender_slot", slot);

    const patch =
      slot === "a"
        ? {
            left_a_at: nowIso,
            device_a: null,
            anon_token_a: null,
            keep_a: false,
            archived_a_at: null,
          }
        : {
            left_b_at: nowIso,
            device_b: null,
            anon_token_b: null,
            keep_b: false,
            archived_b_at: null,
          };

    const { error } = await this.deps.supabase
      .from("chats")
      .update(patch)
      .eq("id", chatId);
    if (error) {
      throw new InternalError("Could not purge inactive anonymous chat slot.");
    }
  }

  async updateSlotTitle(
    chatId: string,
    slot: "a" | "b",
    title: string | null,
  ): Promise<void> {
    const col = slot === "a" ? "title_a" : "title_b";
    const { error } = await this.deps.supabase
      .from("chats")
      .update({ [col]: title })
      .eq("id", chatId);
    if (error) {
      throw new InternalError("Could not rename chat.");
    }
  }

  async updateSlotArchiveState(
    chatId: string,
    slot: "a" | "b",
    patch: { archivedAt: string | null; unarchivedAt?: string | null },
  ): Promise<void> {
    const updatePayload: Record<string, string | null> =
      slot === "a"
        ? { archived_a_at: patch.archivedAt }
        : { archived_b_at: patch.archivedAt };
    if (patch.unarchivedAt !== undefined) {
      updatePayload[slot === "a" ? "unarchived_a_at" : "unarchived_b_at"] = patch.unarchivedAt;
    }
    const { error } = await this.deps.supabase
      .from("chats")
      .update(updatePayload)
      .eq("id", chatId);
    if (error) {
      throw new InternalError("Could not update chat archive status.");
    }
  }

  async extendNoteQrExpiry(qrCodeId: string, minExpiresAtIso: string): Promise<void> {
    await this.deps.supabase
      .from("qr_codes")
      .update({ expires_at: minExpiresAtIso })
      .eq("id", qrCodeId)
      .eq("kind", "note")
      .lt("expires_at", minExpiresAtIso);
  }

  async deleteNoteQr(qrCodeId: string): Promise<void> {
    await this.deps.supabase
      .from("qr_codes")
      .delete()
      .eq("id", qrCodeId)
      .eq("kind", "note");
  }

  async cleanupExpiredChat(
    chat: Pick<
      ChatRowRecord,
      "id" | "qr_code_id" | "anon_token_b" | "device_b" | "participant_b_id"
    > & { forceDeleteQr?: boolean },
  ): Promise<void> {
    await this.deps.cleanupExpiredChat({
      chatId: chat.id,
      qrCodeId: chat.qr_code_id,
      wasPendingUnjoined: isChatPendingUnjoined(chat),
      forceDeleteQr: chat.forceDeleteQr,
    });
  }
}
