export { computeEmailHmac } from "./domain/EmailHmac";
export {
  createDropNoteAuth,
  type DropNoteAuth,
  type DropNoteAuthConfig,
} from "./infra/createDropNoteAuth";
export { IdentityService, type IdentityServiceDeps } from "./application/IdentityService";
export type {
  DeletedChatTarget,
  DeviceCryptoPort,
  IdentityRepository,
} from "./ports/IdentityPorts";
export {
  SupabaseIdentityRepository,
  type SupabaseIdentityRepositoryDeps,
} from "./infra/SupabaseIdentityRepository";
export {
  InMemoryDeviceCryptoAdapter,
  InMemoryIdentityRepository,
} from "./infra/InMemoryIdentityRepository";
export {
  MAX_ACTIVE_DEVICES_PER_USER,
  STALE_DEVICE_AGE_MS,
  evaluateDeviceAccess,
  selectDevicesToRetire,
  type DeviceChallengeRecord,
  type DeviceRecord,
} from "./domain/IdentityPolicy";
