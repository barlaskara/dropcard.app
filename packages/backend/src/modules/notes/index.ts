export { NoteService, type NoteServiceDeps } from "./application/NoteService";
export type {
  CreateNoteChatInput,
  CreateNoteRecordInput,
  NoteRepository,
} from "./ports/NoteRepository";
export {
  SyncDoodleMatcher,
  type DoodleMatcherPort,
  type DuplicateCheckResult,
} from "./ports/DoodleMatcherPort";
export {
  WorkerPoolDoodleMatcher,
  type WorkerPoolDoodleMatcherOptions,
} from "./infra/WorkerPoolDoodleMatcher";
export {
  PostgresNoteRepository,
  type PostgresNoteRepositoryDeps,
} from "./infra/PostgresNoteRepository";
export {
  InMemoryNoteRepository,
  type InMemoryMessageRecord,
} from "./infra/InMemoryNoteRepository";
export {
  GPS_UNLOCK_TOLERANCE_M,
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
