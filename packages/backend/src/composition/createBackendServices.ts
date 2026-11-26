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
  onBackgroundCleanup?: () => void;
}

export interface BackendServices {
  location: LocationService;
  notifications: NotificationService;
  notes: NoteService;
}

export function createBackendServices(deps: BackendDependencies = {}): BackendServices {
  const geocoder = deps.geocoder ?? new OsmGeocoderAdapter();
  const realtime = deps.realtime ?? new InMemoryRealtimeAdapter();
  const notifications = new NotificationService({
    realtime,
    pushChannels: deps.pushChannels ?? [],
  });
  const noteRepo = deps.noteRepo ?? new InMemoryNoteRepository();

  return {
    location: new LocationService(geocoder),
    notifications,
    notes: new NoteService({
      repo: noteRepo,
      notifications,
      onBackgroundCleanup: deps.onBackgroundCleanup,
    }),
  };
}
