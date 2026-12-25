export {
  DEVICE_ABUSE_BLOCK_HOURS,
  IP_STRIKE_WINDOW_MINUTES,
  IP_COOLDOWN_THRESHOLD,
  IP_COOLDOWN_MINUTES,
  extractDeviceCookie,
  extractClientIp,
  buildAbuseIdentifiers,
  checkCallerAbuseStatus,
  recordDisposableEmailAttempt,
  buildNormalizedAdminEmailSet,
  evaluateAuthEmail,
  type AbuseQueryExecutor,
  type AbuseIdentifiers,
  type CallerAbuseStatus,
  type AuthEmailEvaluationResult,
} from "./domain/AuthAbusePolicy";
export { computeEmailHmac } from "./domain/EmailHmac";
export {
  hasConsoleRole,
  resolveEffectiveConsoleRole,
  type ResolveConsoleRoleInput,
} from "./domain/consoleRolePolicy";
export {
  buildDefaultPasskeyNickname,
  detectClientDeviceAndBrowser,
  resolvePasskeyAuthenticatorName,
  validatePasskeyNickname,
  type BuildPasskeyNicknameInput,
} from "./domain/passkeyLabel";
export {
  createDropNoteAuth,
  type DropNoteAuth,
  type DropNoteAuthConfig,
} from "./infra/createDropNoteAuth";
export {
  createHostPortalAuth,
  type DropNoteHostAuth,
  type HostPortalAuthConfig,
} from "./infra/createHostPortalAuth";
export {
  createConsoleAdminAuth,
  type DropNoteConsoleAuth,
  type ConsoleAdminAuthConfig,
} from "./infra/createConsoleAdminAuth";
export { IdentityService, type IdentityServiceDeps } from "./application/IdentityService";
export type {
  DeletedChatTarget,
  DeviceCryptoPort,
  IdentityRepository,
} from "./ports/IdentityPorts";
export {
  PostgresIdentityRepository,
  type PostgresIdentityRepositoryDeps,
} from "./infra/PostgresIdentityRepository";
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
