export { NoteService, type NoteServiceDeps } from "./application/NoteService";
export type {
  CreateNoteChatInput,
  CreateNoteRecordInput,
  NoteRepository,
} from "./ports/NoteRepository";
export {
  SupabaseNoteRepository,
  type SupabaseNoteRepositoryDeps,
} from "./infra/SupabaseNoteRepository";
export {
  InMemoryNoteRepository,
  type InMemoryMessageRecord,
} from "./infra/InMemoryNoteRepository";
export {
  GPS_UNLOCK_TOLERANCE_M,
  NOTE_JOINED_CHAT_TTL_MS,
  NOTE_UNCLAIMED_TTL_MS,
  evaluateGeoGate,
  isChatPendingUnjoined,
  isChatRecordExpired,
  isNoteExpired,
  isNoteOwner,
  make6DigitCode,
  noteRowToStoredDrawCode,
  resolveChatSlot,
  shouldDeleteNoteQrOnLeave,
  type GeoGateResult,
  type NoteChatRecord,
  type NoteRecord,
} from "./domain/NotePolicy";
