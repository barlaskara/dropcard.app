import {
  DEFAULT_CHAT_RETENTION_CONFIG,
  LINK_NOT_ALLOWED_CODE,
  normalizeNoteLabel,
  toChatRetentionMs,
  validateTextNoLinks,
  type ChatRetentionConfig,
  type NoteClaimInput,
  type NoteClaimOutput,
  type NoteCreateInput,
  type NoteCreateOutput,
  type NoteMatchInput,
  type NoteMatchOutput,
  type NoteUpdateInput,
  type NoteUpdateOutput,
} from "@dropnote/contracts";
import {
  checkComplexity,
  hexToBytes,
  unpackBitmap,
} from "@dropnote/vision-core";
import { SyncDoodleMatcher, type DoodleMatcherPort } from "../ports/DoodleMatcherPort";
import type { ActorIdentity } from "../../../kernel/context";
import {
  ConflictError,
  ExpiredError,
  ForbiddenError,
  InternalError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "../../../kernel/errors";
import type { NotificationService } from "../../notifications";
import type { SafetyService } from "../../safety";
import {
  evaluateGeoGate,
  hasSlotLeft,
  isChatPendingUnjoined,
  isChatRecordExpired,
  isNoteExpired,
  isNoteOwner,
  make6DigitCode,
  noteRowToStoredDrawCode,
  resolveChatSlot,
  type NoteChatRecord,
  type NoteRecord,
} from "../domain/NotePolicy";
import type { NoteRepository } from "../ports/NoteRepository";

export interface NoteServiceDeps {
  repo: NoteRepository;
  notifications: NotificationService;
  safety?: SafetyService;
  matcher?: DoodleMatcherPort;
  doodleCacheTtlMs?: number;
  now?: () => number;
  retention?: ChatRetentionConfig;
  generateShortId?: () => string;
  onBackgroundCleanup?: () => void;
}

export class NoteService {
  private readonly repo: NoteRepository;
  private readonly notifications: NotificationService;
  private readonly safety?: SafetyService;
  private readonly matcher: DoodleMatcherPort;
  private readonly doodleCacheTtlMs: number;
  private readonly now: () => number;
  private readonly retention: ChatRetentionConfig;
  private readonly generateShortId: () => string;
  private readonly onBackgroundCleanup?: () => void;
  private activeDoodlesCache: { fetchedAt: number; rows: NoteRecord[] } | null = null;
  private activeDoodlesInflight: Promise<NoteRecord[]> | null = null;

  constructor(deps: NoteServiceDeps) {
    this.repo = deps.repo;
    this.notifications = deps.notifications;
    this.safety = deps.safety;
    this.matcher = deps.matcher ?? new SyncDoodleMatcher();
    this.doodleCacheTtlMs = Math.max(0, deps.doodleCacheTtlMs ?? 0);
    this.now = deps.now ?? (() => Date.now());
    this.retention = deps.retention ?? DEFAULT_CHAT_RETENTION_CONFIG;
    this.generateShortId = deps.generateShortId ?? make6DigitCode;
    this.onBackgroundCleanup = deps.onBackgroundCleanup;
  }

  private invalidateDoodleCache(): void {
    this.activeDoodlesCache = null;
  }

  private async getActiveDoodleNotes(nowMs: number): Promise<NoteRecord[]> {
    if (this.doodleCacheTtlMs > 0) {
      if (
        this.activeDoodlesCache &&
        nowMs - this.activeDoodlesCache.fetchedAt < this.doodleCacheTtlMs
      ) {
        return this.activeDoodlesCache.rows;
      }
      if (this.activeDoodlesInflight) {
        return this.activeDoodlesInflight;
      }
    }

    const fetchPromise = this.repo
      .findActiveDoodleNotes(new Date(nowMs).toISOString(), 500)
      .then((rows) => {
        if (this.doodleCacheTtlMs > 0) {
          this.activeDoodlesCache = { fetchedAt: nowMs, rows };
        }
        return rows;
      })
      .finally(() => {
        if (this.activeDoodlesInflight === fetchPromise) {
          this.activeDoodlesInflight = null;
        }
      });

    if (this.doodleCacheTtlMs > 0) {
      this.activeDoodlesInflight = fetchPromise;
    }
    return fetchPromise;
  }

  async create(
    input: NoteCreateInput,
    actor: ActorIdentity & { anonToken: string },
  ): Promise<NoteCreateOutput> {
    this.onBackgroundCleanup?.();

    if (!actor.userId) {
      throw new UnauthorizedError(
        "Create or sign in to a verified account before dropping a note.",
        { code: "ACCOUNT_REQUIRED" },
      );
    }

    for (const field of [input.message, input.label, input.locationLabel]) {
      if (!field) continue;
      const check = validateTextNoLinks(field);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
      }
    }

    const hasPin = input.lat != null && input.lng != null;
    const radiusM = hasPin ? (input.radiusM ?? 300) : null;

    if (input.doodleHex) {
      const candidateBytes = hexToBytes(input.doodleHex);
      const gridSize = candidateBytes.length === 2048 ? 128 : 64;
      const candidateBitmap = unpackBitmap(candidateBytes, gridSize);
      const complexity = checkComplexity(candidateBitmap, gridSize);
      if (!complexity.valid) {
        throw new ValidationError(
          complexity.error ?? "Hand-drawn bitmap failed ink complexity check.",
        );
      }

      const activeDoodles = await this.getActiveDoodleNotes(this.now());
      const existingStored = activeDoodles
        .filter((r) => Boolean(r.doodle_hex) && (r.claims_used ?? 0) < (r.claim_limit ?? 1))
        .map((r) => noteRowToStoredDrawCode(r));

      const dup = await this.matcher.checkDuplicateWithLocation(
        candidateBitmap,
        existingStored,
        hasPin
          ? {
              latitude: input.lat!,
              longitude: input.lng!,
              radiusMeters: radiusM ?? 300,
              name: input.locationLabel ?? undefined,
            }
          : undefined,
      );
      if (dup.isDuplicate) {
        // Never expose the existing code's 6-digit ID, title, or location to the caller
        throw new ConflictError(
          hasPin
            ? "This hand-drawn code is too similar to an active note in this area. Add a little extra unique detail and try again."
            : "This hand-drawn code is too similar to an existing active note. Add a little extra unique detail or tag your location to allow local reuse.",
        );
      }
    }

    const nowMs = this.now();
    const unclaimedExpiresAtIso = new Date(
      nowMs + toChatRetentionMs(this.retention).pendingNoteDeleteMs,
    ).toISOString();

    let shortId = this.generateShortId();
    for (let attempt = 0; attempt < 5; attempt++) {
      const taken = await this.repo.existsByShortId(shortId);
      if (!taken) break;
      shortId = this.generateShortId();
    }

    let row: NoteRecord | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        row = await this.repo.createNote({
          short_id: shortId,
          label: input.label ?? (input.doodleHex ? `DropCode #${shortId}` : `Note #${shortId}`),
          message: input.message,
          claim_limit: input.claimLimit,
          owner_anon_token: actor.anonToken,
          owner_device_id: actor.deviceId,
          owner_id: actor.userId,
          doodle_hex: input.doodleHex ?? null,
          doodle_variants_hex: input.doodleVariantsHex ?? [],
          lat: hasPin ? input.lat! : null,
          lng: hasPin ? input.lng! : null,
          radius_m: radiusM,
          location_label: input.locationLabel ?? null,
          expires_at: unclaimedExpiresAtIso,
        });
        break;
      } catch (err) {
        if (err instanceof ConflictError && attempt < 4) {
          shortId = this.generateShortId();
          continue;
        }
        throw err;
      }
    }
    if (!row) {
      throw new InternalError("Failed to create note.");
    }

    if (input.doodleHex && row.doodle_hex !== input.doodleHex) {
      throw new InternalError("Hand-drawn code bitmap could not be persisted to the database.");
    }

    const pendingChat = await this.repo.createNoteChat({
      qr_code_id: row.id,
      anon_token_a: actor.anonToken,
      anon_token_b: null,
      device_a: actor.deviceId,
      device_b: null,
      participant_a_id: actor.userId,
      participant_b_id: null,
      expires_at: null,
    });

    if (pendingChat?.id && input.message.trim()) {
      await this.repo.insertOpeningMessage(pendingChat.id, input.message.trim());
    }

    if (input.doodleHex) {
      this.invalidateDoodleCache();
    }

    return {
      id: row.id,
      short_id: row.short_id,
      label: row.label,
      message: row.message,
      claim_limit: row.claim_limit,
      claims_used: row.claims_used,
      locked: row.locked,
      expires_at: row.expires_at,
      doodle_hex: row.doodle_hex,
      doodle_variants_hex: row.doodle_variants_hex,
      lat: row.lat,
      lng: row.lng,
      radius_m: row.radius_m,
      location_label: row.location_label,
      chatId: pendingChat?.id ?? null,
    };
  }

  async match(
    input: NoteMatchInput,
    actor?: ActorIdentity,
  ): Promise<NoteMatchOutput> {
    this.onBackgroundCleanup?.();

    const nowMs = this.now();
    const rows = await this.getActiveDoodleNotes(nowMs);
    const doodleRows = rows.filter((r) => Boolean(r.doodle_hex));
    if (doodleRows.length === 0) {
      return { matched: false, status: "no_match" };
    }

    const openDoodleRows = doodleRows.filter(
      (r) => (r.claims_used ?? 0) < (r.claim_limit ?? 1),
    );
    const exhaustedDoodleRows = doodleRows.filter(
      (r) => (r.claims_used ?? 0) >= (r.claim_limit ?? 1),
    );
    const queryBitmap = unpackBitmap(hexToBytes(input.queryHex), 64);

    let matchedPool = openDoodleRows;
    let result =
      openDoodleRows.length > 0
        ? await this.matcher.findBestMatch(
            queryBitmap,
            openDoodleRows.map((r) => noteRowToStoredDrawCode(r, true)),
            Boolean(input.orientationUncertain),
          )
        : null;

    if (
      (!result || (!result.matched && result.status !== "ambiguous")) &&
      exhaustedDoodleRows.length > 0
    ) {
      matchedPool = exhaustedDoodleRows;
      result = await this.matcher.findBestMatch(
        queryBitmap,
        exhaustedDoodleRows.map((r) => noteRowToStoredDrawCode(r, true)),
        Boolean(input.orientationUncertain),
      );
    }

    if (!result?.matched || !result.bestMatch) {
      return {
        matched: false,
        status: result?.status === "ambiguous" ? "ambiguous" : "no_match",
      };
    }

    const row = matchedPool.find((r) => r.short_id === result.bestMatch!.codeId);
    if (!row) {
      return { matched: false, status: "no_match" };
    }

    const owner = actor ? isNoteOwner(row, actor) : false;
    if (
      actor &&
      !owner &&
      this.safety &&
      (await this.safety.isBlockedBetween({
        actor,
        peerUserId: row.owner_id,
        peerDeviceId: row.owner_device_id,
      }))
    ) {
      return { matched: false, status: "no_match" };
    }

    const chats = await this.repo.findChatsForNote(row.id);
    const activeChats = chats.filter((c) => !isChatRecordExpired(c, nowMs, this.retention));
    const mineChat = actor
      ? activeChats.find((c) => {
          const slot = resolveChatSlot(c, actor);
          return slot !== null && !hasSlotLeft(c, slot);
        })
      : undefined;

    const claimLimit = row.claim_limit ?? 1;
    const claimsUsed = row.claims_used ?? 0;
    const hasPending = activeChats.some((c) => isChatPendingUnjoined(c));
    const claimLimitReached =
      claimsUsed >= claimLimit || (!hasPending && activeChats.length >= claimLimit);

    if (claimLimitReached && !mineChat && !owner) {
      return {
        matched: true,
        status: "already_claimed",
        score: result.bestMatch.score,
        rotation: result.bestMatch.rotation,
        claimLimit,
        claimsUsed: Math.max(claimsUsed, claimLimit),
      };
    }

    const title = normalizeNoteLabel(row.label) || `Note #${row.short_id.toUpperCase()}`;
    const gate =
      mineChat || owner
        ? ({ status: "ok", distanceM: null } as const)
        : evaluateGeoGate(row, { lat: input.lat, lng: input.lng });

    if (gate.status === "location_required") {
      // Do NOT leak the 6-digit shortId or title before GPS proximity is verified
      return {
        matched: true,
        status: "location_required",
        title: "Location-Pinned Note",
        score: result.bestMatch.score,
        rotation: result.bestMatch.rotation,
        radiusM: row.radius_m!,
        locationLabel: row.location_label ?? null,
      };
    }

    if (gate.status === "out_of_range") {
      // Do NOT leak the 6-digit shortId or title while out of range
      return {
        matched: true,
        status: "out_of_range",
        title: "Location-Pinned Note",
        score: result.bestMatch.score,
        rotation: result.bestMatch.rotation,
        radiusM: row.radius_m!,
        distanceM: gate.distanceM,
        locationLabel: row.location_label ?? null,
      };
    }

    return {
      matched: true,
      status: "unlocked",
      shortId: row.short_id,
      title,
      message: row.message,
      score: result.bestMatch.score,
      rotation: result.bestMatch.rotation,
      radiusM: row.radius_m ?? null,
      distanceM: gate.distanceM,
      locationLabel: row.lat != null && row.lng != null ? (row.location_label ?? null) : null,
      existingChatId: mineChat?.id ?? null,
      mine: owner,
      claimLimitReached,
      claimLimit,
      claimsUsed: claimLimitReached ? Math.max(claimsUsed, claimLimit) : claimsUsed,
    };
  }

  async claim(
    input: NoteClaimInput,
    actor: ActorIdentity & { anonToken: string },
  ): Promise<NoteClaimOutput> {
    const cleanCode = input.shortId.trim();
    const variants = Array.from(
      new Set([cleanCode, cleanCode.toLowerCase(), cleanCode.toUpperCase()]),
    );
    const qr = await this.repo.findByShortIdVariants(variants);

    if (!qr) {
      throw new NotFoundError("This note no longer exists or has expired.");
    }
    if (qr.kind === "contact") {
      throw new ValidationError(
        "That's a personal code — use Scan to send a connect request.",
      );
    }
    if (qr.locked) {
      throw new ForbiddenError("This note was locked by its creator.");
    }

    const nowMs = this.now();
    if (isNoteExpired(qr, nowMs)) {
      await this.repo.cleanupExpiredNote(qr.id);
      throw new ExpiredError("This note has expired.");
    }

    const owner = isNoteOwner(qr, actor);
    if (!owner) {
      if (
        this.safety &&
        (await this.safety.isBlockedBetween({
          actor,
          peerUserId: qr.owner_id,
          peerDeviceId: qr.owner_device_id,
        }))
      ) {
        throw new NotFoundError("This note no longer exists or has expired.");
      }

      const gate = evaluateGeoGate(qr, { lat: input.lat, lng: input.lng });
      if (gate.status === "location_required") {
        throw new ValidationError(
          `Location check required: enable GPS within ${qr.radius_m} m of this spot to open this Note.`,
        );
      }
      if (gate.status === "out_of_range") {
        throw new ForbiddenError(
          `You're about ${gate.distanceM} m away. Move within ${qr.radius_m} m of ${qr.location_label || "this spot"} to unlock.`,
        );
      }
    }

    const existingChats = await this.repo.findChatsForNote(qr.id);
    const activeExisting: NoteChatRecord[] = [];
    for (const c of existingChats) {
      if (isChatRecordExpired(c, nowMs, this.retention)) {
        await this.repo.cleanupExpiredChat(c).catch(() => {});
      } else {
        activeExisting.push(c);
      }
    }

    const mine = activeExisting.find((c) => {
      const slot = resolveChatSlot(c, actor);
      return slot !== null && !hasSlotLeft(c, slot);
    });
    if (mine) {
      return {
        chatId: mine.id,
        role: resolveChatSlot(mine, actor) ?? "b",
      };
    }

    const pending = activeExisting.find((c) => isChatPendingUnjoined(c));

    if (owner) {
      if (pending && !hasSlotLeft(pending, "a")) return { chatId: pending.id, role: "a" };
      const activeOwnerChat = activeExisting.find((c) => !hasSlotLeft(c, "a"));
      if (activeOwnerChat) return { chatId: activeOwnerChat.id, role: "a" };
    }

    const nowIso = new Date(nowMs).toISOString();
    const nextClaimsUsed = (qr.claims_used ?? 0) + 1;
    const reachedClaimLimit = nextClaimsUsed >= (qr.claim_limit ?? 1);
    let joinedChatsBeforeCreate = activeExisting.filter((c) => !isChatPendingUnjoined(c)).length;

    if (pending && !owner) {
      const bothSignedIn = Boolean(pending.participant_a_id && actor.userId);
      const bound = await this.repo.bindPendingChatParticipant({
        chatId: pending.id,
        anonToken: actor.anonToken,
        deviceId: actor.deviceId,
        userId: actor.userId,
        ...(bothSignedIn && !pending.bound_at ? { boundAtIso: nowIso } : {}),
        expiresAtIso: null,
        lastActivityAtIso: nowIso,
      });

      if (bound) {
        if (reachedClaimLimit) {
          await this.repo.deleteNote(qr.id);
        } else {
          await this.repo.incrementClaimsUsed(qr.id, nextClaimsUsed);
        }
        this.invalidateDoodleCache();

        await this.notifications
          .notifyNoteClaimed({
            chatId: pending.id,
            noteLabel: qr.label ?? qr.short_id,
            ownerDeviceId: qr.owner_device_id,
            ownerUserId: qr.owner_id,
            actorDeviceId: actor.deviceId,
            actorUserId: actor.userId,
            notifyRoom: true,
            expiresAt: null,
          })
          .catch(() => {});

        return { chatId: pending.id, role: "b" };
      }

      // Lost race for slot B: re-check current chats & claim_limit before proceeding
      const refreshedChats = await this.repo.findChatsForNote(qr.id);
      const refreshedActive = refreshedChats.filter(
        (c) => !isChatRecordExpired(c, nowMs, this.retention),
      );
      joinedChatsBeforeCreate = refreshedActive.filter((c) => !isChatPendingUnjoined(c)).length;
      const refreshedMine = refreshedActive.find((c) => {
        const slot = resolveChatSlot(c, actor);
        return slot !== null && !hasSlotLeft(c, slot);
      });
      if (refreshedMine) {
        return {
          chatId: refreshedMine.id,
          role: resolveChatSlot(refreshedMine, actor) ?? "b",
        };
      }
      if (refreshedActive.length >= qr.claim_limit) {
        throw new ConflictError("This note has already reached its claim limit.");
      }
    }

    if (activeExisting.length >= qr.claim_limit || (!pending && (qr.claims_used ?? 0) >= qr.claim_limit)) {
      throw new ConflictError("This note has already reached its claim limit.");
    }

    const ownerToken = qr.owner_anon_token ?? actor.anonToken;
    const bothSignedInMulti = Boolean(qr.owner_id && !owner && actor.userId);
    const chat = await this.repo.createNoteChat({
      qr_code_id: qr.id,
      anon_token_a: ownerToken,
      anon_token_b: owner ? null : actor.anonToken,
      device_a: qr.owner_device_id ?? null,
      device_b: owner ? null : actor.deviceId,
      participant_a_id: qr.owner_id ?? (owner ? actor.userId : null),
      participant_b_id: owner ? null : actor.userId,
      bound_at: bothSignedInMulti ? nowIso : null,
      expires_at: null,
    });
    if (!chat) {
      throw new InternalError("Could not open chat.");
    }

    if (qr.message?.trim()) {
      await this.repo.insertOpeningMessage(chat.id, qr.message.trim());
    }

    if (!owner) {
      const effectiveClaimsUsed = Math.max(nextClaimsUsed, joinedChatsBeforeCreate + 1);
      const effectiveLimitReached = effectiveClaimsUsed >= (qr.claim_limit ?? 1);
      if (effectiveLimitReached) {
        await this.repo.deleteNote(qr.id);
      } else {
        await this.repo.incrementClaimsUsed(qr.id, effectiveClaimsUsed);
      }
      this.invalidateDoodleCache();

      await this.notifications
        .notifyNoteClaimed({
          chatId: chat.id,
          noteLabel: qr.label ?? qr.short_id,
          ownerDeviceId: qr.owner_device_id,
          ownerUserId: qr.owner_id,
          actorDeviceId: actor.deviceId,
          actorUserId: actor.userId,
          notifyRoom: false,
          expiresAt: null,
        })
        .catch(() => {});
    }

    return { chatId: chat.id, role: owner ? "a" : "b" };
  }

  async update(
    input: NoteUpdateInput,
    actor: ActorIdentity & { anonToken: string },
  ): Promise<NoteUpdateOutput> {
    if (!actor.userId) {
      throw new UnauthorizedError("Sign in to edit a dropped note.", {
        code: "ACCOUNT_REQUIRED",
      });
    }

    const linkCheck = validateTextNoLinks(input.message);
    if (!linkCheck.ok) {
      throw new ValidationError(linkCheck.message, { code: LINK_NOT_ALLOWED_CODE });
    }

    if (!input.shortId && !input.chatId) {
      throw new ValidationError("Must provide shortId or chatId.");
    }

    let qrRow: NoteRecord | null = null;
    if (input.shortId) {
      const clean = input.shortId.trim();
      const variants = Array.from(new Set([clean, clean.toLowerCase(), clean.toUpperCase()]));
      qrRow = await this.repo.findByShortIdVariants(variants);
    }

    if (!qrRow && input.chatId) {
      qrRow = await this.repo.findByChatId(input.chatId);
    }

    if (!qrRow) {
      throw new NotFoundError("Secret note not found or expired.");
    }

    if (!isNoteOwner(qrRow, actor)) {
      throw new ForbiddenError("Only the creator can edit this secret note.");
    }

    const nowMs = this.now();
    if (isNoteExpired(qrRow, nowMs)) {
      await this.repo.cleanupExpiredNote(qrRow.id);
      throw new ExpiredError("This secret note has expired.");
    }

    await this.repo.updateNoteMessage(qrRow.id, input.message);
    await this.repo.updateActiveChatOpeners(qrRow.id, input.message, nowMs);
    this.invalidateDoodleCache();

    return {
      success: true,
      message: input.message,
      shortId: qrRow.short_id,
    };
  }
}
