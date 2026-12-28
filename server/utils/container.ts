import { createError, type H3Event } from "h3";
import {
  DomainError,
  PostgresAdminConsoleRepository,
  PostgresAirNotesRepository,
  PostgresChatRepository,
  PostgresContactRepository,
  PostgresHostPortalRepository,
  PostgresIdentityRepository,
  PostgresNoteRepository,
  PostgresPresenceRepository,
  PostgresProfileRepository,
  PostgresRadarRepository,
  PostgresSafetyRepository,
  PostgresScheduledJobsRepository,
  PostgresSpaceFeedRepository,
  WorkerPoolDoodleMatcher,
  createBackendServices,
  type BackendServices,
  type DeviceCryptoPort,
  type DomainErrorCode,
  type PushChannelPort,
  type RealtimePort,
} from "@dropnote/backend";
import { getDbPool, hasConfiguredDatabase, isDatabaseUnavailableError } from "./db";
import {
  getEmailEnvFallback,
  getEmailSender,
  getEmailSettingsRepository,
  getEmailTemplatesRepository,
  getSettingsEncryptionKeys,
} from "./email";
import { resolveDropNoteRuntimeEnv } from "./runtime-env";
import { getObjectStorage } from "./storage";
import {
  cleanupChatArtifacts,
  cleanupPoolArtifacts,
  cleanupQrNote,
  maybeRunScheduledCleanup,
  pruneDmNotesForDeletedRequests,
} from "./cleanup";
import { acceptRequest, findContactChat } from "./contacts";
import {
  migrateDevicesIntoTarget,
  reconcileContactQrsForUser,
} from "./device-consolidation";
import {
  clearDeviceCookie,
  mintDeviceSession,
  verifyDeviceSession,
  verifyDeviceSignature,
} from "./device-session";
import { notifyDevicesPush } from "./push";
import {
  broadcastChatMessage,
  broadcastChatState,
  broadcastInboxNotification,
} from "./realtime";
import {
  computeAccountBalances,
  parseDevicePresence,
  serializeDevicePresence,
} from "./spaces";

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
    if (!hasConfiguredDatabase()) {
      console.error("[dropnote] DATABASE_URL is not configured.");
      throw createError({
        statusCode: 503,
        statusMessage: "Service is temporarily unavailable.",
      });
    }

    const poolProvider = () => getDbPool();
    const realtime: RealtimePort = {
      broadcastChatMessage,
      broadcastChatState,
      broadcastInboxNotification,
    };
    const webPushChannel: PushChannelPort = {
      provider: "webpush",
      send: notifyDevicesPush,
    };

    const cleanupExpiredChat = async (args: {
      chatId: string;
      qrCodeId: string | null;
      wasPendingUnjoined: boolean;
      pruneExpiredDevices?: boolean;
      forceDeleteQr?: boolean;
    }) => {
      await cleanupChatArtifacts({
        chatId: args.chatId,
        qrCodeId: args.qrCodeId,
        wasPendingUnjoined: args.wasPendingUnjoined,
        pruneExpiredDevices: args.pruneExpiredDevices ?? true,
        forceDeleteQr: args.forceDeleteQr,
      });
    };

    const noteRepo = new PostgresNoteRepository({
      getPool: poolProvider,
      cleanupExpiredNote: async (noteId) => {
        await cleanupQrNote(noteId, { pruneExpiredDevices: true });
      },
      cleanupExpiredChat,
    });

    const chatRepo = new PostgresChatRepository({
      getPool: poolProvider,
      cleanupExpiredChat,
    });

    const identityRepo = new PostgresIdentityRepository({
      getPool: poolProvider,
      objectStorage: getObjectStorage(),
      cleanupPoolArtifacts: async (spaceId, shortId) => {
        await cleanupPoolArtifacts(spaceId, shortId);
      },
      migrateDevicesIntoTarget,
      reconcileContactQrsForUser,
      deletePortableUser: async (userId) => {
        const res = await getDbPool().query(
          `DELETE FROM public.users WHERE id = $1::uuid RETURNING email`,
          [userId],
        );
        const row = res.rows[0] as { email?: string | null } | undefined;
        return { email: row?.email ?? null };
      },
    });

    const contactRepo = new PostgresContactRepository({
      getPool: poolProvider,
      findContactChat,
      acceptRequest,
      parseDevicePresence,
      cleanupExpiredNote: async (noteId) => {
        await cleanupQrNote(noteId, { pruneExpiredDevices: true });
      },
      cleanupChat: cleanupExpiredChat,
      pruneDmNotesForDeletedRequests,
    });

    const profileRepo = new PostgresProfileRepository({
      getPool: poolProvider,
      computeAccountBalances,
      parseDevicePresence,
      serializeDevicePresence,
    });

    const presenceRepo = new PostgresPresenceRepository({
      getPool: poolProvider,
    });

    const radarRepo = new PostgresRadarRepository({
      getPool: poolProvider,
      cleanupPoolArtifacts,
      acceptRequest,
    });

    const safetyRepo = new PostgresSafetyRepository(poolProvider);
    const spaceFeedRepo = new PostgresSpaceFeedRepository(poolProvider);
    const airNotesRepo = new PostgresAirNotesRepository(poolProvider);
    const hostPortalRepo = new PostgresHostPortalRepository(poolProvider);
    const adminConsoleRepo = new PostgresAdminConsoleRepository(poolProvider);
    const scheduledJobsRepo = new PostgresScheduledJobsRepository(poolProvider);

    const deviceCrypto: DeviceCryptoPort = {
      verifySessionToken: (token) => verifyDeviceSession(token ?? undefined),
      mintSessionToken: mintDeviceSession,
      verifySignature: (jwk, message, sig) =>
        verifyDeviceSignature(jwk as unknown as JsonWebKey, message, sig),
    };

    const runtimeEnv = resolveDropNoteRuntimeEnv();
    const enc = getSettingsEncryptionKeys();
    _services = createBackendServices({
      realtime,
      pushChannels: [webPushChannel],
      noteRepo,
      chatRepo,
      identityRepo,
      contactRepo,
      profileRepo,
      presenceRepo,
      radarRepo,
      safetyRepo,
      spaceFeedRepo,
      airNotesRepo,
      hostPortalRepo,
      adminConsoleRepo,
      scheduledJobsRepo,
      emailTemplatesRepo: getEmailTemplatesRepository(),
      emailSettingsRepo: getEmailSettingsRepository(),
      emailEnvFallback: getEmailEnvFallback(),
      settingsEncryptionKeys: enc.keys,
      settingsEncryptionKeyConfigured: enc.configured,
      isProduction: runtimeEnv.isProduction,
      deviceCrypto,
      doodleMatcher: new WorkerPoolDoodleMatcher(),
      doodleCacheTtlMs: 5_000,
      objectStorage: getObjectStorage(),
      emailSender: getEmailSender(),
      appUrl: process.env.BETTER_AUTH_URL || process.env.NUXT_PUBLIC_APP_URL || "https://dropnote.ch",
      adminEmails: runtimeEnv.adminEmails,
      emailHmacPepper:
        process.env.EMAIL_HMAC_PEPPER ||
        process.env.BETTER_AUTH_SECRET ||
        process.env.AUTH_SECRET ||
        "dropnote-dev-only-email-hmac-pepper",
      unsubscribeSecret:
        process.env.EMAIL_HMAC_PEPPER ||
        process.env.BETTER_AUTH_SECRET ||
        process.env.AUTH_SECRET ||
        "dropnote-dev-unsub-secret",
      chatRetention: runtimeEnv.chatRetention,
      onBackgroundCleanup: () => {
        void maybeRunScheduledCleanup().catch(() => {});
      },
    });
  }
  return _services;
}

export function handleDomainError(err: unknown, event?: H3Event): never {
  if (err instanceof DomainError) {
    if (event && err.details?.clearCookie === true) {
      clearDeviceCookie(event);
    }
    throw createError({
      statusCode: ERROR_STATUS_MAP[err.code] ?? 500,
      statusMessage: err.message,
      data: err.details,
    });
  }
  if (isDatabaseUnavailableError(err)) {
    throw createError({
      statusCode: 503,
      statusMessage: "Service temporarily unavailable. Please try again in a moment.",
    });
  }
  throw err;
}
