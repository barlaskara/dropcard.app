import type { AvatarConfigDto, GenderOptionDto } from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import type { ChatRowRecord } from "../../chats";

export interface ContactQrRecord {
  id: string;
  short_id: string;
  kind: "note" | "contact" | string | null;
  message: string | null;
  label: string | null;
  doodle_hex: string | null;
  owner_device_id: string | null;
  owner_anon_token: string | null;
  owner_id: string | null;
  expires_at: string | null;
  locked: boolean | null;
  claim_limit?: number | null;
  claims_used?: number | null;
  lat: number | null;
  lng: number | null;
  radius_m: number | null;
  location_label: string | null;
}

export interface ContactRequestRecord {
  id: string;
  from_device: string | null;
  to_device: string | null;
  from_user: string | null;
  to_user: string | null;
  status: string;
  chat_id?: string | null;
  created_at: string;
}

export interface ContactChatRecord {
  id: string;
  kind: string | null;
  qr_code_id: string | null;
  keep_a: boolean | null;
  keep_b: boolean | null;
  expires_at: string | null;
  last_activity_at: string;
  device_a: string | null;
  device_b: string | null;
  anon_token_a: string | null;
  anon_token_b: string | null;
  participant_a_id: string | null;
  participant_b_id: string | null;
  left_a_at?: string | null;
  left_b_at?: string | null;
  archived_a_at?: string | null;
  archived_b_at?: string | null;
  unarchived_a_at?: string | null;
  unarchived_b_at?: string | null;
  created_at?: string | null;
  qr_codes?: {
    expires_at?: string | null;
    claim_limit?: number | null;
    claims_used?: number | null;
  } | null;
}

export interface ContactProfileSummary {
  first_name: string | null;
  age: number | null;
  gender: GenderOptionDto | null;
  photo_url: string | null;
  avatar_mode: "photo" | "cartoon";
}

export interface ContactDevicePresenceSummary {
  displayHint?: string;
  avatarConfig?: AvatarConfigDto;
  avatarSeed?: string;
  anonymity?: number;
  dmNotes?: Record<string, { note: string; at: number; spaceName?: string }>;
}

export interface ContactRepository {
  findContactQrByUser(userId: string): Promise<{ id: string; short_id: string } | null>;
  findContactQrByDevice(
    deviceId: string,
  ): Promise<{ id: string; short_id: string; owner_id: string | null } | null>;
  bindContactQrOwner(qrId: string, userId: string): Promise<void>;
  shortIdExists(shortId: string): Promise<boolean>;
  createContactQr(input: {
    short_id: string;
    owner_device_id: string;
    owner_anon_token: string | null;
    owner_id: string | null;
    expires_at: string;
  }): Promise<{ short_id: string }>;

  findQrByShortIdVariants(
    variants: string[],
    kind?: "note" | "contact",
  ): Promise<ContactQrRecord | null>;
  cleanupExpiredNote(noteId: string): Promise<void>;
  findChatsByQrCodeId(qrCodeId: string): Promise<ChatRowRecord[]>;
  findProfileFirstName(userId: string): Promise<string | null>;
  findLatestDeviceForUser(userId: string): Promise<string | null>;

  findExistingContactChat(
    deviceX: string | null | undefined,
    deviceY: string | null | undefined,
    options?: { userX?: string | null; userY?: string | null },
  ): Promise<string | null>;
  findPendingRequest(filter: {
    fromUser?: string | null;
    toUser?: string | null;
    fromDevice?: string | null;
    toDevice?: string | null;
  }): Promise<{ id: string } | null>;
  createContactRequest(input: {
    from_device: string;
    to_device: string;
    from_user: string | null;
    to_user: string | null;
  }): Promise<{ id: string }>;

  findRequestById(requestId: string): Promise<ContactRequestRecord | null>;
  updateRequestStatus(requestId: string, status: "ignored" | "accepted"): Promise<void>;
  acceptRequest(requestId: string, options?: { accepterDeviceId?: string | null }): Promise<string>;

  findIncomingPendingRequests(
    actor: Pick<ActorIdentity, "deviceId" | "userId">,
  ): Promise<Array<{ id: string; from_device: string | null; from_user: string | null; created_at: string }>>;
  deleteStaleRequests(
    rows: Array<{ id: string; from_device: string | null }>,
  ): Promise<void>;
  findProfilesByIds(userIds: string[]): Promise<Map<string, ContactProfileSummary>>;
  findDevicePresenceByIds(
    deviceIds: string[],
  ): Promise<Map<string, ContactDevicePresenceSummary>>;

  findChatById(chatId: string): Promise<ContactChatRecord | null>;
  updateChatKeep(
    chatId: string,
    patch: {
      slot: "a" | "b";
      keep: boolean;
      nowIso: string;
    },
  ): Promise<{ keep_a: boolean; keep_b: boolean; kind: "note" | "contact" }>;
  markChatSlotLeft(chatId: string, slot: "a" | "b", nowIso: string): Promise<void>;
  deleteNoteQr(qrCodeId: string): Promise<void>;
  cleanupChat(args: {
    chatId: string;
    qrCodeId: string | null;
    wasPendingUnjoined: boolean;
    pruneExpiredDevices?: boolean;
    forceDeleteQr?: boolean;
  }): Promise<void>;
}
