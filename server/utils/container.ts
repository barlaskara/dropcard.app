import {
  DomainError,
  SupabaseNoteRepository,
  createBackendServices,
  type BackendServices,
  type DomainErrorCode,
  type PushChannelPort,
  type RealtimePort,
} from "@dropnote/backend";
import { cleanupChatArtifacts, cleanupQrNote, maybeRunScheduledCleanup } from "./cleanup";
import { notifyDevicesPush } from "./push";
import {
  broadcastChatMessage,
  broadcastChatState,
  broadcastInboxNotification,
} from "./realtime";
import { supabaseAdmin } from "./supabase";

const ERROR_STATUS_MAP: Record<DomainErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  EXPIRED: 410,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};

let _services: BackendServices | undefined;

export function getBackendServices(): BackendServices {
  if (!_services) {
    const realtime: RealtimePort = {
      broadcastChatMessage,
      broadcastChatState,
      broadcastInboxNotification,
    };
    const webPushChannel: PushChannelPort = {
      provider: "webpush",
      send: notifyDevicesPush,
    };
    const noteRepo = new SupabaseNoteRepository({
      supabase: supabaseAdmin,
      cleanupExpiredNote: async (noteId) => {
        await cleanupQrNote(noteId, { pruneExpiredDevices: true });
      },
      cleanupExpiredChat: async (args) => {
        await cleanupChatArtifacts({
          chatId: args.chatId,
          qrCodeId: args.qrCodeId,
          wasPendingUnjoined: args.wasPendingUnjoined,
          pruneExpiredDevices: true,
        });
      },
    });

    _services = createBackendServices({
      realtime,
      pushChannels: [webPushChannel],
      noteRepo,
      onBackgroundCleanup: () => {
        void maybeRunScheduledCleanup().catch(() => {});
      },
    });
  }
  return _services;
}

export function handleDomainError(err: unknown): never {
  if (err instanceof DomainError) {
    throw createError({
      statusCode: ERROR_STATUS_MAP[err.code] ?? 500,
      statusMessage: err.message,
      data: err.details,
    });
  }
  throw err;
}
