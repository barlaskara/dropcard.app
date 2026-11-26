import type { ActorIdentity } from "../../../kernel/context";
import { InternalError } from "../../../kernel/errors";
import {
  isChatPendingUnjoined,
  isSafeFilterValue,
  type ChatMessageRecord,
  type ChatRowRecord,
} from "../domain/ChatPolicy";
import type { ChatRepository } from "../ports/ChatRepository";

export interface SupabaseChatRepositoryDeps {
  supabase: any;
  cleanupExpiredChat: (args: {
    chatId: string;
    qrCodeId: string | null;
    wasPendingUnjoined: boolean;
  }) => Promise<void>;
}

export class SupabaseChatRepository implements ChatRepository {
  constructor(private readonly deps: SupabaseChatRepositoryDeps) {}

  async findCandidateChatsForActor(
    actor: ActorIdentity,
    nowIso: string,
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
        "id, kind, qr_code_id, keep_a, keep_b, last_activity_at, expires_at, created_at, bound_at, device_a, device_b, anon_token_a, anon_token_b, participant_a_id, participant_b_id, qr_codes(message, short_id, label, claim_limit, claims_used, doodle_hex, lat, lng, radius_m, location_label)",
      )
      .or(ors.join(","))
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      .order("created_at", { ascending: false });

    return (rows ?? []) as ChatRowRecord[];
  }

  async findMessagesForChats(
    chatIds: string[],
  ): Promise<Array<ChatMessageRecord & { chat_id: string }>> {
    if (chatIds.length === 0) return [];
    const { data } = await this.deps.supabase
      .from("messages")
      .select("chat_id, body, created_at, sender_slot")
      .in("chat_id", chatIds)
      .order("created_at", { ascending: false });
    return (data ?? []) as Array<ChatMessageRecord & { chat_id: string }>;
  }

  async findChatById(chatId: string): Promise<ChatRowRecord | null> {
    const { data } = await this.deps.supabase
      .from("chats")
      .select(
        "*, qr_codes(message, short_id, label, claim_limit, claims_used, doodle_hex, lat, lng, radius_m, location_label)",
      )
      .eq("id", chatId)
      .maybeSingle();
    return (data ?? null) as ChatRowRecord | null;
  }

  async findMessagesForChat(chatId: string): Promise<ChatMessageRecord[]> {
    const { data } = await this.deps.supabase
      .from("messages")
      .select("id, sender_slot, body, created_at")
      .eq("chat_id", chatId)
      .order("created_at", { ascending: true });
    return (data ?? []) as ChatMessageRecord[];
  }

  async insertMessage(
    chatId: string,
    senderSlot: "a" | "b",
    body: string,
  ): Promise<ChatMessageRecord> {
    const { data: inserted, error } = await this.deps.supabase
      .from("messages")
      .insert({ chat_id: chatId, sender_slot: senderSlot, body })
      .select("id, sender_slot, body, created_at")
      .single();

    if (error || !inserted) {
      throw new InternalError("Could not send message.");
    }
    return inserted as ChatMessageRecord;
  }

  async touchChatActivity(chatId: string, nowIso: string): Promise<void> {
    await this.deps.supabase
      .from("chats")
      .update({ last_activity_at: nowIso })
      .eq("id", chatId);
  }

  async cleanupExpiredChat(
    chat: Pick<
      ChatRowRecord,
      "id" | "qr_code_id" | "anon_token_b" | "device_b" | "participant_b_id"
    >,
  ): Promise<void> {
    await this.deps.cleanupExpiredChat({
      chatId: chat.id,
      qrCodeId: chat.qr_code_id,
      wasPendingUnjoined: isChatPendingUnjoined(chat),
    });
  }
}
