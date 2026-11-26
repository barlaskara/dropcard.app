import { ChatService, InMemoryChatRepository, type ChatRepository } from "../modules/chats";
import {
  IdentityService,
  InMemoryDeviceCryptoAdapter,
  InMemoryIdentityRepository,
  type DeviceCryptoPort,
  type IdentityRepository,
} from "../modules/identity";
import { LocationService, OsmGeocoderAdapter, type GeocoderPort } from "../modules/location";
import { InMemoryNoteRepository, NoteService, type NoteRepository } from "../modules/notes";
import {
  InMemoryRealtimeAdapter,
  NotificationService,
  type PushChannelPort,
  type RealtimePort,
} from "../modules/notifications";

export interface BackendDependencies {
  geocoder?: GeocoderPort;
  realtime?: RealtimePort;
  pushChannels?: PushChannelPort[];
  noteRepo?: NoteRepository;
  chatRepo?: ChatRepository;
  identityRepo?: IdentityRepository;
  deviceCrypto?: DeviceCryptoPort;
  onBackgroundCleanup?: () => void;
}

export interface BackendServices {
  location: LocationService;
  notifications: NotificationService;
  notes: NoteService;
  chats: ChatService;
  identity: IdentityService;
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
  const deviceCrypto = deps.deviceCrypto ?? new InMemoryDeviceCryptoAdapter();

  return {
    location: new LocationService(geocoder),
    notifications,
    notes: new NoteService({
      repo: noteRepo,
      notifications,
      onBackgroundCleanup: deps.onBackgroundCleanup,
    }),
    chats: new ChatService({
      repo: chatRepo,
      notifications,
      onBackgroundCleanup: deps.onBackgroundCleanup,
    }),
    identity: new IdentityService({
      repo: identityRepo,
      crypto: deviceCrypto,
      notifications,
      onBackgroundCleanup: deps.onBackgroundCleanup,
    }),
  };
}
