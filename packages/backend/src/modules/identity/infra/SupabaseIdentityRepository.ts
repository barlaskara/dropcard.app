import { InternalError } from "../../../kernel/errors";
import { isSafeFilterValue } from "../../chats/domain/ChatPolicy";
import type {
  DeviceChallengeRecord,
  DeviceRecord,
} from "../domain/IdentityPolicy";
import type {
  DeletedChatTarget,
  IdentityRepository,
} from "../ports/IdentityPorts";

export interface SupabaseIdentityRepositoryDeps {
  supabase: any;
  cleanupPoolArtifacts: (spaceId: string, shortId: string) => Promise<void>;
  migrateDevicesIntoTarget: (args: {
    userId: string;
    targetDeviceId: string;
    sourceDeviceIds: string[];
  }) => Promise<number>;
  reconcileContactQrsForUser: (args: {
    userId: string;
    targetDeviceId: string;
    deviceIds: string[];
  }) => Promise<void>;
  hasConfiguredAdmin: () => boolean;
  deletePortableUser?: (userId: string) => Promise<{ email: string | null }>;
}

export class SupabaseIdentityRepository implements IdentityRepository {
  constructor(private readonly deps: SupabaseIdentityRepositoryDeps) {}

  async findDeviceById(deviceId: string): Promise<DeviceRecord | null> {
    const { data } = await this.deps.supabase
      .from("devices")
      .select("id, user_id, legacy_anon_token, revoked_at, public_key_jwk, last_seen_at")
      .eq("id", deviceId)
      .maybeSingle();
    return (data ?? null) as DeviceRecord | null;
  }

  async touchDeviceLastSeen(deviceId: string, nowIso: string): Promise<void> {
    await this.deps.supabase
      .from("devices")
      .update({ last_seen_at: nowIso })
      .eq("id", deviceId);
  }

  async createDeviceAndChallenge(input: {
    publicKeyJwk: Record<string, unknown>;
    platform: string | null;
    legacyAnonToken: string;
    nonce: string;
  }): Promise<{ deviceId: string; nonce: string }> {
    const { data: device, error } = await this.deps.supabase
      .from("devices")
      .insert({
        public_key_jwk: input.publicKeyJwk as never,
        platform: input.platform,
        legacy_anon_token: input.legacyAnonToken,
      })
      .select("id")
      .single();

    if (error || !device) {
      throw new InternalError("Could not register this device.");
    }

    await this.deps.supabase
      .from("device_challenges")
      .insert({ nonce: input.nonce, device_id: device.id });

    return { deviceId: device.id, nonce: input.nonce };
  }

  async deleteExpiredChallenges(deviceId: string, nowIso: string): Promise<void> {
    await this.deps.supabase
      .from("device_challenges")
      .delete()
      .eq("device_id", deviceId)
      .lt("expires_at", nowIso);
  }

  async insertChallenge(deviceId: string, nonce: string): Promise<void> {
    await this.deps.supabase
      .from("device_challenges")
      .insert({ nonce, device_id: deviceId });
  }

  async findChallengeByNonce(nonce: string): Promise<DeviceChallengeRecord | null> {
    const { data } = await this.deps.supabase
      .from("device_challenges")
      .select("nonce, device_id, expires_at, used_at")
      .eq("nonce", nonce)
      .maybeSingle();
    return (data ?? null) as DeviceChallengeRecord | null;
  }

  async consumeChallengeAtomic(nonce: string, nowIso: string): Promise<boolean> {
    const { data } = await this.deps.supabase
      .from("device_challenges")
      .update({ used_at: nowIso })
      .eq("nonce", nonce)
      .is("used_at", null)
      .select("nonce")
      .maybeSingle();
    return Boolean(data);
  }

  async deleteChallenge(nonce: string): Promise<void> {
    await this.deps.supabase.from("device_challenges").delete().eq("nonce", nonce);
  }

  async bindDeviceAndUnclaimedArtifacts(input: {
    userId: string;
    deviceId: string;
    anonToken: string | null;
    nowIso: string;
  }): Promise<void> {
    const { userId, deviceId, anonToken, nowIso } = input;

    await this.deps.supabase
      .from("devices")
      .update({ user_id: userId, last_seen_at: nowIso })
      .eq("id", deviceId);

    const aFilters: string[] = [];
    const bFilters: string[] = [];
    if (isSafeFilterValue(anonToken)) {
      aFilters.push(`anon_token_a.eq.${anonToken}`);
      bFilters.push(`anon_token_b.eq.${anonToken}`);
    }
    if (isSafeFilterValue(deviceId)) {
      aFilters.push(`device_a.eq.${deviceId}`);
      bFilters.push(`device_b.eq.${deviceId}`);
    }

    if (aFilters.length) {
      const { data: chatsA } = await this.deps.supabase
        .from("chats")
        .select("id, participant_a_id, participant_b_id, bound_at")
        .or(aFilters.join(","))
        .is("participant_a_id", null);
      for (const c of chatsA ?? []) {
        await this.deps.supabase
          .from("chats")
          .update({
            participant_a_id: userId,
            device_a: deviceId,
            bound_at: c.participant_b_id != null ? nowIso : c.bound_at,
          })
          .eq("id", c.id)
          .is("participant_a_id", null);
      }
    }

    if (bFilters.length) {
      const { data: chatsB } = await this.deps.supabase
        .from("chats")
        .select("id, participant_a_id, participant_b_id")
        .or(bFilters.join(","))
        .is("participant_b_id", null);
      for (const c of chatsB ?? []) {
        await this.deps.supabase
          .from("chats")
          .update({
            participant_b_id: userId,
            device_b: deviceId,
            bound_at: c.participant_a_id != null ? nowIso : null,
          })
          .eq("id", c.id)
          .is("participant_b_id", null);
      }
    }

    if (anonToken) {
      await this.deps.supabase
        .from("qr_codes")
        .update({ owner_id: userId, owner_device_id: deviceId })
        .eq("owner_anon_token", anonToken)
        .eq("kind", "note")
        .is("owner_id", null);
      await this.deps.supabase
        .from("qr_codes")
        .update({ owner_id: userId })
        .eq("owner_anon_token", anonToken)
        .is("owner_id", null);
    }

    await this.deps.supabase
      .from("qr_codes")
      .update({ owner_id: userId })
      .eq("owner_device_id", deviceId)
      .is("owner_id", null);

    await this.deps.supabase
      .from("contact_requests")
      .update({ from_user: userId })
      .eq("from_device", deviceId)
      .is("from_user", null);
    await this.deps.supabase
      .from("contact_requests")
      .update({ to_user: userId })
      .eq("to_device", deviceId)
      .is("to_user", null);

    await this.deps.supabase
      .from("spaces")
      .update({ host_id: userId })
      .eq("host_device_id", deviceId)
      .is("host_id", null);

    await this.deps.supabase
      .from("pool_checkins")
      .update({ user_id: userId })
      .eq("device_id", deviceId)
      .is("user_id", null);

    await this.deps.supabase
      .from("push_subscriptions")
      .update({ user_id: userId })
      .eq("device_id", deviceId)
      .is("user_id", null);
  }

  async listUserDevices(
    userId: string,
  ): Promise<Array<{ id: string; last_seen_at: string | null }>> {
    const { data } = await this.deps.supabase
      .from("devices")
      .select("id, last_seen_at")
      .eq("user_id", userId)
      .order("last_seen_at", { ascending: false });
    return (data ?? []) as Array<{ id: string; last_seen_at: string | null }>;
  }

  async migrateDevicesIntoTarget(input: {
    userId: string;
    targetDeviceId: string;
    sourceDeviceIds: string[];
  }): Promise<number> {
    return await this.deps.migrateDevicesIntoTarget(input);
  }

  async reconcileContactQrsForUser(input: {
    userId: string;
    targetDeviceId: string;
    deviceIds: string[];
  }): Promise<void> {
    await this.deps.reconcileContactQrsForUser(input);
  }

  async detachBrowserDevicePushAndCheckins(deviceId: string): Promise<void> {
    await this.deps.supabase.from("push_subscriptions").delete().eq("device_id", deviceId);
    await this.deps.supabase.from("pool_checkins").delete().eq("device_id", deviceId);
  }

  async findOtherActiveUserDevice(
    userId: string,
    excludeDeviceId: string,
  ): Promise<string | null> {
    const { data } = await this.deps.supabase
      .from("devices")
      .select("id, last_seen_at")
      .eq("user_id", userId)
      .neq("id", excludeDeviceId)
      .order("last_seen_at", { ascending: false })
      .limit(1);
    return data?.[0]?.id ?? null;
  }

  async deleteAnonymousDeviceArtifacts(input: {
    verifiedDeviceId: string | null;
    anonTokensToCheck: string[];
  }): Promise<{
    deletedChatTargets: DeletedChatTarget[];
    deletedChats: number;
    deletedNotes: number;
    deletedSpaces: number;
  }> {
    const { verifiedDeviceId, anonTokensToCheck } = input;

    const deletedSpaceIds = new Set<string>();
    if (verifiedDeviceId) {
      const { data: anonSpaces } = await this.deps.supabase
        .from("spaces")
        .select("id, short_id, host_id")
        .eq("host_device_id", verifiedDeviceId)
        .is("host_id", null);
      for (const sp of anonSpaces ?? []) {
        if (sp.short_id === "open" || sp.host_id != null) continue;
        deletedSpaceIds.add(sp.id);
        await this.deps.cleanupPoolArtifacts(sp.id, sp.short_id).catch(() => {});
      }
    }

    const ownedQrIds = new Set<string>();
    if (verifiedDeviceId) {
      const { data: qrsByDev } = await this.deps.supabase
        .from("qr_codes")
        .select("id")
        .eq("owner_device_id", verifiedDeviceId)
        .is("owner_id", null);
      for (const q of qrsByDev ?? []) ownedQrIds.add(q.id);
    }
    for (const token of anonTokensToCheck) {
      const { data: qrsByTok } = await this.deps.supabase
        .from("qr_codes")
        .select("id")
        .eq("owner_anon_token", token)
        .is("owner_id", null)
        .is("owner_device_id", null);
      for (const q of qrsByTok ?? []) ownedQrIds.add(q.id);
    }

    const chatIds = new Set<string>();
    const deletedChatTargets: DeletedChatTarget[] = [];

    const maybeQueueChat = (c: {
      id: string;
      device_a: string | null;
      device_b: string | null;
      participant_a_id: string | null;
      participant_b_id: string | null;
    }) => {
      if (chatIds.has(c.id)) return;
      chatIds.add(c.id);
      deletedChatTargets.push({
        chatId: c.id,
        deviceIds: [c.device_a, c.device_b],
        userIds: [c.participant_a_id, c.participant_b_id],
      });
    };

    if (verifiedDeviceId) {
      const { data: chatsA } = await this.deps.supabase
        .from("chats")
        .select("id, device_a, device_b, participant_a_id, participant_b_id")
        .eq("device_a", verifiedDeviceId)
        .is("participant_a_id", null);
      for (const c of chatsA ?? []) maybeQueueChat(c);

      const { data: chatsB } = await this.deps.supabase
        .from("chats")
        .select("id, device_a, device_b, participant_a_id, participant_b_id")
        .eq("device_b", verifiedDeviceId)
        .is("participant_b_id", null);
      for (const c of chatsB ?? []) maybeQueueChat(c);
    }

    for (const token of anonTokensToCheck) {
      const { data: tokA } = await this.deps.supabase
        .from("chats")
        .select("id, device_a, device_b, participant_a_id, participant_b_id")
        .eq("anon_token_a", token)
        .is("participant_a_id", null);
      for (const c of tokA ?? []) {
        if (c.device_a == null || (verifiedDeviceId != null && c.device_a === verifiedDeviceId)) {
          maybeQueueChat(c);
        }
      }

      const { data: tokB } = await this.deps.supabase
        .from("chats")
        .select("id, device_a, device_b, participant_a_id, participant_b_id")
        .eq("anon_token_b", token)
        .is("participant_b_id", null);
      for (const c of tokB ?? []) {
        if (c.device_b == null || (verifiedDeviceId != null && c.device_b === verifiedDeviceId)) {
          maybeQueueChat(c);
        }
      }
    }

    if (ownedQrIds.size > 0) {
      const { data: qrChats } = await this.deps.supabase
        .from("chats")
        .select("id, device_a, device_b, participant_a_id, participant_b_id")
        .in("qr_code_id", Array.from(ownedQrIds))
        .is("participant_a_id", null);
      for (const c of qrChats ?? []) maybeQueueChat(c);
    }

    const chatIdList = Array.from(chatIds);
    if (chatIdList.length > 0) {
      await this.deps.supabase.from("messages").delete().in("chat_id", chatIdList);
      await this.deps.supabase.from("contact_requests").delete().in("chat_id", chatIdList);
      await this.deps.supabase.from("chats").delete().in("id", chatIdList);
    }

    const qrIdList = Array.from(ownedQrIds);
    if (qrIdList.length > 0) {
      await this.deps.supabase
        .from("qr_codes")
        .delete()
        .in("id", qrIdList)
        .is("owner_id", null);
    }

    if (verifiedDeviceId) {
      await this.deps.supabase
        .from("contact_requests")
        .delete()
        .eq("from_device", verifiedDeviceId)
        .is("from_user", null);
      await this.deps.supabase
        .from("contact_requests")
        .delete()
        .eq("to_device", verifiedDeviceId)
        .is("to_user", null);
      await this.deps.supabase
        .from("pool_checkins")
        .delete()
        .eq("device_id", verifiedDeviceId)
        .is("user_id", null);
      await this.deps.supabase
        .from("push_subscriptions")
        .delete()
        .eq("device_id", verifiedDeviceId)
        .is("user_id", null);
      await this.deps.supabase.from("pairing_codes").delete().eq("source_device", verifiedDeviceId);
      await this.deps.supabase
        .from("pairing_codes")
        .update({ claimed_by_device: null })
        .eq("claimed_by_device", verifiedDeviceId);
      await this.deps.supabase.from("device_challenges").delete().eq("device_id", verifiedDeviceId);
      await this.deps.supabase
        .from("devices")
        .delete()
        .eq("id", verifiedDeviceId)
        .is("user_id", null);
    }

    return {
      deletedChatTargets,
      deletedChats: chatIdList.length,
      deletedNotes: qrIdList.length,
      deletedSpaces: deletedSpaceIds.size,
    };
  }

  private async collectIds(
    table: "chats" | "qr_codes",
    column: string,
    value: string,
    into: Set<string>,
  ): Promise<void> {
    const { data } = await this.deps.supabase.from(table).select("id").eq(column, value);
    for (const row of data ?? []) {
      if (typeof row.id === "string" && row.id) into.add(row.id);
    }
  }

  async deleteAccountAndArtifacts(input: {
    userId: string;
    activeDeviceId: string | null;
    fallbackAnonToken: string | null;
  }): Promise<{
    ownedDeviceIds: string[];
    deletedChatTargets: DeletedChatTarget[];
    deletedChats: number;
    deletedSpaces: number;
    deletedNotes: number;
    deletedDevices: number;
    deletedEmail?: string | null;
  }> {
    const { userId, activeDeviceId, fallbackAnonToken } = input;
    const deviceIds = new Set<string>();
    const anonTokens = new Set<string>();

    const { data: userDevices } = await this.deps.supabase
      .from("devices")
      .select("id, user_id, legacy_anon_token")
      .eq("user_id", userId);

    for (const dev of userDevices ?? []) {
      if (dev.id) deviceIds.add(dev.id);
      if (dev.legacy_anon_token) anonTokens.add(dev.legacy_anon_token);
    }

    let verifiedDeviceAnonToken: string | null = null;
    if (activeDeviceId) {
      const { data: activeDev } = await this.deps.supabase
        .from("devices")
        .select("id, user_id, legacy_anon_token")
        .eq("id", activeDeviceId)
        .maybeSingle();
      if (activeDev && (!activeDev.user_id || activeDev.user_id === userId)) {
        deviceIds.add(activeDev.id);
        if (activeDev.legacy_anon_token) {
          anonTokens.add(activeDev.legacy_anon_token);
          verifiedDeviceAnonToken = activeDev.legacy_anon_token;
        }
      }
    }

    const fallbackUnboundToken =
      !verifiedDeviceAnonToken && fallbackAnonToken ? fallbackAnonToken : null;

    const ownedDeviceList = Array.from(deviceIds);
    const ownedAnonList = Array.from(anonTokens);

    const hostedSpaceMap = new Map<string, string>();
    const { data: spacesByUser } = await this.deps.supabase
      .from("spaces")
      .select("id, short_id")
      .eq("host_id", userId);
    for (const sp of spacesByUser ?? []) {
      if (sp.short_id !== "open") hostedSpaceMap.set(sp.id, sp.short_id);
    }
    for (const devId of ownedDeviceList) {
      const { data: spacesByDev } = await this.deps.supabase
        .from("spaces")
        .select("id, short_id")
        .eq("host_device_id", devId);
      for (const sp of spacesByDev ?? []) {
        if (sp.short_id !== "open") hostedSpaceMap.set(sp.id, sp.short_id);
      }
    }
    for (const [spaceId, shortId] of hostedSpaceMap.entries()) {
      await this.deps.cleanupPoolArtifacts(spaceId, shortId);
    }

    const visitorKeys = [`user:${userId}`, ...ownedDeviceList.map((id) => `device:${id}`)];
    await this.deps.supabase.from("pool_checkins").delete().eq("user_id", userId);
    await this.deps.supabase.from("pool_checkins").delete().in("visitor_key", visitorKeys);
    await this.deps.supabase.from("offer_redemptions").delete().eq("redeemed_by_user", userId);
    if (ownedDeviceList.length > 0) {
      await this.deps.supabase.from("pool_checkins").delete().in("device_id", ownedDeviceList);
      await this.deps.supabase
        .from("offer_redemptions")
        .delete()
        .in("redeemed_by_device", ownedDeviceList);
    }

    const ownedQrIds = new Set<string>();
    await this.collectIds("qr_codes", "owner_id", userId, ownedQrIds);
    for (const devId of ownedDeviceList) {
      await this.collectIds("qr_codes", "owner_device_id", devId, ownedQrIds);
    }
    for (const token of ownedAnonList) {
      const { data: qrRows } = await this.deps.supabase
        .from("qr_codes")
        .select("id, owner_id")
        .eq("owner_anon_token", token);
      for (const row of qrRows ?? []) {
        if (!row.owner_id || row.owner_id === userId) ownedQrIds.add(row.id);
      }
    }
    if (fallbackUnboundToken) {
      const { data: unboundQrRows } = await this.deps.supabase
        .from("qr_codes")
        .select("id")
        .eq("owner_anon_token", fallbackUnboundToken)
        .is("owner_id", null)
        .is("owner_device_id", null);
      for (const row of unboundQrRows ?? []) ownedQrIds.add(row.id);
    }

    const chatIds = new Set<string>();
    await this.collectIds("chats", "participant_a_id", userId, chatIds);
    await this.collectIds("chats", "participant_b_id", userId, chatIds);
    for (const devId of ownedDeviceList) {
      await this.collectIds("chats", "device_a", devId, chatIds);
      await this.collectIds("chats", "device_b", devId, chatIds);
    }
    for (const token of ownedAnonList) {
      const { data: chatsA } = await this.deps.supabase
        .from("chats")
        .select("id, participant_a_id")
        .eq("anon_token_a", token);
      for (const c of chatsA ?? []) {
        if (!c.participant_a_id || c.participant_a_id === userId) chatIds.add(c.id);
      }
      const { data: chatsB } = await this.deps.supabase
        .from("chats")
        .select("id, participant_b_id")
        .eq("anon_token_b", token);
      for (const c of chatsB ?? []) {
        if (!c.participant_b_id || c.participant_b_id === userId) chatIds.add(c.id);
      }
    }
    if (fallbackUnboundToken) {
      const { data: unboundA } = await this.deps.supabase
        .from("chats")
        .select("id")
        .eq("anon_token_a", fallbackUnboundToken)
        .is("participant_a_id", null)
        .is("device_a", null);
      for (const c of unboundA ?? []) chatIds.add(c.id);
      const { data: unboundB } = await this.deps.supabase
        .from("chats")
        .select("id")
        .eq("anon_token_b", fallbackUnboundToken)
        .is("participant_b_id", null)
        .is("device_b", null);
      for (const c of unboundB ?? []) chatIds.add(c.id);
    }
    for (const qrId of ownedQrIds) {
      await this.collectIds("chats", "qr_code_id", qrId, chatIds);
    }

    const chatIdList = Array.from(chatIds);
    const deletedChatTargets: DeletedChatTarget[] = [];
    if (chatIdList.length > 0) {
      const { data: chatTargetRows } = await this.deps.supabase
        .from("chats")
        .select("id, device_a, device_b, participant_a_id, participant_b_id")
        .in("id", chatIdList);
      const ownedDeviceSet = new Set(ownedDeviceList);
      for (const c of (chatTargetRows ?? []) as Array<{
        id: string;
        device_a: string | null;
        device_b: string | null;
        participant_a_id: string | null;
        participant_b_id: string | null;
      }>) {
        const peerDevices: Array<string | null> = [];
        const peerUsers: Array<string | null> = [];
        const isASelf =
          c.participant_a_id === userId || (c.device_a != null && ownedDeviceSet.has(c.device_a));
        const isBSelf =
          c.participant_b_id === userId || (c.device_b != null && ownedDeviceSet.has(c.device_b));
        if (!isASelf) {
          if (c.device_a) peerDevices.push(c.device_a);
          if (c.participant_a_id) peerUsers.push(c.participant_a_id);
        }
        if (!isBSelf) {
          if (c.device_b) peerDevices.push(c.device_b);
          if (c.participant_b_id) peerUsers.push(c.participant_b_id);
        }
        if (peerDevices.length > 0 || peerUsers.length > 0) {
          deletedChatTargets.push({
            chatId: c.id,
            deviceIds: peerDevices,
            userIds: peerUsers,
          });
        }
      }

      await this.deps.supabase.from("messages").delete().in("chat_id", chatIdList);
      await this.deps.supabase.from("contact_requests").delete().in("chat_id", chatIdList);
      await this.deps.supabase.from("chats").delete().in("id", chatIdList);
    }

    const qrIdList = Array.from(ownedQrIds);
    if (qrIdList.length > 0) {
      await this.deps.supabase.from("qr_codes").delete().in("id", qrIdList);
    }

    await this.deps.supabase.from("contact_requests").delete().eq("from_user", userId);
    await this.deps.supabase.from("contact_requests").delete().eq("to_user", userId);
    await this.deps.supabase.from("push_subscriptions").delete().eq("user_id", userId);

    if (ownedDeviceList.length > 0) {
      await this.deps.supabase.from("contact_requests").delete().in("from_device", ownedDeviceList);
      await this.deps.supabase.from("contact_requests").delete().in("to_device", ownedDeviceList);
      await this.deps.supabase.from("push_subscriptions").delete().in("device_id", ownedDeviceList);
      await this.deps.supabase.from("pairing_codes").delete().in("source_device", ownedDeviceList);
      await this.deps.supabase
        .from("pairing_codes")
        .delete()
        .in("claimed_by_device", ownedDeviceList);
      await this.deps.supabase.from("device_challenges").delete().in("device_id", ownedDeviceList);
      await this.deps.supabase.from("devices").delete().in("id", ownedDeviceList);
    }

    const { error: devDelErr } = await this.deps.supabase
      .from("devices")
      .delete()
      .eq("user_id", userId);
    if (devDelErr) {
      console.error("[account/delete] Failed to delete devices:", devDelErr);
    }

    const { error: profDelErr } = await this.deps.supabase
      .from("profiles")
      .delete()
      .eq("id", userId);
    if (profDelErr) {
      console.error("[account/delete] Failed to delete profile:", profDelErr);
    }

    if (this.deps.hasConfiguredAdmin()) {
      try {
        const { data: files } = await this.deps.supabase.storage
          .from("profile-photos")
          .list(userId, { limit: 1000 });
        if (files && files.length > 0) {
          const paths = files.map((f: { name: string }) => `${userId}/${f.name}`);
          await this.deps.supabase.storage.from("profile-photos").remove(paths);
        }
      } catch {
        // Non-fatal if bucket does not exist or has no objects
      }
    }

    let deletedEmail: string | null = null;
    if (this.deps.deletePortableUser) {
      try {
        const deleted = await this.deps.deletePortableUser(userId);
        deletedEmail = deleted.email ?? null;
      } catch (err) {
        console.error("[account/delete] Failed to delete portable user:", err);
        throw new InternalError("Could not complete account deletion. Please try again.");
      }
    }

    if (this.deps.hasConfiguredAdmin()) {
      // Best-effort cleanup of legacy Supabase auth.users row if present
      await this.deps.supabase.auth.admin.deleteUser(userId).catch(() => {});
    }

    return {
      ownedDeviceIds: ownedDeviceList,
      deletedChatTargets,
      deletedChats: chatIdList.length,
      deletedSpaces: hostedSpaceMap.size,
      deletedNotes: qrIdList.length,
      deletedDevices: ownedDeviceList.length,
      deletedEmail,
    };
  }
}
