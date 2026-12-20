import { createError, type H3Event } from "h3";
import {
  DomainError,
  PostgresAdminConsoleRepository,
  PostgresAirNotesRepository,
  PostgresHostPortalRepository,
  PostgresSafetyRepository,
  PostgresSpaceFeedRepository,
  SupabaseChatRepository,
  SupabaseContactRepository,
  SupabaseIdentityRepository,
  SupabaseNoteRepository,
  SupabasePresenceRepository,
  SupabaseProfileRepository,
  SupabaseRadarRepository,
  createBackendServices,
  type BackendServices,
  type DeviceCryptoPort,
  type DomainErrorCode,
  type PushChannelPort,
  type RealtimePort,
} from "@dropnote/backend";
import { getDbPool, hasConfiguredDatabase } from "./db";
import { getEmailSender } from "./email";
import { resolveDropNoteRuntimeEnv } from "./runtime-env";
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

function hasConfiguredSupabaseAdmin(): boolean {
  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.NUXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Boolean(
    supabaseUrl &&
      !supabaseUrl.includes("placeholder") &&
      serviceRoleKey &&
      !serviceRoleKey.includes("placeholder"),
  );
}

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

    const noteRepo = new SupabaseNoteRepository({
      supabase: supabaseAdmin,
      cleanupExpiredNote: async (noteId) => {
        await cleanupQrNote(noteId, { pruneExpiredDevices: true });
      },
      cleanupExpiredChat,
    });

    const chatRepo = new SupabaseChatRepository({
      supabase: supabaseAdmin,
      cleanupExpiredChat,
    });

    const identityRepo = new SupabaseIdentityRepository({
      supabase: supabaseAdmin,
      cleanupPoolArtifacts: async (spaceId, shortId) => {
        await cleanupPoolArtifacts(spaceId, shortId);
      },
      migrateDevicesIntoTarget,
      reconcileContactQrsForUser,
      hasConfiguredAdmin: hasConfiguredSupabaseAdmin,
      deletePortableUser: async (userId) => {
        if (!hasConfiguredDatabase()) return { email: null };
        const res = await getDbPool().query(
          `DELETE FROM public.users WHERE id = $1 RETURNING email`,
          [userId],
        );
        const row = res.rows[0] as { email?: string | null } | undefined;
        return { email: row?.email ?? null };
      },
    });

    const contactRepo = new SupabaseContactRepository({
      supabase: supabaseAdmin,
      findContactChat,
      acceptRequest,
      parseDevicePresence,
      cleanupExpiredNote: async (noteId) => {
        await cleanupQrNote(noteId, { pruneExpiredDevices: true });
      },
      cleanupChat: cleanupExpiredChat,
      pruneDmNotesForDeletedRequests,
    });

    const profileRepo = new SupabaseProfileRepository({
      supabase: supabaseAdmin,
      computeAccountBalances,
      parseDevicePresence,
      serializeDevicePresence,
    });

    const presenceRepo = new SupabasePresenceRepository({
      supabase: supabaseAdmin,
    });

    const radarRepo = new SupabaseRadarRepository({
      supabase: supabaseAdmin,
      getPool: hasConfiguredDatabase() ? () => getDbPool() : undefined,
      cleanupPoolArtifacts,
      acceptRequest,
    });

    const safetyRepo = hasConfiguredDatabase()
      ? new PostgresSafetyRepository(() => getDbPool())
      : undefined;

    const spaceFeedRepo = hasConfiguredDatabase()
      ? new PostgresSpaceFeedRepository(() => getDbPool())
      : undefined;

    const airNotesRepo = hasConfiguredDatabase()
      ? new PostgresAirNotesRepository(() => getDbPool())
      : undefined;

    const hostPortalRepo = hasConfiguredDatabase()
      ? new PostgresHostPortalRepository(() => getDbPool())
      : undefined;

    const adminConsoleRepo = hasConfiguredDatabase()
      ? new PostgresAdminConsoleRepository(() => getDbPool())
      : undefined;

    const deviceCrypto: DeviceCryptoPort = {
      verifySessionToken: (token) => verifyDeviceSession(token ?? undefined),
      mintSessionToken: mintDeviceSession,
      verifySignature: (jwk, message, sig) =>
        verifyDeviceSignature(jwk as unknown as JsonWebKey, message, sig),
    };

    const configured = hasConfiguredSupabaseAdmin();
    if (!configured) {
      console.error("[dropnote] Supabase admin credentials are not configured.");
      throw createError({
        statusCode: 503,
        statusMessage: "Service is temporarily unavailable.",
      });
    }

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
      deviceCrypto,
      emailSender: getEmailSender(),
      appUrl: process.env.BETTER_AUTH_URL || process.env.NUXT_PUBLIC_APP_URL || "https://dropnote.ch",
      chatRetention: resolveDropNoteRuntimeEnv().chatRetention,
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
  throw err;
}
