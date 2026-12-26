/**
 * Central client cache & polling TTL configuration (milliseconds).
 * Edit values here to tune freshness windows and foreground refresh cadence
 * across Chats, AirNotes, Radar, Spaces, and Profile.
 */

// Chats & Notifications (kept at 5s)
export const TTL_CHAT_LIST_STALE_MS = 5_000;
export const TTL_CONTACT_REQUESTS_STALE_MS = 5_000;

// AirNotes
export const TTL_AIRNOTES_NEARBY_MS = 60_000;
export const TTL_AIRNOTES_MINE_MS = 60_000;
export const TTL_AIRNOTES_COMMENTS_MS = 45_000;

// Radar
export const TTL_RADAR_PEERS_STALE_MS = 30_000;
export const TTL_RADAR_FOREGROUND_POLL_MS = 60_000;
export const TTL_RADAR_CHECKIN_HEARTBEAT_MS = 90_000;

// Spaces & Space Feed
export const TTL_SPACES_SNAPSHOT_MS = 60_000;
export const TTL_SPACES_NEARBY_MAP_MS = 60_000;
export const TTL_SPACE_FEED_POSTS_MS = 45_000;
export const TTL_SPACE_FEED_COMMENTS_MS = 45_000;

// Profile & Personal Contact QR
export const TTL_PROFILE_GET_MS = 60_000;
export const TTL_CONTACT_MY_CODE_MS = 5 * 60_000;
