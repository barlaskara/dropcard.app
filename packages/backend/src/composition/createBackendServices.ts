import type { ChatRetentionConfig } from "@dropnote/contracts";
import type { EmailSenderPort } from "../kernel/email";
import type { ObjectStoragePort } from "../kernel/storage";
import { ChatService, InMemoryChatRepository, type ChatRepository } from "../modules/chats";
import {
  ContactService,
  InMemoryContactRepository,
  type ContactRepository,
} from "../modules/contacts";
import {
  IdentityService,
  InMemoryDeviceCryptoAdapter,
  InMemoryIdentityRepository,
  type DeviceCryptoPort,
  type IdentityRepository,
} from "../modules/identity";
import { LocationService, OsmGeocoderAdapter, type GeocoderPort } from "../modules/location";
import {
  InMemoryNoteRepository,
  NoteService,
  type DoodleMatcherPort,
  type NoteRepository,
} from "../modules/notes";
import {
  InMemoryRealtimeAdapter,
  NotificationService,
  type PushChannelPort,
  type RealtimePort,
} from "../modules/notifications";
import {
  InMemoryProfileRepository,
  ProfileService,
  type ProfileRepository,
} from "../modules/profile";
import {
  InMemoryPresenceRepository,
  InMemoryRadarRepository,
  RadarService,
  type PresenceRepository,
  type RadarRepository,
} from "../modules/radar";
import {
  InMemorySafetyRepository,
  SafetyService,
  type SafetyRepository,
} from "../modules/safety";
import {
  AirNotesService,
  InMemoryAirNotesRepository,
  type AirNotesRepository,
} from "../modules/airnotes";
import {
  AdminConsoleService,
  DEFAULT_SAFETY_APPEAL_EMAIL,
  InMemoryAdminConsoleRepository,
  InMemoryEmailSettingsRepository,
  InMemoryEmailTemplatesRepository,
  InMemoryScheduledJobsRepository,
  ScheduledJobsService,
  resolveEffectiveEmailSettings,
  type AdminConsoleRepository,
  type EffectiveEmailEnvConfig,
  type EmailSettingsRepository,
  type EmailTemplatesRepository,
  type ScheduledJobsRepository,
} from "../modules/admin-console";
import {
  HostPortalService,
  InMemoryHostPortalRepository,
  type HostPortalRepository,
} from "../modules/host-portal";
import {
  InMemorySpaceFeedRepository,
  SpaceFeedService,
  type SpaceFeedRepository,
} from "../modules/space-feed";

export interface BackendDependencies {
  geocoder?: GeocoderPort;
  realtime?: RealtimePort;
  pushChannels?: PushChannelPort[];
  noteRepo?: NoteRepository;
  chatRepo?: ChatRepository;
  identityRepo?: IdentityRepository;
  contactRepo?: ContactRepository;
  profileRepo?: ProfileRepository;
  presenceRepo?: PresenceRepository;
  radarRepo?: RadarRepository;
  safetyRepo?: SafetyRepository;
  spaceFeedRepo?: SpaceFeedRepository;
  airNotesRepo?: AirNotesRepository;
  hostPortalRepo?: HostPortalRepository;
  adminConsoleRepo?: AdminConsoleRepository;
  scheduledJobsRepo?: ScheduledJobsRepository;
  emailTemplatesRepo?: EmailTemplatesRepository;
  emailSettingsRepo?: EmailSettingsRepository;
  emailEnvFallback?: EffectiveEmailEnvConfig;
  settingsEncryptionKeys?: readonly Buffer[];
  settingsEncryptionKeyConfigured?: boolean;
  isProduction?: boolean;
  deviceCrypto?: DeviceCryptoPort;
  doodleMatcher?: DoodleMatcherPort;
  doodleCacheTtlMs?: number;
  objectStorage?: ObjectStoragePort;
  emailSender?: EmailSenderPort;
  appUrl?: string;
  adminEmails?: readonly string[];
  emailHmacPepper?: string;
  unsubscribeSecret?: string;
  chatRetention?: ChatRetentionConfig;
  onBackgroundCleanup?: () => void;
}

export interface BackendServices {
  location: LocationService;
  notifications: NotificationService;
  safety: SafetyService;
  notes: NoteService;
  chats: ChatService;
  identity: IdentityService;
  contacts: ContactService;
  profile: ProfileService;
  radar: RadarService;
  spaceFeed: SpaceFeedService;
  airNotes: AirNotesService;
  hostPortal: HostPortalService;
  adminConsole: AdminConsoleService;
  scheduledJobs: ScheduledJobsService;
}

export function createBackendServices(deps: BackendDependencies = {}): BackendServices {
  const geocoder = deps.geocoder ?? new OsmGeocoderAdapter();
  const realtime = deps.realtime ?? new InMemoryRealtimeAdapter();
  const notifications = new NotificationService({
    realtime,
    pushChannels: deps.pushChannels ?? [],
  });
  const noteRepo = deps.noteRepo ?? new InMemoryNoteRepository();
  const chatRepo = deps.chatRepo ?? new InMemoryChatRepository();
  const identityRepo = deps.identityRepo ?? new InMemoryIdentityRepository();
  const contactRepo = deps.contactRepo ?? new InMemoryContactRepository();
  const profileRepo = deps.profileRepo ?? new InMemoryProfileRepository();
  const presenceRepo = deps.presenceRepo ?? new InMemoryPresenceRepository();
  const radarRepo = deps.radarRepo ?? new InMemoryRadarRepository();
  const safetyRepo = deps.safetyRepo ?? new InMemorySafetyRepository();
  const spaceFeedRepo = deps.spaceFeedRepo ?? new InMemorySpaceFeedRepository();
  const airNotesRepo = deps.airNotesRepo ?? new InMemoryAirNotesRepository();
  const hostPortalRepo = deps.hostPortalRepo ?? new InMemoryHostPortalRepository();
  const adminConsoleRepo = deps.adminConsoleRepo ?? new InMemoryAdminConsoleRepository();
  const scheduledJobsRepo = deps.scheduledJobsRepo ?? new InMemoryScheduledJobsRepository();
  const emailTemplatesRepo = deps.emailTemplatesRepo ?? new InMemoryEmailTemplatesRepository();
  const emailSettingsRepo = deps.emailSettingsRepo ?? new InMemoryEmailSettingsRepository();
  const emailEnvFallback = deps.emailEnvFallback ?? {};
  const settingsEncryptionKeys = deps.settingsEncryptionKeys ?? [];
  const settingsEncryptionKeyConfigured = Boolean(deps.settingsEncryptionKeyConfigured);
  const deviceCrypto = deps.deviceCrypto ?? new InMemoryDeviceCryptoAdapter();

  const getSafetyAppealEmail = async (): Promise<string> => {
    try {
      const rows = await emailSettingsRepo.listAll();
      return resolveEffectiveEmailSettings({
        rows,
        envFallback: emailEnvFallback,
        decryptKeys: settingsEncryptionKeys,
        encryptionKeyConfigured: settingsEncryptionKeyConfigured,
      }).config.safetyAppealEmail;
    } catch {
      return emailEnvFallback.safetyAppealEmail?.trim() || DEFAULT_SAFETY_APPEAL_EMAIL;
    }
  };

  const safety = new SafetyService({
    repo: safetyRepo,
    emailSender: deps.emailSender,
    emailTemplateStore: emailTemplatesRepo,
    getSafetyAppealEmail,
    appUrl: deps.appUrl,
  });

  const spaceFeed = new SpaceFeedService({
    repo: spaceFeedRepo,
    safety,
  });

  const airNotes = new AirNotesService({
    repo: airNotesRepo,
    safety,
  });

  const hostPortal = new HostPortalService({
    repo: hostPortalRepo,
    spaceFeedRepo,
  });

  const adminConsole = new AdminConsoleService({
    repo: adminConsoleRepo,
    spaceFeedRepo,
    airNotesRepo,
    emailSender: deps.emailSender,
    emailTemplatesRepo,
    emailSettingsRepo,
    emailEnvFallback,
    settingsEncryptionKeys,
    settingsEncryptionKeyConfigured,
    isProduction: deps.isProduction,
    getSafetyAppealEmail,
    appUrl: deps.appUrl,
    adminEmails: deps.adminEmails,
    emailHmacPepper: deps.emailHmacPepper,
    unsubscribeSecret: deps.unsubscribeSecret,
  });

  const scheduledJobs = new ScheduledJobsService({
    repo: scheduledJobsRepo,
    adminConsoleRepo,
    emailSender: deps.emailSender,
    emailTemplateStore: emailTemplatesRepo,
    appUrl: deps.appUrl,
    unsubscribeSecret: deps.unsubscribeSecret,
    chatRetention: deps.chatRetention,
  });

  return {
    location: new LocationService(geocoder),
    notifications,
    safety,
    notes: new NoteService({
      repo: noteRepo,
      notifications,
      safety,
      matcher: deps.doodleMatcher,
      doodleCacheTtlMs: deps.doodleCacheTtlMs,
      retention: deps.chatRetention,
      onBackgroundCleanup: deps.onBackgroundCleanup,
    }),
    chats: new ChatService({
      repo: chatRepo,
      notifications,
      safety,
      retention: deps.chatRetention,
      onBackgroundCleanup: deps.onBackgroundCleanup,
    }),
    identity: new IdentityService({
      repo: identityRepo,
      crypto: deviceCrypto,
      notifications,
      emailSender: deps.emailSender,
      emailTemplateStore: emailTemplatesRepo,
      appUrl: deps.appUrl,
      onBackgroundCleanup: deps.onBackgroundCleanup,
    }),
    contacts: new ContactService({
      repo: contactRepo,
      notifications,
      safety,
      retention: deps.chatRetention,
    }),
    profile: new ProfileService({
      repo: profileRepo,
      objectStorage: deps.objectStorage,
    }),
    radar: new RadarService({
      presence: presenceRepo,
      radar: radarRepo,
      notifications,
      safety,
      onBackgroundCleanup: deps.onBackgroundCleanup,
      clearSpacePosts: (spaceId) => spaceFeed.clearSpacePosts(spaceId),
    }),
    spaceFeed,
    airNotes,
    hostPortal,
    adminConsole,
    scheduledJobs,
  };
}
