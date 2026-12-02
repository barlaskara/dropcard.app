import {
  DEFAULT_MAX_AGE,
  DEFAULT_MIN_AGE,
  DM_REFUND_MS,
  HI_REFUND_MS,
  LINK_NOT_ALLOWED_CODE,
  roundCoarseCoord,
  validateTextNoLinks,
  type GenderOptionDto,
  type PoolOfferDto,
  type RadarPeerDto,
  type SpaceCheckinInput,
  type SpaceCheckinOutput,
  type SpaceCheckoutInput,
  type SpaceCheckoutOutput,
  type SpaceCreateInput,
  type SpaceCreateOutput,
  type SpaceDeleteInput,
  type SpaceDeleteOutput,
  type SpaceDmInput,
  type SpaceDmOutput,
  type SpaceHiInput,
  type SpaceHiOutput,
  type SpaceLookupInput,
  type SpaceLookupOutput,
  type SpaceOfferInput,
  type SpaceOfferOutput,
  type SpacePeersInput,
  type SpacePeersOutput,
  type SpaceRedeemInput,
  type SpaceRedeemOutput,
  type SpaceSnapshotInput,
  type SpaceSnapshotOutput,
  type SpaceToggleInput,
  type SpaceToggleOutput,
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
  type RadarRepository,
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
}

export class RadarService {
  private readonly presence: PresenceRepository;
  private readonly radar: RadarRepository;
  private readonly notifications: NotificationService;
  private readonly safety?: SafetyService;
  private readonly now: () => number;
  private readonly generateSlugSuffix: () => string;
  private readonly onBackgroundCleanup?: () => void;

  constructor(deps: RadarServiceDeps) {
    this.presence = deps.presence;
    this.radar = deps.radar;
    this.notifications = deps.notifications;
    this.safety = deps.safety;
    this.now = deps.now ?? (() => Date.now());
    this.generateSlugSuffix = deps.generateSlugSuffix ?? (() => makeRandomSpaceSuffix(4));
    this.onBackgroundCleanup = deps.onBackgroundCleanup;
  }

  private async computeBalance(userId: string, nowMs = this.now()) {
    const [devices, activeMatchCount] = await Promise.all([
      this.presence.listUserDevicesPresence(userId),
      this.presence.countActiveChatsForUser(userId, nowMs),
    ]);
    return computeAccountBalancesFromDevices(devices, activeMatchCount, nowMs);
  }

  private async findOwnedSpaceOrNull(
    shortId: string,
    actor: Pick<ActorIdentity, "userId" | "deviceId">,
    forbiddenMessage: string,
  ): Promise<RadarSpaceRecord | null> {
    if (shortId === "open") {
      throw new ForbiddenError(forbiddenMessage);
    }
    const space = await this.radar.findSpaceByShortId(shortId);
    if (!space) return null;
    if (!isSpaceHost(space, actor)) {
      throw new ForbiddenError(forbiddenMessage);
    }
    return space;
  }

  async checkin(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpaceCheckinInput,
  ): Promise<SpaceCheckinOutput> {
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

    if (actor.deviceId) {
      const owned = await this.presence.getOwnedDevicePresence(actor.deviceId, userId);
      if (owned) {
        const nextMeta: DevicePresenceMeta = {
          ...owned.presence,
          ...(input.caption !== undefined ? { caption: input.caption } : {}),
          ...(input.anonymity !== undefined ? { anonymity: input.anonymity } : {}),
          ...(input.avatarSeed !== undefined ? { avatarSeed: input.avatarSeed } : {}),
          ...(input.avatarConfig !== undefined ? { avatarConfig: input.avatarConfig } : {}),
          ...(input.displayHint !== undefined ? { displayHint: input.displayHint } : {}),
          ...(input.lat !== undefined && input.lng !== undefined
            ? { lat: roundCoarseCoord(input.lat), lng: roundCoarseCoord(input.lng) }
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
        effectiveLat = nextMeta.lat;
        effectiveLng = nextMeta.lng;

        await this.presence.saveOwnedDevicePresence(actor.deviceId, userId, nextMeta, {
          touchLastSeenIso: nowIso,
          nowMs,
        });
      }
    } else if (input.lat !== undefined && input.lng !== undefined) {
      effectiveLat = roundCoarseCoord(input.lat);
      effectiveLng = roundCoarseCoord(input.lng);
    }

    const hasLocation = typeof effectiveLat === "number" && typeof effectiveLng === "number";
    const visitorKey = actor.deviceId ? `device:${actor.deviceId}` : `user:${userId}`;

    const spaceByShortId = new Map<string, { id: string; active: boolean; expired: boolean }>();
    if (requestedShortIds.includes("open")) {
      const openRow = await this.radar.ensureOpenSpace();
      if (openRow) spaceByShortId.set("open", { ...openRow, expired: false });
    }

    const allNonOpenShortIds = Array.from(
      new Set([
        ...requestedShortIds.filter((s) => s !== "open"),
        ...(input.joinedSpaceIds ?? []).filter((s) => s !== "open"),
      ]),
    );

    if (allNonOpenShortIds.length > 0) {
      const foundSpaces = await this.radar.findSpacesByShortIds(allNonOpenShortIds);
      for (const sp of foundSpaces) {
        spaceByShortId.set(sp.short_id, {
          id: sp.id,
          active: Boolean(sp.active),
          expired: isSpaceExpired(sp.ends_at, nowMs),
        });
      }
    }

    const missingShortIds = allNonOpenShortIds.filter((s) => {
      const sp = spaceByShortId.get(s);
      return !sp || sp.expired;
    });

    if (missingShortIds.length > 0 && actor.deviceId) {
      const owned = await this.presence.getOwnedDevicePresence(actor.deviceId, userId);
      if (owned) {
        const missingSet = new Set(missingShortIds);
        const nextJoined = (owned.presence.joinedSpaceIds ?? ["open"]).filter(
          (id) => !missingSet.has(id),
        );
        if (!nextJoined.includes("open")) nextJoined.unshift("open");
        const nextActive = (owned.presence.activeSpaceIds ?? []).filter(
          (id) => !missingSet.has(id),
        );
        await this.presence.saveOwnedDevicePresence(
          actor.deviceId,
          userId,
          {
            ...owned.presence,
            joinedSpaceIds: nextJoined,
            activeSpaceIds: nextActive,
          },
          { nowMs },
        );
      }
    }

    const checkedInSpaceDbIds = new Set<string>();
    const liveVisitorsBySpace: Record<string, number> = {};
    const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();

    for (const shortId of requestedShortIds) {
      const sp = spaceByShortId.get(shortId);
      if (!sp || !sp.active || sp.expired) continue;

      if (shortId === "open" && !hasLocation) {
        await this.radar.deleteUserCheckin(sp.id, userId);
        continue;
      }

      await this.radar.upsertCheckin({
        space_id: sp.id,
        visitor_key: visitorKey,
        device_id: actor.deviceId ?? null,
        user_id: userId,
        last_seen_at: nowIso,
      });
      checkedInSpaceDbIds.add(sp.id);
      liveVisitorsBySpace[shortId] = await this.radar.countLiveCheckins(sp.id, sinceIso);
    }

    if (input.activeSpaceIds !== undefined) {
      const mySpaceIds = await this.radar.findUserCheckinSpaceIds(userId);
      const staleSpaceIds = mySpaceIds.filter((id) => !checkedInSpaceDbIds.has(id));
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
      const sinceIso = new Date(this.now() - CHECKIN_ACTIVE_WINDOW_MS).toISOString();
      liveVisitors = await this.radar.countLiveCheckins(space.id, sinceIso);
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
        "Hosted space · scan the printed table QR or enter the space code to check in.",
      host_id: userId,
      host_device_id: actor.deviceId ?? null,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      radius_m: input.radiusM ?? 300,
    });

    let createdOffer: PoolOfferDto | undefined;
    if (input.offer) {
      const offerRow = await this.radar.upsertSpaceOffer(spaceRow.id, input.offer);
      if (offerRow) {
        createdOffer = mapOfferRowToDto(offerRow);
      }
    }

    return {
      pool: {
        id: spaceRow.short_id,
        dbId: spaceRow.id,
        name: spaceRow.name,
        category: spaceRow.category ?? "other",
        blurb: spaceRow.description ?? "",
        hostedByMe: true,
        active: Boolean(spaceRow.active),
        createdAt: new Date(spaceRow.created_at).getTime(),
        ...(createdOffer ? { offer: createdOffer } : {}),
      },
    };
  }

  async deleteSpace(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpaceDeleteInput,
  ): Promise<SpaceDeleteOutput> {
    const space = await this.findOwnedSpaceOrNull(
      input.shortId,
      { userId, deviceId: actor.deviceId },
      "Only the host of this Space can delete it.",
    );
    if (!space) return { ok: true, checkedOutCount: 0 };
    const { checkedOutCount } = await this.radar.deleteSpaceArtifacts(space.id, space.short_id);
    return { ok: true, checkedOutCount };
  }

  async toggleSpace(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpaceToggleInput,
  ): Promise<SpaceToggleOutput> {
    const space = await this.findOwnedSpaceOrNull(
      input.shortId,
      { userId, deviceId: actor.deviceId },
      "Only the host of this Space can toggle its status.",
    );
    if (!space) return { ok: true };

    await this.radar.setSpaceActive(space.id, input.active);
    if (!input.active) {
      await this.radar.deleteAllSpaceCheckins(space.id);
    }
    return { ok: true };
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

    await this.radar.upsertSpaceOffer(space.id, input.offer);
    return { ok: true, persisted: true };
  }

  async redeemOffer(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpaceRedeemInput,
  ): Promise<SpaceRedeemOutput> {
    const space = await this.radar.findSpaceByShortId(input.shortId);
    if (!space) return { ok: false, redemptions: 0 };

    const offer = await this.radar.findOfferBySpaceId(space.id);
    if (!offer || !offer.active) {
      return { ok: false, redemptions: offer?.redemptions_count ?? 0 };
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

    const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();
    const [offer, liveVisitors] = await Promise.all([
      this.radar.findOfferBySpaceId(space.id),
      this.radar.countLiveCheckins(space.id, sinceIso),
    ]);

    const hostedByMe = isSpaceHost(space, { userId, deviceId: actor.deviceId });

    return {
      found: true,
      pool: {
        id: space.short_id,
        dbId: space.id,
        name: space.name,
        category: space.category || "other",
        blurb: space.description || "Hosted space · checked in via QR or invite code.",
        hostedByMe,
        active: Boolean(space.active),
        createdAt: new Date(space.created_at).getTime(),
        liveVisitors,
        ...(offer && (offer.active || hostedByMe)
          ? { offer: mapOfferRowToDto(offer) }
          : {}),
      },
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
    const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();
    const [offersBySpace, checkinRows] = await Promise.all([
      this.radar.findOffersBySpaceIds(spaceIds),
      this.radar.findLiveCheckinsBySpaceIds(spaceIds, sinceIso, 1000),
    ]);

    const liveCounts = new Map<string, number>();
    for (const c of checkinRows) {
      liveCounts.set(c.space_id, (liveCounts.get(c.space_id) ?? 0) + 1);
    }

    validSpaces.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );

    const pools = validSpaces.map((s) => {
      const offer = offersBySpace.get(s.id);
      const hostedByMe = isSpaceHost(s, { userId, deviceId: actor.deviceId });
      return {
        id: s.short_id,
        dbId: s.id,
        name: s.name,
        category: s.category || "other",
        blurb: s.description || "Hosted space · checked in via QR or invite code.",
        hostedByMe,
        active: Boolean(s.active),
        createdAt: new Date(s.created_at).getTime(),
        liveVisitors: liveCounts.get(s.id) ?? 0,
        ...(offer && (offer.active || hostedByMe)
          ? { offer: mapOfferRowToDto(offer) }
          : {}),
      };
    });

    return { pools, missingShortIds };
  }

  async listPeers(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpacePeersInput,
  ): Promise<SpacePeersOutput> {
    this.onBackgroundCleanup?.();

    const nowMs = this.now();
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
      };
    }

    const spaceRows = await this.radar.findSpacesByShortIds(queryShortIds);
    const foundByShortId = new Map(spaceRows.map((s) => [s.short_id, s]));
    const missingShortIds: string[] = [];
    const pausedByHostShortIds: string[] = [];

    for (const sid of nonOpenShortIds) {
      const row = foundByShortId.get(sid);
      const expired = isSpaceExpired(row?.ends_at, nowMs);
      if (!row || expired) {
        missingShortIds.push(sid);
      } else if (!row.active) {
        pausedByHostShortIds.push(sid);
      }
    }

    const activeSpaceRows = spaceRows.filter(
      (s) => Boolean(s.active) && !isSpaceExpired(s.ends_at, nowMs),
    );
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

    const myVisitorKey = actor.deviceId ? `device:${actor.deviceId}` : `user:${userId}`;
    const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();
    const checkinRows = await this.radar.findLiveCheckinsBySpaceIds(
      activeSpaceRows.map((s) => s.id),
      sinceIso,
      250,
    );

    const peerAgg = new Map<
      string,
      {
        device_id: string;
        user_id: string;
        last_seen_at: string;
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
          sharedSpaces: spMap,
        });
      } else {
        existing.sharedSpaces.set(spaceInfo.id, spaceInfo);
        if (Date.parse(r.last_seen_at) > Date.parse(existing.last_seen_at)) {
          existing.last_seen_at = r.last_seen_at;
          existing.device_id = r.device_id;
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
            anonToken: null,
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

      let distanceKm: number | null = null;
      if (hasLocation && typeof meta.lat === "number" && typeof meta.lng === "number") {
        distanceKm = haversineKm(
          activeLat!,
          activeLng!,
          roundCoarseCoord(meta.lat),
          roundCoarseCoord(meta.lng),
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
        account.activeHiTargetDevices.has(targetId) || account.activeHiTargetUsers.has(row.user_id);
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
    };
  }

  async sendHi(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId"> & { anonToken?: string | null },
    input: SpaceHiInput,
  ): Promise<SpaceHiOutput> {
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
          anonToken: null,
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
    const account = await this.computeBalance(userId, nowMs);
    const alreadySent =
      account.activeHiTargetDevices.has(peer.id) || account.activeHiTargetUsers.has(peer.user_id);

    if (!alreadySent && account.balance.hiRemaining <= 0) {
      throw new RateLimitedError(
        "No Hi balance left — unanswered His refund automatically after 24 hours.",
      );
    }

    const nextHiTo = Array.from(new Set([...(me.presence.hiTo ?? []), peer.id]));
    const nextHiLog = alreadySent
      ? (me.presence.hiLog ?? [])
      : [
          ...(me.presence.hiLog ?? []).filter((e) => nowMs - e.at < HI_REFUND_MS * 2),
          { toDeviceId: peer.id, toUserId: peer.user_id, at: nowMs },
        ];

    await this.presence.saveOwnedDevicePresence(
      me.id,
      userId,
      {
        ...me.presence,
        hiTo: nextHiTo,
        hiLog: nextHiLog,
      },
      { nowMs },
    );

    const peerDevices = await this.presence.listUserDevicesPresence(peer.user_id);
    let isMutual = false;
    for (const pd of peerDevices) {
      if ((pd.presence.hiTo ?? []).includes(me.id)) {
        isMutual = true;
        break;
      }
      if (
        (pd.presence.hiLog ?? []).some(
          (e) =>
            nowMs - e.at < HI_REFUND_MS &&
            (e.toDeviceId === me.id || e.toUserId === userId),
        )
      ) {
        isMutual = true;
        break;
      }
    }

    const updatedAccount = await this.computeBalance(userId, nowMs);

    if (!isMutual) {
      return {
        status: "sent",
        chatId: null,
        balance: updatedAccount.balance,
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
      return {
        status: "mutual",
        chatId: existing.id,
        balance: updatedAccount.balance,
      };
    }

    const createdChat = await this.radar.createMutualHiChat({
      device_a: me.id,
      device_b: peer.id,
      participant_a_id: userId,
      participant_b_id: peer.user_id,
      anon_token_a: me.legacy_anon_token ?? actor.anonToken ?? crypto.randomUUID(),
      anon_token_b: peer.legacy_anon_token ?? crypto.randomUUID(),
      bound_at: new Date(nowMs).toISOString(),
    });

    await this.notifications
      .notifyMutualHi({
        chatId: createdChat.id,
        targetDeviceId: peer.id,
        targetUserId: peer.user_id,
        actorDeviceId: actor.deviceId,
        actorUserId: userId,
      })
      .catch(() => {});

    return {
      status: "mutual",
      chatId: createdChat.id,
      balance: updatedAccount.balance,
    };
  }

  async sendDm(
    userId: string,
    actor: Pick<ActorIdentity, "deviceId">,
    input: SpaceDmInput,
  ): Promise<SpaceDmOutput> {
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
          anonToken: null,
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

    await this.presence.saveOwnedDevicePresence(
      me.id,
      userId,
      {
        ...me.presence,
        dmLog: nextDmLog,
        dmNotes: nextDmNotes,
      },
      { nowMs },
    );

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

    const updatedAccount = await this.computeBalance(userId, nowMs);
    return {
      status: "pending",
      chatId: null,
      requestId: createdReq.id,
      balance: updatedAccount.balance,
    };
  }
}
