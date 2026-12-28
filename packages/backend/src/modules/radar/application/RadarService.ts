import {
  DEFAULT_CHECKIN_TTL_MINUTES,
  DEFAULT_MAX_AGE,
  DEFAULT_MIN_AGE,
  DM_REFUND_MS,
  LINK_NOT_ALLOWED_CODE,
  roundCoarseCoord,
  validateTextNoLinks,
  WAVE_ALLOWANCE,
  WAVE_REFUND_MS,
  type GenderOptionDto,
  type NearbySpacePinDto,
  type NearbySpacesInput,
  type NearbySpacesOutput,
  type RadarPeerDto,
  type RadarPoolSummaryDto,
  type SpaceCheckinInput,
  type SpaceCheckinOutput,
  type SpaceCheckinStatusDto,
  type SpaceCheckoutInput,
  type SpaceCheckoutOutput,
  type SpaceClearInput,
  type SpaceClearOutput,
  type SpaceCreateInput,
  type SpaceCreateOutput,
  type SpaceDeleteInput,
  type SpaceDeleteOutput,
  type SpaceDmInput,
  type SpaceDmOutput,
  type SpaceLookupInput,
  type SpaceLookupOutput,
  type SpaceOfferDeleteInput,
  type SpaceOfferDeleteOutput,
  type SpaceOfferInput,
  type SpaceOfferOutput,
  type SpaceOffersListInput,
  type SpaceOffersListOutput,
  type SpaceOfferUpsertInput,
  type SpaceOfferUpsertOutput,
  type SpacePeersInput,
  type SpacePeersOutput,
  type SpaceRedeemInput,
  type SpaceRedeemOutput,
  type SpaceSettingsUpdateInput,
  type SpaceSettingsUpdateOutput,
  type SpaceSnapshotInput,
  type SpaceSnapshotOutput,
  type SpaceToggleInput,
  type SpaceToggleOutput,
  type SpaceWaveInput,
  type SpaceWaveOutput,
} from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import {
  ForbiddenError,
  NotFoundError,
  RateLimitedError,
  ValidationError,
} from "../../../kernel/errors";
import { isChatRecordExpired } from "../../chats";
import type { NotificationService } from "../../notifications";
import type { SafetyService } from "../../safety";
import {
  computeAccountBalancesFromDevices,
  defaultRadiusKm,
  haversineKm,
  haversineMeters,
  spaceSlug,
  type DevicePresenceMeta,
} from "../domain/PresenceCodec";
import {
  CHECKIN_ACTIVE_WINDOW_MS,
  isSpaceExpired,
  isSpaceHost,
  makeRandomSpaceSuffix,
  PEER_IDLE_THRESHOLD_MS,
  sortProjectedPeers,
} from "../domain/RadarPolicy";
import type { PresenceRepository } from "../ports/PresenceRepository";
import {
  mapOfferRowToDto,
  type OpenCheckinGeoBounds,
  type RadarCheckinUpsertInput,
  type RadarRepository,
  type RadarSpaceOfferRow,
  type RadarSpaceRecord,
} from "../ports/RadarRepository";

export interface RadarServiceDeps {
  presence: PresenceRepository;
  radar: RadarRepository;
  notifications: NotificationService;
  safety?: SafetyService;
  now?: () => number;
  generateSlugSuffix?: () => string;
  onBackgroundCleanup?: () => void;
  clearSpacePosts?: (spaceId: string) => Promise<number>;
}

const MAX_GPS_ACCURACY_GRACE_M = 75;

function computeCheckinExpiryIso(
  nowMs: number,
  ttlMinutes: number | null | undefined,
  endsAt: string | null | undefined,
): string {
  const ttlMs = Math.min(Math.max(ttlMinutes ?? DEFAULT_CHECKIN_TTL_MINUTES, 15), 1440) * 60_000;
  let expiresAtMs = nowMs + ttlMs;
  if (endsAt) {
    const endsMs = Date.parse(endsAt);
    if (Number.isFinite(endsMs) && endsMs < expiresAtMs) {
      expiresAtMs = endsMs;
    }
  }
  return new Date(expiresAtMs).toISOString();
}

function mapSpaceRecordToSummary(
  space: RadarSpaceRecord,
  options: {
    hostedByMe: boolean;
    liveVisitors?: number;
    offerRows?: RadarSpaceOfferRow[];
  },
): RadarPoolSummaryDto {
  const { hostedByMe, liveVisitors, offerRows = [] } = options;
  const visibleOffers = offerRows
    .filter((o) => Boolean(o.active) || hostedByMe)
    .map(mapOfferRowToDto);
  const primaryOffer =
    visibleOffers.find((o) => o.active && o.triggerType === "pair_match") ??
    visibleOffers.find((o) => o.active) ??
    visibleOffers[0];

  return {
    id: space.short_id,
    dbId: space.id,
    name: space.name,
    category: space.category || "other",
    blurb: space.description || "Hosted space · checked in via QR or invite code.",
    hostedByMe,
    active: Boolean(space.active),
    createdAt: new Date(space.created_at).getTime(),
    ...(liveVisitors !== undefined ? { liveVisitors } : {}),
    lat: space.lat ?? null,
    lng: space.lng ?? null,
    radiusM: space.radius_m ?? 300,
    discoverableOnMap: space.discoverable_on_map !== false,
    requirePreapproval: Boolean(space.require_preapproval),
    feedPaused: Boolean(space.feed_paused),
    checkinTtlMinutes: space.checkin_ttl_minutes ?? DEFAULT_CHECKIN_TTL_MINUTES,
    endsAt: space.ends_at ?? null,
    ...(primaryOffer ? { offer: primaryOffer } : {}),
    ...(visibleOffers.length > 0 ? { offers: visibleOffers } : {}),
  };
}

export class RadarService {
  private readonly presence: PresenceRepository;
  private readonly radar: RadarRepository;
  private readonly notifications: NotificationService;
  private readonly safety?: SafetyService;
  private readonly now: () => number;
  private readonly generateSlugSuffix: () => string;
  private readonly onBackgroundCleanup?: () => void;
  private readonly clearSpacePosts?: (spaceId: string) => Promise<number>;

  constructor(deps: RadarServiceDeps) {
    this.presence = deps.presence;
    this.radar = deps.radar;
    this.notifications = deps.notifications;
    this.safety = deps.safety;
    this.now = deps.now ?? (() => Date.now());
    this.generateSlugSuffix = deps.generateSlugSuffix ?? (() => makeRandomSpaceSuffix(4));
    this.onBackgroundCleanup = deps.onBackgroundCleanup;
    this.clearSpacePosts = deps.clearSpacePosts;
  }

  private async computeBalance(userId: string, nowMs = this.now()) {
    const nowIso = new Date(nowMs).toISOString();
    const [devices, activeMatchCount, activeWaves] = await Promise.all([
      this.presence.listUserDevicesPresence(userId),
      this.presence.countActiveChatsForUser(userId, nowMs),
      this.presence.listActiveOutgoingWaves(userId, nowIso),
    ]);
    return {
      ...computeAccountBalancesFromDevices(devices, activeMatchCount, nowMs, activeWaves),
      devices,
      activeMatchCount,
      activeWaves,
    };
  }

  private async findOwnedSpaceOrNull(
    shortId: string,
    actor: Pick<ActorIdentity, "userId" | "deviceId"> & { role?: "user" | "admin" },
    forbiddenMessage: string,
    allowAdminOnOpen = false,
  ): Promise<RadarSpaceRecord | null> {
    if (shortId === "open") {
      if (allowAdminOnOpen && actor.role === "admin") {
        return this.radar.ensureOpenSpace();
      }
      throw new ForbiddenError(forbiddenMessage);
    }
    const space = await this.radar.findSpaceByShortId(shortId);
    if (!space) return null;
    if (!isSpaceHost(space, actor) && actor.role !== "admin") {
      throw new ForbiddenError(forbiddenMessage);
    }
    return space;
  }

  private async assertRadarEnabled(userId: string): Promise<void> {
    if (!this.radar.isUserRadarEnabled) return;
    const enabled = await this.radar.isUserRadarEnabled(userId);
    if (!enabled) {
      throw new ForbiddenError("Enable Radar first to use nearby discovery.", {
        code: "RADAR_DISABLED",
      });
    }
  }

  async checkin(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId"> & { role?: "user" | "admin" },
    input: SpaceCheckinInput,
  ): Promise<SpaceCheckinOutput> {
    await this.assertRadarEnabled(userId);
    for (const field of [input.caption, input.locationLabel, input.displayHint]) {
      if (!field) continue;
      const check = validateTextNoLinks(field);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
      }
    }
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();

    const requestedShortIds = Array.from(
      new Set([...(input.shortIds ?? []), ...(input.shortId ? [input.shortId] : [])]),
    );

    let effectiveLat: number | undefined;
    let effectiveLng: number | undefined;
    const hasRawGps = typeof input.lat === "number" && typeof input.lng === "number";

    const spaceByShortId = new Map<string, RadarSpaceRecord & { expired: boolean }>();
    const allNonOpenShortIds = Array.from(
      new Set([
        ...requestedShortIds.filter((s) => s !== "open"),
        ...(input.joinedSpaceIds ?? []).filter((s) => s !== "open"),
      ]),
    );

    const [ownedDevice, openFull, foundSpaces] = await Promise.all([
      actor.deviceId ? this.presence.getOwnedDevicePresence(actor.deviceId, userId) : Promise.resolve(null),
      requestedShortIds.includes("open") ? this.radar.ensureOpenSpace() : Promise.resolve(null),
      allNonOpenShortIds.length > 0
        ? this.radar.findSpacesByShortIds(allNonOpenShortIds)
        : Promise.resolve([]),
    ]);

    if (openFull) {
      spaceByShortId.set("open", { ...openFull, expired: false });
    }
    for (const sp of foundSpaces) {
      spaceByShortId.set(sp.short_id, {
        ...sp,
        expired: isSpaceExpired(sp.ends_at, nowMs),
      });
    }

    const missingShortIds = allNonOpenShortIds.filter((s) => {
      const sp = spaceByShortId.get(s);
      return !sp || sp.expired;
    });

    if (actor.deviceId && ownedDevice) {
      const nextMeta: DevicePresenceMeta = {
        ...ownedDevice.presence,
        ...(input.caption !== undefined ? { caption: input.caption } : {}),
        ...(input.anonymity !== undefined ? { anonymity: input.anonymity } : {}),
        ...(input.avatarSeed !== undefined ? { avatarSeed: input.avatarSeed } : {}),
        ...(input.avatarConfig !== undefined ? { avatarConfig: input.avatarConfig } : {}),
        ...(input.displayHint !== undefined ? { displayHint: input.displayHint } : {}),
        ...(hasRawGps
          ? { lat: roundCoarseCoord(input.lat!), lng: roundCoarseCoord(input.lng!) }
          : {}),
        ...(input.locationLabel !== undefined ? { locationLabel: input.locationLabel } : {}),
        ...(input.radiusKm !== undefined ? { radiusKm: input.radiusKm } : {}),
        ...(input.filterGenders !== undefined ? { filterGenders: input.filterGenders } : {}),
        ...(input.filterMinAge !== undefined ? { filterMinAge: input.filterMinAge } : {}),
        ...(input.filterMaxAge !== undefined ? { filterMaxAge: input.filterMaxAge } : {}),
        ...(input.joinedSpaceIds !== undefined ? { joinedSpaceIds: input.joinedSpaceIds } : {}),
        ...(input.activeSpaceIds !== undefined ? { activeSpaceIds: input.activeSpaceIds } : {}),
      };
      if (input.clearLocation) {
        delete nextMeta.lat;
        delete nextMeta.lng;
        delete nextMeta.locationLabel;
      }
      if (missingShortIds.length > 0) {
        const missingSet = new Set(missingShortIds);
        const nextJoined = (nextMeta.joinedSpaceIds ?? ["open"]).filter(
          (id) => !missingSet.has(id),
        );
        if (!nextJoined.includes("open")) nextJoined.unshift("open");
        const nextActive = (nextMeta.activeSpaceIds ?? []).filter((id) => !missingSet.has(id));
        nextMeta.joinedSpaceIds = nextJoined;
        nextMeta.activeSpaceIds = nextActive;
      }
      effectiveLat = nextMeta.lat;
      effectiveLng = nextMeta.lng;

      await this.presence.saveOwnedDevicePresence(actor.deviceId, userId, nextMeta, {
        touchLastSeenIso: nowIso,
        nowMs,
      });
    } else if (hasRawGps) {
      effectiveLat = roundCoarseCoord(input.lat!);
      effectiveLng = roundCoarseCoord(input.lng!);
    }

    const hasCoarseLocation = typeof effectiveLat === "number" && typeof effectiveLng === "number";
    const visitorKey = actor.deviceId ? `device:${actor.deviceId}` : `user:${userId}`;

    const nonOpenRequestedIds: string[] = [];
    for (const shortId of requestedShortIds) {
      if (shortId === "open") continue;
      const sp = spaceByShortId.get(shortId);
      if (sp && sp.active && !sp.expired) {
        nonOpenRequestedIds.push(sp.id);
      }
    }
    const existingCheckinsBySpace =
      nonOpenRequestedIds.length > 0
        ? await this.radar.findUserCheckinsBySpaceIds(nonOpenRequestedIds, userId)
        : new Map();

    const preservedSpaceDbIds = new Set<string>();
    const liveVisitorsBySpace: Record<string, number> = {};
    const spaceStatuses: Record<string, SpaceCheckinStatusDto> = {};
    const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();
    const checkinsToUpsert: RadarCheckinUpsertInput[] = [];
    const spacesNeedingCount: Array<{ shortId: string; spaceId: string }> = [];

    for (const shortId of requestedShortIds) {
      const sp = spaceByShortId.get(shortId);
      if (!sp || !sp.active || sp.expired) {
        spaceStatuses[shortId] = "expired";
        continue;
      }

      if (shortId === "open") {
        if (!hasCoarseLocation) {
          await this.radar.deleteUserCheckin(sp.id, userId);
          spaceStatuses[shortId] = "outside_radius";
          continue;
        }
        checkinsToUpsert.push({
          space_id: sp.id,
          visitor_key: visitorKey,
          device_id: actor.deviceId ?? null,
          user_id: userId,
          last_seen_at: nowIso,
          paused_at: null,
          expires_at: null,
          verified_qr_at: null,
          lat: effectiveLat ?? null,
          lng: effectiveLng ?? null,
        });
        preservedSpaceDbIds.add(sp.id);
        spacesNeedingCount.push({ shortId, spaceId: sp.id });
        spaceStatuses[shortId] = "active";
        continue;
      }

      const hostedByCaller = isSpaceHost(sp, { userId, deviceId: actor.deviceId });
      const existingCheckin = existingCheckinsBySpace.get(sp.id) ?? null;
      const isExistingExpired = Boolean(
        existingCheckin?.expires_at && Date.parse(existingCheckin.expires_at) <= nowMs,
      );
      const qrScanProvided =
        input.qrJoinShortId?.trim().toLowerCase() === sp.short_id.toLowerCase();

      if (isExistingExpired && !qrScanProvided && !hostedByCaller) {
        await this.radar.deleteUserCheckin(sp.id, userId);
        spaceStatuses[shortId] = "expired";
        continue;
      }

      const hasVerifiedQr =
        hostedByCaller ||
        qrScanProvided ||
        Boolean(existingCheckin?.verified_qr_at && !isExistingExpired);

      if (!hasVerifiedQr) {
        spaceStatuses[shortId] = "requires_qr";
        continue;
      }

      const hasVenueFence = typeof sp.lat === "number" && typeof sp.lng === "number";
      if (hasVenueFence && !hostedByCaller) {
        const gpsLat = hasRawGps ? input.lat! : undefined;
        const gpsLng = hasRawGps ? input.lng! : undefined;

        if (gpsLat === undefined || gpsLng === undefined) {
          if (qrScanProvided && !existingCheckin) {
            spaceStatuses[shortId] = "outside_radius";
            continue;
          }
          // Non-GPS heartbeat (e.g. toggling caption) keeps existing verified state intact
          if (existingCheckin?.paused_at) {
            preservedSpaceDbIds.add(sp.id);
            spaceStatuses[shortId] = "paused_away";
            spacesNeedingCount.push({ shortId, spaceId: sp.id });
            continue;
          }
        } else {
          const distanceM = haversineMeters(gpsLat, gpsLng, sp.lat!, sp.lng!);
          const accuracyGrace = Math.min(Math.max(input.accuracyM ?? 0, 0), MAX_GPS_ACCURACY_GRACE_M);
          const allowedM = (sp.radius_m ?? 300) + accuracyGrace;

          if (distanceM > allowedM) {
            if (existingCheckin && !isExistingExpired) {
              await this.radar.markCheckinPaused(sp.id, userId, nowIso);
              preservedSpaceDbIds.add(sp.id);
              spaceStatuses[shortId] = "paused_away";
              spacesNeedingCount.push({ shortId, spaceId: sp.id });
            } else {
              spaceStatuses[shortId] = "outside_radius";
            }
            continue;
          }
        }
      }

      const verifiedQrAt = existingCheckin?.verified_qr_at ?? nowIso;
      const expiresAt = computeCheckinExpiryIso(nowMs, sp.checkin_ttl_minutes, sp.ends_at);

      checkinsToUpsert.push({
        space_id: sp.id,
        visitor_key: visitorKey,
        device_id: actor.deviceId ?? null,
        user_id: userId,
        last_seen_at: nowIso,
        paused_at: null,
        expires_at: expiresAt,
        verified_qr_at: verifiedQrAt,
        lat: null,
        lng: null,
      });
      preservedSpaceDbIds.add(sp.id);
      spacesNeedingCount.push({ shortId, spaceId: sp.id });
      spaceStatuses[shortId] = "active";
    }

    if (checkinsToUpsert.length > 0) {
      await this.radar.upsertCheckinsBatch(checkinsToUpsert);
    }

    if (spacesNeedingCount.length > 0) {
      const countMap = await this.radar.countLiveCheckinsBySpaceIds(
        spacesNeedingCount.map((item) => item.spaceId),
        sinceIso,
        nowIso,
      );
      for (const item of spacesNeedingCount) {
        liveVisitorsBySpace[item.shortId] = countMap.get(item.spaceId) ?? 0;
      }
    }

    if (input.activeSpaceIds !== undefined) {
      const mySpaceIds = await this.radar.findUserCheckinSpaceIds(userId);
      const staleSpaceIds = mySpaceIds.filter((id) => !preservedSpaceDbIds.has(id));
      if (staleSpaceIds.length > 0) {
        await this.radar.deleteUserCheckinsInSpaces(userId, staleSpaceIds);
      }
    }

    const primaryShortId = input.shortId ?? requestedShortIds[0];
    const primaryVisitors = primaryShortId ? (liveVisitorsBySpace[primaryShortId] ?? 0) : 0;
    const { balance } = await this.computeBalance(userId, nowMs);

    return {
      ok: true,
      liveVisitors: primaryVisitors,
      liveVisitorsBySpace,
      missingShortIds,
      spaceStatuses,
      balance,
    };
  }

  async checkout(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpaceCheckoutInput,
  ): Promise<SpaceCheckoutOutput> {
    const space = await this.radar.findSpaceByShortId(input.shortId);
    let liveVisitors = 0;

    if (space) {
      await this.radar.deleteUserCheckin(space.id, userId);
      if (actor.deviceId) {
        await this.radar.deleteDeviceCheckin(space.id, `device:${actor.deviceId}`);
      }
      const nowMs = this.now();
      const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();
      liveVisitors = await this.radar.countLiveCheckins(
        space.id,
        sinceIso,
        new Date(nowMs).toISOString(),
      );
    }

    let nextActiveSpaceIds: string[] | undefined;
    let nextJoinedSpaceIds: string[] | undefined;

    if (actor.deviceId) {
      const owned = await this.presence.getOwnedDevicePresence(actor.deviceId, userId);
      if (owned) {
        const curActive = owned.presence.activeSpaceIds ?? ["open"];
        const curJoined = owned.presence.joinedSpaceIds ?? ["open"];

        nextActiveSpaceIds = curActive.filter((id) => id !== input.shortId);
        nextJoinedSpaceIds =
          input.leave && input.shortId !== "open"
            ? curJoined.filter((id) => id !== input.shortId)
            : curJoined;

        await this.presence.saveOwnedDevicePresence(actor.deviceId, userId, {
          ...owned.presence,
          activeSpaceIds: nextActiveSpaceIds,
          joinedSpaceIds: nextJoinedSpaceIds,
        });
      }
    }

    return {
      ok: true,
      shortId: input.shortId,
      liveVisitors,
      activeSpaceIds: nextActiveSpaceIds,
      joinedSpaceIds: nextJoinedSpaceIds,
    };
  }

  async createSpace(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpaceCreateInput,
  ): Promise<SpaceCreateOutput> {
    for (const field of [
      input.name,
      input.blurb,
      input.offer?.title,
      input.offer?.terms,
      input.offer?.discountLabel,
    ]) {
      if (!field) continue;
      const check = validateTextNoLinks(field);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
      }
    }

    const chosenSlug = input.shortId?.trim() || spaceSlug(input.name, this.generateSlugSuffix());
    if (chosenSlug.toLowerCase() === "open") {
      throw new ValidationError("That space code is reserved.");
    }

    const spaceRow = await this.radar.createSpace({
      short_id: chosenSlug,
      name: input.name,
      category: input.category ?? "other",
      description:
        input.blurb?.trim() ||
        "Hosted space · scan the printed table QR on-site to check in.",
      host_id: userId,
      host_device_id: actor.deviceId ?? null,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      radius_m: input.radiusM ?? 300,
      discoverable_on_map: input.discoverableOnMap ?? true,
      require_preapproval: input.requirePreapproval ?? false,
      checkin_ttl_minutes: input.checkinTtlMinutes ?? DEFAULT_CHECKIN_TTL_MINUTES,
      ends_at: input.endsAt ?? null,
    });

    const offerRows: RadarSpaceOfferRow[] = [];
    if (input.offer) {
      const offerRow = await this.radar.upsertSpaceOffer(spaceRow.id, input.offer);
      if (offerRow) {
        offerRows.push(offerRow);
      }
    }

    return {
      pool: mapSpaceRecordToSummary(spaceRow, {
        hostedByMe: true,
        offerRows,
      }),
    };
  }

  async deleteSpace(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId"> & { role?: "user" | "admin" },
    input: SpaceDeleteInput,
  ): Promise<SpaceDeleteOutput> {
    const space = await this.findOwnedSpaceOrNull(
      input.shortId,
      { userId, deviceId: actor.deviceId, role: actor.role },
      "Only the host of this Space can delete it.",
    );
    if (!space) return { ok: true, checkedOutCount: 0 };
    const { checkedOutCount } = await this.radar.deleteSpaceArtifacts(space.id, space.short_id);
    return { ok: true, checkedOutCount };
  }

  async toggleSpace(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId"> & { role?: "user" | "admin" },
    input: SpaceToggleInput,
  ): Promise<SpaceToggleOutput> {
    const space = await this.findOwnedSpaceOrNull(
      input.shortId,
      { userId, deviceId: actor.deviceId, role: actor.role },
      "Only the host of this Space can toggle its status.",
    );
    if (!space) return { ok: true };

    await this.radar.setSpaceActive(space.id, input.active);
    if (!input.active) {
      await this.radar.deleteAllSpaceCheckins(space.id);
    }
    return { ok: true };
  }

  async clearSpace(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId"> & { role?: "user" | "admin" },
    input: SpaceClearInput,
  ): Promise<SpaceClearOutput> {
    const space = await this.findOwnedSpaceOrNull(
      input.shortId,
      { userId, deviceId: actor.deviceId, role: actor.role },
      "Only the host or an admin can empty this Space.",
      true,
    );
    if (!space) {
      throw new NotFoundError("Space not found.");
    }

    const nowIso = new Date(this.now()).toISOString();
    const clearedCheckins = await this.radar.deleteAllSpaceCheckins(space.id);
    await this.radar.setSpaceLastCleared(space.id, nowIso);
    const clearedPosts =
      input.clearPosts && this.clearSpacePosts ? await this.clearSpacePosts(space.id) : 0;

    return {
      ok: true,
      clearedCheckins,
      clearedPosts,
    };
  }

  async updateSpaceSettings(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId"> & { role?: "user" | "admin" },
    input: SpaceSettingsUpdateInput,
  ): Promise<SpaceSettingsUpdateOutput> {
    const space = await this.findOwnedSpaceOrNull(
      input.shortId,
      { userId, deviceId: actor.deviceId, role: actor.role },
      "Only the host of this Space can update settings.",
      true,
    );
    if (!space) {
      throw new NotFoundError("Space not found.");
    }

    const updated = await this.radar.updateSpaceSettings(space.id, {
      ...(input.discoverableOnMap !== undefined
        ? { discoverable_on_map: input.discoverableOnMap }
        : {}),
      ...(input.requirePreapproval !== undefined
        ? { require_preapproval: input.requirePreapproval }
        : {}),
      ...(input.feedPaused !== undefined ? { feed_paused: input.feedPaused } : {}),
      ...(input.checkinTtlMinutes !== undefined
        ? { checkin_ttl_minutes: input.checkinTtlMinutes }
        : {}),
      ...(input.endsAt !== undefined ? { ends_at: input.endsAt } : {}),
    });

    const target = updated ?? space;
    const nowMs = this.now();
    const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();
    const [offerRows, liveVisitors] = await Promise.all([
      this.radar.findOffersListBySpaceId(target.id),
      this.radar.countLiveCheckins(target.id, sinceIso, new Date(nowMs).toISOString()),
    ]);

    return {
      ok: true,
      pool: mapSpaceRecordToSummary(target, {
        hostedByMe: isSpaceHost(target, { userId, deviceId: actor.deviceId }),
        liveVisitors,
        offerRows,
      }),
    };
  }

  async listNearbySpaces(input: NearbySpacesInput): Promise<NearbySpacesOutput> {
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();
    const radiusKm = input.radiusKm ?? 10;
    const maxDistanceM = radiusKm * 1000;
    const bboxKm = radiusKm + 5;
    const latDelta = bboxKm / 111.0;
    const cosLat = Math.max(0.15, Math.abs(Math.cos((input.lat * Math.PI) / 180)));
    const lngDelta = bboxKm / (111.0 * cosLat);
    const bounds = {
      minLat: Math.max(-90, input.lat - latDelta),
      maxLat: Math.min(90, input.lat + latDelta),
      minLng: Math.max(-180, input.lng - lngDelta),
      maxLng: Math.min(180, input.lng + lngDelta),
    };
    const candidates = await this.radar.findDiscoverableActiveSpaces(bounds);

    const withinRange: Array<{ space: RadarSpaceRecord; distanceM: number }> = [];
    for (const s of candidates) {
      if (isSpaceExpired(s.ends_at, nowMs)) continue;
      if (s.lat == null || s.lng == null) continue;
      const lat = Number(s.lat);
      const lng = Number(s.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const distanceM = haversineMeters(input.lat, input.lng, lat, lng);
      const effectiveRadiusM = Math.max(maxDistanceM, Number(s.radius_m ?? 0));
      if (distanceM <= effectiveRadiusM) {
        withinRange.push({ space: { ...s, lat, lng }, distanceM });
      }
    }

    if (withinRange.length === 0) {
      return { spaces: [] };
    }

    withinRange.sort((a, b) => a.distanceM - b.distanceM);
    const topSpaces = withinRange.slice(0, 60);
    const spaceIds = topSpaces.map((item) => item.space.id);
    const orgIds = Array.from(
      new Set(
        topSpaces
          .map((item) => item.space.host_org_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    );
    const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();

    const [offersMap, headcounts, verifiedOrgIds] = await Promise.all([
      this.radar.findOffersListBySpaceIds(spaceIds),
      this.radar.countLiveCheckinsBySpaceIds(spaceIds, sinceIso, nowIso),
      orgIds.length > 0 && this.radar.findVerifiedHostOrgIds
        ? this.radar.findVerifiedHostOrgIds(orgIds)
        : Promise.resolve(new Set<string>()),
    ]);

    const pins: NearbySpacePinDto[] = topSpaces.map(({ space, distanceM }) => {
      const offers = offersMap.get(space.id) ?? [];
      const hasOffers = offers.some((o) => Boolean(o.active));
      const verifiedVenue = Boolean(
        space.host_org_id && verifiedOrgIds.has(space.host_org_id),
      );
      return {
        id: space.short_id,
        name: space.name,
        category: space.category || "other",
        blurb: space.description || "Hosted space · scan the venue QR on-site to check in.",
        lat: space.lat!,
        lng: space.lng!,
        radiusM: space.radius_m ?? 300,
        liveVisitors: headcounts.get(space.id) ?? 0,
        hasOffers,
        verifiedVenue,
        distanceM,
        canJoinRemotely: false,
      };
    });

    return { spaces: pins };
  }

  async upsertOffer(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpaceOfferInput,
  ): Promise<SpaceOfferOutput> {
    for (const field of [
      input.offer?.title,
      input.offer?.terms,
      input.offer?.discountLabel,
    ]) {
      if (!field) continue;
      const check = validateTextNoLinks(field);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
      }
    }

    const space = await this.findOwnedSpaceOrNull(
      input.shortId,
      { userId, deviceId: actor.deviceId },
      "Only the host of this pool can edit its coupon.",
    );
    if (!space) return { ok: true, persisted: false };

    if (!input.offer) {
      await this.radar.deleteSpaceOffer(space.id);
      return { ok: true, persisted: true };
    }

    await this.radar.upsertSpaceOffer(space.id, input.offer, { replacePrimary: true });
    return { ok: true, persisted: true };
  }

  async listOffers(input: SpaceOffersListInput): Promise<SpaceOffersListOutput> {
    const space = await this.radar.findSpaceByShortId(input.shortId);
    if (!space) return { offers: [] };
    const rows = await this.radar.findOffersListBySpaceId(space.id);
    return {
      offers: rows.map(mapOfferRowToDto),
    };
  }

  async upsertOfferItem(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId"> & { role?: "user" | "admin" },
    input: SpaceOfferUpsertInput,
  ): Promise<SpaceOfferUpsertOutput> {
    for (const field of [
      input.offer.title,
      input.offer.terms,
      input.offer.discountLabel,
    ]) {
      if (!field) continue;
      const check = validateTextNoLinks(field);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
      }
    }

    const space = await this.findOwnedSpaceOrNull(
      input.shortId,
      { userId, deviceId: actor.deviceId, role: actor.role },
      "Only the host of this Space can manage promo vouchers.",
    );
    if (!space) {
      throw new NotFoundError("Space not found.");
    }

    const saved = await this.radar.upsertSpaceOffer(space.id, input.offer);
    if (!saved) {
      throw new ValidationError("Could not save promo voucher.");
    }
    return {
      ok: true,
      offer: mapOfferRowToDto(saved),
    };
  }

  async deleteOfferItem(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId"> & { role?: "user" | "admin" },
    input: SpaceOfferDeleteInput,
  ): Promise<SpaceOfferDeleteOutput> {
    const space = await this.findOwnedSpaceOrNull(
      input.shortId,
      { userId, deviceId: actor.deviceId, role: actor.role },
      "Only the host of this Space can delete promo vouchers.",
    );
    if (!space) {
      throw new NotFoundError("Space not found.");
    }
    await this.radar.deleteSpaceOfferById(space.id, input.offerId);
    return { ok: true };
  }

  async redeemOffer(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpaceRedeemInput,
  ): Promise<SpaceRedeemOutput> {
    const space = await this.radar.findSpaceByShortId(input.shortId);
    if (!space) return { ok: false, redemptions: 0 };

    const offer = input.offerId
      ? await this.radar.findOfferById(input.offerId)
      : await this.radar.findOfferBySpaceId(space.id);

    if (!offer || offer.space_id !== space.id || !offer.active) {
      return { ok: false, redemptions: offer?.redemptions_count ?? 0 };
    }
    if (offer.expires_at && Date.parse(offer.expires_at) <= this.now()) {
      return { ok: false, redemptions: offer.redemptions_count ?? 0 };
    }

    const result = await this.radar.redeemOfferAtomic({
      offer_id: offer.id,
      space_id: space.id,
      context_key: input.contextKey,
      redeemed_by_device: actor.deviceId ?? null,
      redeemed_by_user: userId,
    });

    return {
      ok: true,
      alreadyRedeemed: result.alreadyRedeemed,
      redemptions: result.redemptions,
    };
  }

  async lookupSpace(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpaceLookupInput,
  ): Promise<SpaceLookupOutput> {
    const cleanSlug = input.shortId.trim();
    if (cleanSlug.toLowerCase() === "open") {
      return { found: false, reason: "reserved" };
    }

    const space = await this.radar.findSpaceByShortIdIlike(cleanSlug);
    if (!space) {
      return { found: false, reason: "not_found" };
    }

    const nowMs = this.now();
    if (isSpaceExpired(space.ends_at, nowMs)) {
      return { found: false, reason: "expired" };
    }

    const nowIso = new Date(nowMs).toISOString();
    const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();
    const [offerRows, liveVisitors] = await Promise.all([
      this.radar.findOffersListBySpaceId(space.id),
      this.radar.countLiveCheckins(space.id, sinceIso, nowIso),
    ]);

    const hostedByMe = isSpaceHost(space, { userId, deviceId: actor.deviceId });

    return {
      found: true,
      pool: mapSpaceRecordToSummary(space, {
        hostedByMe,
        liveVisitors,
        offerRows,
      }),
    };
  }

  async snapshot(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpaceSnapshotInput,
  ): Promise<SpaceSnapshotOutput> {
    this.onBackgroundCleanup?.();

    let ownedPresence: DevicePresenceMeta | null = null;
    if (actor.deviceId) {
      const dev = await this.presence.getOwnedDevicePresence(actor.deviceId, userId);
      if (dev) ownedPresence = dev.presence;
    }

    const storedJoined = ownedPresence?.joinedSpaceIds ?? [];
    const trackedJoinedIds = Array.from(
      new Set(
        [...(input.joinedShortIds ?? []), ...storedJoined].filter(
          (id) => typeof id === "string" && id.length > 0 && id !== "open",
        ),
      ),
    );

    const byDbId = new Map<string, RadarSpaceRecord>();
    const [hostedSpaces, joinedSpaces] = await Promise.all([
      this.radar.findHostedSpaces(userId, actor.deviceId),
      this.radar.findSpacesByShortIds(Array.from(new Set(["open", ...trackedJoinedIds]))),
    ]);

    for (const s of hostedSpaces) byDbId.set(s.id, s);
    for (const s of joinedSpaces) byDbId.set(s.id, s);

    const nowMs = this.now();
    const foundAliveShortIds = new Set<string>();
    const validSpaces: RadarSpaceRecord[] = [];

    for (const s of byDbId.values()) {
      if (isSpaceExpired(s.ends_at, nowMs) && s.short_id !== "open") {
        continue;
      }
      foundAliveShortIds.add(s.short_id);
      validSpaces.push(s);
    }

    const missingShortIds = trackedJoinedIds.filter((id) => !foundAliveShortIds.has(id));

    if (missingShortIds.length > 0 && actor.deviceId && ownedPresence) {
      const missingSet = new Set(missingShortIds);
      const hadDead =
        (ownedPresence.joinedSpaceIds ?? []).some((id) => missingSet.has(id)) ||
        (ownedPresence.activeSpaceIds ?? []).some((id) => missingSet.has(id));

      if (hadDead) {
        const nextJoined = (ownedPresence.joinedSpaceIds ?? ["open"]).filter(
          (id) => !missingSet.has(id),
        );
        if (!nextJoined.includes("open")) nextJoined.unshift("open");
        const nextActive = (ownedPresence.activeSpaceIds ?? []).filter(
          (id) => !missingSet.has(id),
        );
        await this.presence.saveOwnedDevicePresence(actor.deviceId, userId, {
          ...ownedPresence,
          joinedSpaceIds: nextJoined,
          activeSpaceIds: nextActive,
        });
      }
    }

    if (validSpaces.length === 0) {
      return { pools: [], missingShortIds };
    }

    const spaceIds = validSpaces.map((s) => s.id);
    const nowIso = new Date(nowMs).toISOString();
    const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();
    const [offersMap, liveCounts] = await Promise.all([
      this.radar.findOffersListBySpaceIds(spaceIds),
      this.radar.countLiveCheckinsBySpaceIds(spaceIds, sinceIso, nowIso),
    ]);

    validSpaces.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );

    const pools = validSpaces.map((s) => {
      const hostedByMe = isSpaceHost(s, { userId, deviceId: actor.deviceId });
      return mapSpaceRecordToSummary(s, {
        hostedByMe,
        liveVisitors: liveCounts.get(s.id) ?? 0,
        offerRows: offersMap.get(s.id) ?? [],
      });
    });

    return { pools, missingShortIds };
  }

  async listPeers(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpacePeersInput,
  ): Promise<SpacePeersOutput> {
    await this.assertRadarEnabled(userId);
    this.onBackgroundCleanup?.();

    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();
    const account = await this.computeBalance(userId, nowMs);
    const myStoredMeta = account.latestMeta;

    const requestedShortIds =
      input.shortIds !== undefined
        ? Array.from(new Set(input.shortIds))
        : input.shortId
          ? [input.shortId]
          : (myStoredMeta.activeSpaceIds ?? ["open"]);

    const rawLat = input.lat ?? myStoredMeta.lat;
    const rawLng = input.lng ?? myStoredMeta.lng;
    const hasLocation = typeof rawLat === "number" && typeof rawLng === "number";
    const activeLat = hasLocation ? roundCoarseCoord(rawLat!) : undefined;
    const activeLng = hasLocation ? roundCoarseCoord(rawLng!) : undefined;

    const radiusKm = input.radiusKm ?? defaultRadiusKm(myStoredMeta);
    const filterGenders: GenderOptionDto[] =
      input.filterGenders !== undefined
        ? input.filterGenders
        : (myStoredMeta.filterGenders ?? []);
    const rawMinAge = input.filterMinAge ?? myStoredMeta.filterMinAge ?? DEFAULT_MIN_AGE;
    const rawMaxAge = input.filterMaxAge ?? myStoredMeta.filterMaxAge ?? DEFAULT_MAX_AGE;
    const filterMinAge = Math.min(rawMinAge, rawMaxAge);
    const filterMaxAge = Math.max(rawMinAge, rawMaxAge);
    const ageFilterActive = filterMinAge > DEFAULT_MIN_AGE || filterMaxAge < DEFAULT_MAX_AGE;

    const myLocation = hasLocation
      ? {
          lat: activeLat!,
          lng: activeLng!,
          label: myStoredMeta.locationLabel || "Current area",
        }
      : null;

    const baseFilters = { genders: filterGenders, minAge: filterMinAge, maxAge: filterMaxAge };

    if (requestedShortIds.length === 0) {
      return {
        peers: [],
        balance: account.balance,
        myLocation,
        radiusKm,
        filters: baseFilters,
        needsLocation: false,
        openNeedsLocation: false,
        allPaused: true,
        missingShortIds: [],
        pausedByHostShortIds: [],
        pausedAwayShortIds: [],
      };
    }

    const includesOpen = requestedShortIds.includes("open");
    const openNeedsLocation = includesOpen && !hasLocation;
    const nonOpenShortIds = requestedShortIds.filter((s) => s !== "open");

    const queryShortIds = [
      ...(includesOpen && hasLocation ? ["open"] : []),
      ...nonOpenShortIds,
    ];

    if (queryShortIds.length === 0) {
      return {
        peers: [],
        balance: account.balance,
        myLocation: null,
        radiusKm,
        filters: baseFilters,
        needsLocation: openNeedsLocation,
        openNeedsLocation,
        allPaused: false,
        missingShortIds: [],
        pausedByHostShortIds: [],
        pausedAwayShortIds: [],
      };
    }

    const spaceRows = await this.radar.findSpacesByShortIds(queryShortIds);
    const foundByShortId = new Map(spaceRows.map((s) => [s.short_id, s]));
    const missingShortIds: string[] = [];
    const pausedByHostShortIds: string[] = [];
    const pausedAwayShortIds: string[] = [];

    for (const sid of nonOpenShortIds) {
      const row = foundByShortId.get(sid);
      const expired = isSpaceExpired(row?.ends_at, nowMs);
      if (!row || expired) {
        missingShortIds.push(sid);
      } else if (!row.active) {
        pausedByHostShortIds.push(sid);
      }
    }

    const candidateActiveRows = spaceRows.filter(
      (s) => Boolean(s.active) && !isSpaceExpired(s.ends_at, nowMs),
    );

    const nonHostedSpaceIds = candidateActiveRows
      .filter((s) => s.short_id !== "open" && !isSpaceHost(s, { userId, deviceId: actor.deviceId }))
      .map((s) => s.id);
    const myCheckinsBySpace =
      nonHostedSpaceIds.length > 0
        ? await this.radar.findUserCheckinsBySpaceIds(nonHostedSpaceIds, userId)
        : new Map();

    const activeSpaceRows: RadarSpaceRecord[] = [];
    for (const s of candidateActiveRows) {
      if (s.short_id === "open" || isSpaceHost(s, { userId, deviceId: actor.deviceId })) {
        activeSpaceRows.push(s);
        continue;
      }
      const myCheckin = myCheckinsBySpace.get(s.id) ?? null;
      if (myCheckin?.paused_at) {
        pausedAwayShortIds.push(s.short_id);
        continue;
      }
      if (myCheckin?.expires_at && Date.parse(myCheckin.expires_at) <= nowMs) {
        missingShortIds.push(s.short_id);
        continue;
      }
      activeSpaceRows.push(s);
    }

    const liveNonOpenCount = activeSpaceRows.filter((s) => s.short_id !== "open").length;

    if (activeSpaceRows.length === 0) {
      return {
        peers: [],
        balance: account.balance,
        myLocation,
        radiusKm,
        filters: baseFilters,
        needsLocation: openNeedsLocation && liveNonOpenCount === 0,
        openNeedsLocation,
        allPaused: false,
        missingShortIds,
        pausedByHostShortIds,
        pausedAwayShortIds,
      };
    }

    const spaceByDbId = new Map(
      activeSpaceRows.map((s) => [
        s.id,
        {
          id: s.short_id,
          name: s.short_id === "open" ? "Open Nearby" : s.name,
        },
      ]),
    );

    const openActiveSpace = activeSpaceRows.find((s) => s.short_id === "open");
    let openGeoBounds: OpenCheckinGeoBounds | undefined;
    if (openActiveSpace && hasLocation && activeLat !== undefined && activeLng !== undefined) {
      const bboxKm = radiusKm + 2;
      const latDelta = bboxKm / 111.0;
      const cosLat = Math.max(0.15, Math.abs(Math.cos((activeLat * Math.PI) / 180)));
      const lngDelta = bboxKm / (111.0 * cosLat);
      openGeoBounds = {
        openSpaceId: openActiveSpace.id,
        minLat: Math.max(-90, activeLat - latDelta),
        maxLat: Math.min(90, activeLat + latDelta),
        minLng: Math.max(-180, activeLng - lngDelta),
        maxLng: Math.min(180, activeLng + lngDelta),
      };
    }

    const myVisitorKey = actor.deviceId ? `device:${actor.deviceId}` : `user:${userId}`;
    const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();
    const checkinRows = await this.radar.findLiveCheckinsBySpaceIds(
      activeSpaceRows.map((s) => s.id),
      sinceIso,
      250,
      nowIso,
      openGeoBounds,
    );

    const peerAgg = new Map<
      string,
      {
        device_id: string;
        user_id: string;
        last_seen_at: string;
        lat: number | null;
        lng: number | null;
        sharedSpaces: Map<string, { id: string; name: string }>;
      }
    >();

    for (const r of checkinRows) {
      if (!r.user_id || !r.device_id) continue;
      if (r.user_id === userId) continue;
      if (r.visitor_key === myVisitorKey) continue;
      if (actor.deviceId && r.device_id === actor.deviceId) continue;

      const spaceInfo = spaceByDbId.get(r.space_id);
      if (!spaceInfo) continue;

      const existing = peerAgg.get(r.user_id);
      if (!existing) {
        const spMap = new Map<string, { id: string; name: string }>();
        spMap.set(spaceInfo.id, spaceInfo);
        peerAgg.set(r.user_id, {
          device_id: r.device_id,
          user_id: r.user_id,
          last_seen_at: r.last_seen_at,
          lat: r.lat ?? null,
          lng: r.lng ?? null,
          sharedSpaces: spMap,
        });
      } else {
        existing.sharedSpaces.set(spaceInfo.id, spaceInfo);
        if (existing.lat == null && r.lat != null && r.lng != null) {
          existing.lat = r.lat;
          existing.lng = r.lng;
        }
        if (Date.parse(r.last_seen_at) > Date.parse(existing.last_seen_at)) {
          existing.last_seen_at = r.last_seen_at;
          existing.device_id = r.device_id;
          if (r.lat != null && r.lng != null) {
            existing.lat = r.lat;
            existing.lng = r.lng;
          }
        }
      }
    }

    const others = Array.from(peerAgg.values());
    if (others.length === 0) {
      return {
        peers: [],
        balance: account.balance,
        myLocation,
        radiusKm,
        filters: baseFilters,
        needsLocation: openNeedsLocation && liveNonOpenCount === 0,
        openNeedsLocation,
        allPaused: false,
        missingShortIds,
        pausedByHostShortIds,
        pausedAwayShortIds,
      };
    }

    const deviceIds = Array.from(new Set(others.map((o) => o.device_id)));
    const userIds = Array.from(new Set(others.map((o) => o.user_id)));

    const [devicePresenceMap, profileMap, myChats, sentReqs, blockedPeers] = await Promise.all([
      this.presence.getPresenceByDeviceIds(deviceIds),
      this.radar.findProfilesByIds(userIds),
      this.radar.findChatsForParticipant(userId, actor.deviceId),
      this.radar.findOutgoingPendingRequestTargets(userId),
      this.safety
        ? this.safety.getBlockedPeers({
            userId,
            deviceId: actor.deviceId,
            requiresRotation: false,
            deviceMismatch: false,
          })
        : Promise.resolve({ userIds: [], deviceIds: [] }),
    ]);

    const blockedUserSet = new Set(blockedPeers.userIds);
    const blockedDeviceSet = new Set(blockedPeers.deviceIds);

    const mutualChatByUser = new Map<string, string>();
    const mutualChatByDevice = new Map<string, string>();
    for (const c of myChats) {
      if (isChatRecordExpired(c, nowMs)) continue;
      const otherUser = c.participant_a_id === userId ? c.participant_b_id : c.participant_a_id;
      if (otherUser) mutualChatByUser.set(otherUser, c.id);
      if (actor.deviceId) {
        const otherDev = c.device_a === actor.deviceId ? c.device_b : c.device_a;
        if (otherDev) mutualChatByDevice.set(otherDev, c.id);
      }
    }

    const pendingDmUsers = new Set<string>(account.activeDmTargetUsers);
    const pendingDmDevices = new Set<string>(account.activeDmTargetDevices);
    for (const r of sentReqs) {
      if (r.to_device) pendingDmDevices.add(r.to_device);
      if (r.to_user) pendingDmUsers.add(r.to_user);
    }

    const genderSet = new Set(filterGenders);
    const projected: RadarPeerDto[] = [];

    for (const row of others) {
      const targetId = row.device_id;
      if (blockedUserSet.has(row.user_id) || blockedDeviceSet.has(targetId)) {
        continue;
      }
      const meta = devicePresenceMap.get(targetId) ?? { mb_p: 1 as const };
      const prof = profileMap.get(row.user_id);

      const sharedList = Array.from(row.sharedSpaces.values());
      const hasNonOpenSpace = sharedList.some((s) => s.id !== "open");
      const hasOpenSpace = sharedList.some((s) => s.id === "open");

      const peerLat = typeof meta.lat === "number" ? meta.lat : row.lat;
      const peerLng = typeof meta.lng === "number" ? meta.lng : row.lng;
      let distanceKm: number | null = null;
      if (hasLocation && typeof peerLat === "number" && typeof peerLng === "number") {
        distanceKm = haversineKm(
          activeLat!,
          activeLng!,
          roundCoarseCoord(peerLat),
          roundCoarseCoord(peerLng),
        );
      }

      const passesOpenDistance = hasOpenSpace && distanceKm !== null && distanceKm <= radiusKm;
      const keptSpaces = sharedList.filter((s) => (s.id === "open" ? passesOpenDistance : true));
      if (keptSpaces.length === 0) continue;

      if (genderSet.size > 0 && (!prof?.gender || !genderSet.has(prof.gender))) {
        continue;
      }

      if (ageFilterActive) {
        if (prof?.age == null) continue;
        if (prof.age < filterMinAge || prof.age > filterMaxAge) continue;
      }

      const anonymity = meta.anonymity ?? 0.2;
      const profileName = anonymity < 0.85 && prof?.first_name ? prof.first_name : undefined;
      const mutualChatId =
        mutualChatByUser.get(row.user_id) ?? mutualChatByDevice.get(targetId) ?? null;
      const seenMs = Date.parse(row.last_seen_at);
      const idleMs = nowMs - seenMs;

      const alreadySentByMe =
        account.activeWaveTargetDevices.has(targetId) || account.activeWaveTargetUsers.has(row.user_id);
      const dmSentByMe = pendingDmDevices.has(targetId) || pendingDmUsers.has(row.user_id);
      const primarySpace = keptSpaces.find((s) => s.id !== "open") ?? keptSpaces[0]!;

      projected.push({
        id: targetId,
        avatarSeed: meta.avatarSeed || targetId,
        avatarMode: prof?.avatar_mode === "photo" && prof.photo_url ? "photo" : "cartoon",
        photoUrl: prof?.avatar_mode === "photo" && prof.photo_url ? prof.photo_url : null,
        avatarConfig: meta.avatarConfig ?? null,
        displayHint:
          profileName || meta.displayHint || `Visitor #${targetId.slice(0, 4).toUpperCase()}`,
        age: prof?.age ?? null,
        gender: prof?.gender ?? null,
        bio: prof?.bio ?? null,
        interests: prof?.interests ?? [],
        caption: meta.caption || (prof?.bio ? "" : "Checked in nearby"),
        pool: primarySpace.id,
        sharedSpaces: keptSpaces,
        presence: idleMs > PEER_IDLE_THRESHOLD_MS ? "idle" : "active",
        anonymity,
        registered: true,
        distanceKm:
          hasOpenSpace && passesOpenDistance ? distanceKm : hasNonOpenSpace ? distanceKm : null,
        locationLabel: meta.locationLabel ?? null,
        alreadySentByMe,
        dmSentByMe,
        mutualChatId,
        lastSeenAt: seenMs,
      });
    }

    return {
      peers: sortProjectedPeers(projected).slice(0, 80),
      balance: account.balance,
      myLocation,
      radiusKm,
      filters: baseFilters,
      needsLocation: openNeedsLocation && liveNonOpenCount === 0,
      openNeedsLocation,
      allPaused: false,
      missingShortIds,
      pausedByHostShortIds,
      pausedAwayShortIds,
    };
  }

  async sendWave(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpaceWaveInput,
  ): Promise<SpaceWaveOutput> {
    await this.assertRadarEnabled(userId);
    if (!actor.deviceId) {
      throw new ValidationError("Setting up your device identity — try again in a second.");
    }
    if (actor.deviceId === input.toDeviceId) {
      throw new ValidationError("That's your own device.");
    }

    const devs = await this.presence.findDevicesForInteraction([actor.deviceId, input.toDeviceId]);
    const me = devs.find((d) => d.id === actor.deviceId);
    const peer = devs.find((d) => d.id === input.toDeviceId);

    if (!me || !peer || !peer.user_id) {
      throw new NotFoundError("That visitor is no longer in range.");
    }
    if (peer.user_id === userId) {
      throw new ValidationError("That's your own account.");
    }

    if (
      this.safety &&
      (await this.safety.isBlockedBetween({
        actor: {
          userId,
          deviceId: actor.deviceId,
          requiresRotation: false,
          deviceMismatch: false,
        },
        peerUserId: peer.user_id,
        peerDeviceId: peer.id,
      }))
    ) {
      throw new ForbiddenError("You cannot interact with this person.", { code: "BLOCKED" });
    }

    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAtIso = new Date(nowMs + WAVE_REFUND_MS).toISOString();
    const [waveResult, myDevices, activeMatchCount, peerHasWave] = await Promise.all([
      this.presence.recordWaveAtomic({
        fromUserId: userId,
        fromDeviceId: me.id,
        toUserId: peer.user_id,
        toDeviceId: peer.id,
        createdAtIso: nowIso,
        expiresAtIso,
        allowance: WAVE_ALLOWANCE,
      }),
      this.presence.listUserDevicesPresence(userId),
      this.presence.countActiveChatsForUser(userId, nowMs),
      this.presence.hasActiveWave(peer.user_id, userId, nowIso),
    ]);

    if (waveResult.status === "limit_reached") {
      throw new RateLimitedError(
        "No Waves left — unanswered Waves refund automatically after 24 hours.",
      );
    }

    let isMutual = peerHasWave;
    if (!isMutual) {
      // Fallback only for unexpired legacy waveLog entries (never non-expiring waveTo)
      const peerDevices = await this.presence.listUserDevicesPresence(peer.user_id);
      for (const pd of peerDevices) {
        if (
          (pd.presence.waveLog ?? []).some(
            (e) =>
              nowMs - e.at < WAVE_REFUND_MS &&
              (e.toDeviceId === me.id || e.toUserId === userId),
          )
        ) {
          isMutual = true;
          break;
        }
      }
    }

    if (!isMutual) {
      const updated = computeAccountBalancesFromDevices(
        myDevices,
        activeMatchCount,
        nowMs,
        waveResult.activeWaves,
      );
      return {
        status: "sent",
        chatId: null,
        balance: updated.balance,
      };
    }

    const existingChats = await this.radar.findChatsForParticipant(userId, null);
    const existing = existingChats.find(
      (c) =>
        (c.participant_a_id === peer.user_id ||
          c.participant_b_id === peer.user_id ||
          c.device_a === peer.id ||
          c.device_b === peer.id) &&
        !isChatRecordExpired(c, nowMs),
    );
    if (existing) {
      const updated = computeAccountBalancesFromDevices(
        myDevices,
        activeMatchCount,
        nowMs,
        waveResult.activeWaves,
      );
      return {
        status: "mutual",
        chatId: existing.id,
        balance: updated.balance,
      };
    }

    const createdChat = await this.radar.createMutualWaveChat({
      device_a: me.id,
      device_b: peer.id,
      participant_a_id: userId,
      participant_b_id: peer.user_id,
      bound_at: nowIso,
    });

    await this.notifications
      .notifyMutualWave({
        chatId: createdChat.id,
        targetDeviceId: peer.id,
        targetUserId: peer.user_id,
        actorDeviceId: actor.deviceId,
        actorUserId: userId,
      })
      .catch(() => {});

    const updated = computeAccountBalancesFromDevices(
      myDevices,
      activeMatchCount + 1,
      nowMs,
      waveResult.activeWaves,
    );
    return {
      status: "mutual",
      chatId: createdChat.id,
      balance: updated.balance,
    };
  }

  async sendDm(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpaceDmInput,
  ): Promise<SpaceDmOutput> {
    await this.assertRadarEnabled(userId);
    if (!actor.deviceId) {
      throw new ValidationError("Setting up your device identity — try again in a second.");
    }
    if (actor.deviceId === input.toDeviceId) {
      throw new ValidationError("That's your own device.");
    }
    if (input.note) {
      const check = validateTextNoLinks(input.note);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
      }
    }

    const devs = await this.presence.findDevicesForInteraction([actor.deviceId, input.toDeviceId]);
    const me = devs.find((d) => d.id === actor.deviceId);
    const peer = devs.find((d) => d.id === input.toDeviceId);

    if (!me || !peer || !peer.user_id) {
      throw new NotFoundError("That visitor is no longer available.");
    }
    if (peer.user_id === userId) {
      throw new ValidationError("That's your own account.");
    }

    if (
      this.safety &&
      (await this.safety.isBlockedBetween({
        actor: {
          userId,
          deviceId: actor.deviceId,
          requiresRotation: false,
          deviceMismatch: false,
        },
        peerUserId: peer.user_id,
        peerDeviceId: peer.id,
      }))
    ) {
      throw new ForbiddenError("You cannot message this person.", { code: "BLOCKED" });
    }

    const nowMs = this.now();
    const existingChats = await this.radar.findChatsForParticipant(userId, null);
    const activeChat = existingChats.find(
      (c) =>
        (c.participant_a_id === peer.user_id ||
          c.participant_b_id === peer.user_id ||
          c.device_a === peer.id ||
          c.device_b === peer.id) &&
        !isChatRecordExpired(c, nowMs),
    );
    if (activeChat) {
      const account = await this.computeBalance(userId, nowMs);
      return {
        status: "connected",
        chatId: activeChat.id,
        requestId: null,
        balance: account.balance,
      };
    }

    const incomingReq = await this.radar.findPendingRequestBetweenUsers(peer.user_id, userId);
    if (incomingReq) {
      const chatId = await this.radar.acceptContactRequest(incomingReq.id);
      const replySlot = await this.radar.findChatSlotForUser(chatId, userId, actor.deviceId);
      const replyIso = new Date(Math.max(this.now(), nowMs + 1)).toISOString();
      const insertedMsg = await this.radar.insertChatMessage(
        chatId,
        replySlot,
        input.note,
        replyIso,
      );
      await this.radar.touchChatActivity(chatId, replyIso);

      await this.notifications
        .notifyDmAccepted({
          requestId: incomingReq.id,
          chatId,
          note: input.note,
          message: insertedMsg,
          targetDeviceId: peer.id,
          targetUserId: peer.user_id,
          actorDeviceId: actor.deviceId,
          actorUserId: userId,
        })
        .catch(() => {});

      const account = await this.computeBalance(userId, nowMs);
      return {
        status: "connected",
        chatId,
        requestId: incomingReq.id,
        balance: account.balance,
      };
    }

    const existingOutgoing = await this.radar.findPendingRequestBetweenUsers(userId, peer.user_id);
    if (existingOutgoing) {
      const account = await this.computeBalance(userId, nowMs);
      return {
        status: "pending",
        chatId: null,
        requestId: existingOutgoing.id,
        balance: account.balance,
      };
    }

    const account = await this.computeBalance(userId, nowMs);
    if (account.balance.dmRemaining <= 0) {
      throw new RateLimitedError(
        "No Direct Messages left — unanswered requests refund automatically after 24 hours.",
      );
    }

    const createdReq = await this.radar.createPendingContactRequest({
      from_device: me.id,
      to_device: peer.id,
      from_user: userId,
      to_user: peer.user_id,
    });

    const nextDmLog = [
      ...(me.presence.dmLog ?? []).filter((e) => nowMs - e.at < DM_REFUND_MS * 2),
      {
        toDeviceId: peer.id,
        toUserId: peer.user_id,
        requestId: createdReq.id,
        at: nowMs,
      },
    ];
    const nextDmNotes = {
      ...(me.presence.dmNotes ?? {}),
      [createdReq.id]: {
        note: input.note,
        at: nowMs,
        ...(input.spaceName ? { spaceName: input.spaceName } : {}),
      },
    };

    const nextMeMeta: DevicePresenceMeta = {
      ...me.presence,
      dmLog: nextDmLog,
      dmNotes: nextDmNotes,
    };

    await this.presence.saveOwnedDevicePresence(me.id, userId, nextMeMeta, { nowMs });

    const firstName = await this.radar.findProfileFirstName(userId);
    const senderLabel = firstName?.trim() || "Someone nearby";

    await this.notifications
      .notifyDmRequest({
        requestId: createdReq.id,
        senderLabel,
        note: input.note,
        targetDeviceId: peer.id,
        targetUserId: peer.user_id,
        actorDeviceId: actor.deviceId,
        actorUserId: userId,
      })
      .catch(() => {});

    const updatedDevices = account.devices.some((d) => d.id === me.id)
      ? account.devices.map((d) => (d.id === me.id ? { ...d, presence: nextMeMeta } : d))
      : [{ id: me.id, presence: nextMeMeta }, ...account.devices];
    const updatedAccount = computeAccountBalancesFromDevices(
      updatedDevices,
      account.activeMatchCount,
      nowMs,
      account.activeWaves,
    );
    return {
      status: "pending",
      chatId: null,
      requestId: createdReq.id,
      balance: updatedAccount.balance,
    };
  }
}
