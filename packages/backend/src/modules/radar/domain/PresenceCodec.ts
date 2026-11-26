import {
  avatarConfigSchema,
  DEFAULT_MAX_AGE,
  DEFAULT_MIN_AGE,
  DEFAULT_RADAR_RADIUS_KM,
  DM_ALLOWANCE,
  DM_REFUND_MS,
  HI_ALLOWANCE,
  HI_REFUND_MS,
  MAX_RADAR_RADIUS_KM,
  roundCoarseCoord,
  type AvatarConfigDto,
  type GenderOptionDto,
  type RadarBalanceDto,
} from "@dropnote/contracts";

export interface HiLogEntry {
  toDeviceId: string;
  toUserId?: string;
  at: number;
}

export interface DmLogEntry {
  toDeviceId: string;
  toUserId?: string;
  requestId: string;
  at: number;
}

export interface DmNoteEntry {
  note: string;
  at: number;
  spaceName?: string;
}

export interface DevicePresenceMeta {
  mb_p: 1;
  caption?: string;
  anonymity?: number;
  avatarSeed?: string;
  avatarConfig?: AvatarConfigDto;
  displayHint?: string;
  lat?: number;
  lng?: number;
  locationLabel?: string;
  radiusKm?: number;
  filterGenders?: GenderOptionDto[];
  filterMinAge?: number;
  filterMaxAge?: number;
  joinedSpaceIds?: string[];
  activeSpaceIds?: string[];
  hiTo?: string[];
  hiLog?: HiLogEntry[];
  dmLog?: DmLogEntry[];
  dmNotes?: Record<string, DmNoteEntry>;
}

const VALID_GENDERS = new Set<GenderOptionDto>(["woman", "man", "nonbinary", "other"]);
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function clampNumber(val: unknown, min: number, max: number): number | undefined {
  if (typeof val !== "number" || !Number.isFinite(val)) return undefined;
  return Math.max(min, Math.min(max, val));
}

function sanitizeSpaceIdList(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return Array.from(
    new Set(
      raw
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.trim())
        .filter((x) => x.length > 0 && x.length <= 64 && /^[a-z0-9_-]+$/i.test(x)),
    ),
  ).slice(0, 30);
}

function sanitizeAvatarConfig(raw: unknown): AvatarConfigDto | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const parsed = avatarConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

export function parseDevicePresence(raw: string | null | undefined): DevicePresenceMeta {
  if (!raw) return { mb_p: 1 };
  try {
    const parsed = JSON.parse(raw) as Partial<DevicePresenceMeta>;
    if (parsed && typeof parsed === "object" && parsed.mb_p === 1) {
      const lat = clampNumber(parsed.lat, -90, 90);
      const lng = clampNumber(parsed.lng, -180, 180);
      const radiusKm = clampNumber(parsed.radiusKm, 1, MAX_RADAR_RADIUS_KM);
      const filterMinAge = clampNumber(parsed.filterMinAge, DEFAULT_MIN_AGE, DEFAULT_MAX_AGE);
      const filterMaxAge = clampNumber(parsed.filterMaxAge, DEFAULT_MIN_AGE, DEFAULT_MAX_AGE);
      const filterGenders = Array.isArray(parsed.filterGenders)
        ? parsed.filterGenders.filter(
            (g): g is GenderOptionDto =>
              typeof g === "string" && VALID_GENDERS.has(g as GenderOptionDto),
          )
        : undefined;

      const hiLog = Array.isArray(parsed.hiLog)
        ? parsed.hiLog
            .filter(
              (x): x is HiLogEntry =>
                Boolean(x) &&
                typeof x === "object" &&
                typeof x.toDeviceId === "string" &&
                typeof x.at === "number" &&
                Number.isFinite(x.at),
            )
            .slice(-40)
        : [];

      const dmLog = Array.isArray(parsed.dmLog)
        ? parsed.dmLog
            .filter(
              (x): x is DmLogEntry =>
                Boolean(x) &&
                typeof x === "object" &&
                typeof x.toDeviceId === "string" &&
                typeof x.requestId === "string" &&
                typeof x.at === "number" &&
                Number.isFinite(x.at),
            )
            .slice(-20)
        : [];

      const dmNotes: Record<string, DmNoteEntry> = {};
      if (parsed.dmNotes && typeof parsed.dmNotes === "object") {
        const entries = Object.entries(parsed.dmNotes)
          .filter(
            ([, v]) =>
              Boolean(v) &&
              typeof v === "object" &&
              typeof (v as DmNoteEntry).note === "string" &&
              typeof (v as DmNoteEntry).at === "number",
          )
          .slice(-20);
        for (const [k, v] of entries) {
          const entry = v as DmNoteEntry;
          dmNotes[k] = {
            note: entry.note.slice(0, 240),
            at: entry.at,
            ...(typeof entry.spaceName === "string"
              ? { spaceName: entry.spaceName.slice(0, 48) }
              : {}),
          };
        }
      }

      return {
        mb_p: 1,
        caption: typeof parsed.caption === "string" ? parsed.caption.slice(0, 60) : undefined,
        anonymity: clampNumber(parsed.anonymity, 0, 1),
        avatarSeed:
          typeof parsed.avatarSeed === "string" ? parsed.avatarSeed.slice(0, 64) : undefined,
        avatarConfig: sanitizeAvatarConfig(parsed.avatarConfig),
        displayHint:
          typeof parsed.displayHint === "string" ? parsed.displayHint.slice(0, 32) : undefined,
        lat: lat !== undefined && lng !== undefined ? roundCoarseCoord(lat) : undefined,
        lng: lat !== undefined && lng !== undefined ? roundCoarseCoord(lng) : undefined,
        locationLabel:
          typeof parsed.locationLabel === "string" && parsed.locationLabel.trim().length > 0
            ? parsed.locationLabel.trim().slice(0, 60)
            : undefined,
        radiusKm: radiusKm !== undefined ? Math.round(radiusKm) : undefined,
        filterGenders: filterGenders && filterGenders.length > 0 ? filterGenders : undefined,
        filterMinAge: filterMinAge !== undefined ? Math.round(filterMinAge) : undefined,
        filterMaxAge: filterMaxAge !== undefined ? Math.round(filterMaxAge) : undefined,
        joinedSpaceIds: sanitizeSpaceIdList(parsed.joinedSpaceIds),
        activeSpaceIds: sanitizeSpaceIdList(parsed.activeSpaceIds),
        hiTo: Array.isArray(parsed.hiTo)
          ? parsed.hiTo.filter((x): x is string => typeof x === "string").slice(-50)
          : [],
        hiLog,
        dmLog,
        dmNotes,
      };
    }
  } catch {
    // Plain device label string
  }
  return { mb_p: 1 };
}

export function serializeDevicePresence(meta: DevicePresenceMeta, now = Date.now()): string {
  const recentHiLog = (meta.hiLog ?? []).filter((e) => now - e.at < HI_REFUND_MS * 2).slice(-40);
  const recentDmLog = (meta.dmLog ?? []).filter((e) => now - e.at < DM_REFUND_MS * 2).slice(-20);
  const prunedDmNotes: Record<string, DmNoteEntry> = {};
  if (meta.dmNotes) {
    const sorted = Object.entries(meta.dmNotes)
      .filter(([, v]) => now - v.at < THIRTY_DAYS_MS)
      .sort((a, b) => a[1].at - b[1].at)
      .slice(-20);
    for (const [k, v] of sorted) {
      prunedDmNotes[k] = {
        note: v.note.slice(0, 240),
        at: v.at,
        ...(v.spaceName ? { spaceName: v.spaceName.slice(0, 48) } : {}),
      };
    }
  }

  const hasCoords = typeof meta.lat === "number" && typeof meta.lng === "number";

  return JSON.stringify({
    mb_p: 1,
    ...(meta.caption !== undefined ? { caption: meta.caption.slice(0, 60) } : {}),
    ...(meta.anonymity !== undefined
      ? { anonymity: Math.max(0, Math.min(1, meta.anonymity)) }
      : {}),
    ...(meta.avatarSeed ? { avatarSeed: meta.avatarSeed.slice(0, 64) } : {}),
    ...(meta.avatarConfig ? { avatarConfig: meta.avatarConfig } : {}),
    ...(meta.displayHint ? { displayHint: meta.displayHint.slice(0, 32) } : {}),
    ...(hasCoords ? { lat: roundCoarseCoord(meta.lat!), lng: roundCoarseCoord(meta.lng!) } : {}),
    ...(meta.locationLabel ? { locationLabel: meta.locationLabel.trim().slice(0, 60) } : {}),
    ...(meta.radiusKm !== undefined
      ? { radiusKm: Math.max(1, Math.min(MAX_RADAR_RADIUS_KM, Math.round(meta.radiusKm))) }
      : {}),
    ...(meta.filterGenders && meta.filterGenders.length > 0
      ? { filterGenders: meta.filterGenders }
      : {}),
    ...(meta.filterMinAge !== undefined ? { filterMinAge: Math.round(meta.filterMinAge) } : {}),
    ...(meta.filterMaxAge !== undefined ? { filterMaxAge: Math.round(meta.filterMaxAge) } : {}),
    ...(meta.joinedSpaceIds !== undefined
      ? { joinedSpaceIds: sanitizeSpaceIdList(meta.joinedSpaceIds) ?? [] }
      : {}),
    ...(meta.activeSpaceIds !== undefined
      ? { activeSpaceIds: sanitizeSpaceIdList(meta.activeSpaceIds) ?? [] }
      : {}),
    ...(meta.hiTo && meta.hiTo.length > 0 ? { hiTo: meta.hiTo.slice(-50) } : {}),
    ...(recentHiLog.length > 0 ? { hiLog: recentHiLog } : {}),
    ...(recentDmLog.length > 0 ? { dmLog: recentDmLog } : {}),
    ...(Object.keys(prunedDmNotes).length > 0 ? { dmNotes: prunedDmNotes } : {}),
  });
}

/** Haversine distance in kilometers, rounded to 0.1 km. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function defaultRadiusKm(meta?: DevicePresenceMeta | null): number {
  return meta?.radiusKm ?? DEFAULT_RADAR_RADIUS_KM;
}

export function spaceSlug(name: string, randomSuffix: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  return `${base || "space"}-${randomSuffix}`;
}

export function computeAccountBalancesFromDevices(
  devices: Array<{ presence: DevicePresenceMeta }>,
  activeMatchCount: number,
  now = Date.now(),
): {
  balance: RadarBalanceDto;
  activeHiTargetDevices: Set<string>;
  activeHiTargetUsers: Set<string>;
  activeDmTargetDevices: Set<string>;
  activeDmTargetUsers: Set<string>;
  latestMeta: DevicePresenceMeta;
} {
  const hiByTarget = new Map<string, number>();
  const dmByRequest = new Map<string, number>();
  const activeHiTargetDevices = new Set<string>();
  const activeHiTargetUsers = new Set<string>();
  const activeDmTargetDevices = new Set<string>();
  const activeDmTargetUsers = new Set<string>();

  let latestMeta: DevicePresenceMeta = { mb_p: 1 };

  for (let i = 0; i < devices.length; i++) {
    const meta = devices[i]!.presence;
    if (i === 0) {
      latestMeta = meta;
    } else {
      if (latestMeta.lat === undefined && meta.lat !== undefined && meta.lng !== undefined) {
        latestMeta = {
          ...latestMeta,
          lat: meta.lat,
          lng: meta.lng,
          locationLabel: meta.locationLabel,
          radiusKm: latestMeta.radiusKm ?? meta.radiusKm,
        };
      }
      if (!latestMeta.avatarConfig && meta.avatarConfig) {
        latestMeta = { ...latestMeta, avatarConfig: meta.avatarConfig };
      }
      if (latestMeta.anonymity === undefined && meta.anonymity !== undefined) {
        latestMeta = { ...latestMeta, anonymity: meta.anonymity };
      }
    }

    for (const entry of meta.hiLog ?? []) {
      if (now - entry.at >= HI_REFUND_MS) continue;
      const key = entry.toUserId || entry.toDeviceId;
      const prev = hiByTarget.get(key);
      if (prev === undefined || entry.at < prev) {
        hiByTarget.set(key, entry.at);
      }
      activeHiTargetDevices.add(entry.toDeviceId);
      if (entry.toUserId) activeHiTargetUsers.add(entry.toUserId);
    }

    for (const entry of meta.dmLog ?? []) {
      if (now - entry.at >= DM_REFUND_MS) continue;
      const prev = dmByRequest.get(entry.requestId);
      if (prev === undefined || entry.at < prev) {
        dmByRequest.set(entry.requestId, entry.at);
      }
      activeDmTargetDevices.add(entry.toDeviceId);
      if (entry.toUserId) activeDmTargetUsers.add(entry.toUserId);
    }
  }

  const hiTimes = Array.from(hiByTarget.values());
  const dmTimes = Array.from(dmByRequest.values());

  return {
    balance: {
      hiRemaining: Math.max(0, HI_ALLOWANCE - hiTimes.length),
      hiTotal: HI_ALLOWANCE,
      nextHiRefundAt: hiTimes.length > 0 ? Math.min(...hiTimes) + HI_REFUND_MS : null,
      dmRemaining: Math.max(0, DM_ALLOWANCE - dmTimes.length),
      dmTotal: DM_ALLOWANCE,
      nextDmRefundAt: dmTimes.length > 0 ? Math.min(...dmTimes) + DM_REFUND_MS : null,
      activeMatchCount,
    },
    activeHiTargetDevices,
    activeHiTargetUsers,
    activeDmTargetDevices,
    activeDmTargetUsers,
    latestMeta,
  };
}
