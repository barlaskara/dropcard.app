import type { HostOrgUpsertInput, PoolOfferInputDto } from "@dropnote/contracts";
import { ConflictError } from "../../../kernel/errors";
import type { RadarSpaceOfferRow, RadarSpaceRecord } from "../../radar";
import type {
  HostOrganizationRow,
  HostPortalRepository,
} from "../ports/HostPortalRepository";

export class InMemoryHostPortalRepository implements HostPortalRepository {
  orgs = new Map<string, HostOrganizationRow>();
  spaces = new Map<string, RadarSpaceRecord>();
  offers = new Map<string, RadarSpaceOfferRow[]>();
  liveCheckins = new Map<string, number>();

  async findOrgByHostUserId(hostUserId: string): Promise<HostOrganizationRow | null> {
    for (const org of this.orgs.values()) {
      if (org.owner_host_user_id === hostUserId) return org;
    }
    return null;
  }

  async upsertOrg(hostUserId: string, input: HostOrgUpsertInput): Promise<HostOrganizationRow> {
    const existing = await this.findOrgByHostUserId(hostUserId);
    const nowIso = new Date().toISOString();
    if (existing) {
      const updated: HostOrganizationRow = {
        ...existing,
        business_name: input.businessName.trim(),
        business_type: input.businessType,
        address_line: input.addressLine?.trim() || null,
        city: input.city?.trim() || null,
        country: (input.country ?? existing.country).toUpperCase(),
        website_url: input.websiteUrl ?? null,
        contact_phone: input.contactPhone?.trim() || null,
        tax_or_reg_id: input.taxOrRegId?.trim() || null,
        plan_tier: input.planTier ?? existing.plan_tier,
        pos_provider: input.posProvider?.trim() || null,
        erp_external_ref: input.erpExternalRef?.trim() || null,
        updated_at: nowIso,
      };
      this.orgs.set(existing.id, updated);
      return updated;
    }

    const created: HostOrganizationRow = {
      id: crypto.randomUUID(),
      owner_host_user_id: hostUserId,
      business_name: input.businessName.trim(),
      business_type: input.businessType,
      address_line: input.addressLine?.trim() || null,
      city: input.city?.trim() || null,
      country: (input.country ?? "CH").toUpperCase(),
      website_url: input.websiteUrl ?? null,
      contact_phone: input.contactPhone?.trim() || null,
      tax_or_reg_id: input.taxOrRegId?.trim() || null,
      plan_tier: input.planTier ?? "starter",
      subscription_status: "trialing",
      verification_status: "unverified",
      verified_at: null,
      verified_by_email: null,
      verification_note: null,
      pos_provider: input.posProvider?.trim() || null,
      erp_external_ref: input.erpExternalRef?.trim() || null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.orgs.set(created.id, created);
    return created;
  }

  async listOrgSpaces(orgId: string): Promise<RadarSpaceRecord[]> {
    return Array.from(this.spaces.values())
      .filter((s) => s.host_org_id === orgId)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }

  async findOrgSpaceByShortId(orgId: string, shortId: string): Promise<RadarSpaceRecord | null> {
    const clean = shortId.trim().toLowerCase();
    for (const s of this.spaces.values()) {
      if (s.host_org_id === orgId && s.short_id.toLowerCase() === clean) return s;
    }
    return null;
  }

  async createOrgSpace(input: {
    orgId: string;
    hostPortalUserId: string;
    shortId: string;
    name: string;
    category: HostOrganizationRow["business_type"];
    description: string;
    lat: number | null;
    lng: number | null;
    radiusM: number;
    discoverableOnMap: boolean;
    requirePreapproval: boolean;
    checkinTtlMinutes: number;
    endsAt: string | null;
  }): Promise<RadarSpaceRecord> {
    const clean = input.shortId.trim().toLowerCase();
    for (const s of this.spaces.values()) {
      if (s.short_id.toLowerCase() === clean) {
        throw new ConflictError("That space code is already taken.");
      }
    }
    const row: RadarSpaceRecord = {
      id: crypto.randomUUID(),
      short_id: clean,
      name: input.name,
      category: input.category,
      description: input.description,
      host_id: null,
      host_device_id: null,
      host_org_id: input.orgId,
      lat: input.lat,
      lng: input.lng,
      radius_m: input.radiusM,
      discoverable_on_map: input.discoverableOnMap,
      require_preapproval: input.requirePreapproval,
      feed_paused: false,
      checkin_ttl_minutes: input.checkinTtlMinutes,
      last_cleared_at: null,
      active: true,
      ends_at: input.endsAt,
      created_at: new Date().toISOString(),
    };
    this.spaces.set(row.id, row);
    return row;
  }

  async updateSpaceSettings(
    spaceId: string,
    patch: {
      name?: string;
      category?: HostOrganizationRow["business_type"];
      description?: string;
      lat?: number | null;
      lng?: number | null;
      radius_m?: number;
      discoverable_on_map?: boolean;
      require_preapproval?: boolean;
      feed_paused?: boolean;
      checkin_ttl_minutes?: number;
      ends_at?: string | null;
    },
  ): Promise<RadarSpaceRecord | null> {
    const found = this.spaces.get(spaceId);
    if (!found) return null;
    const updated: RadarSpaceRecord = { ...found, ...patch };
    this.spaces.set(spaceId, updated);
    return updated;
  }

  async setSpaceActive(spaceId: string, active: boolean): Promise<void> {
    const found = this.spaces.get(spaceId);
    if (found) found.active = active;
  }

  async clearSpace(spaceId: string, nowIso: string): Promise<{ clearedCheckins: number; clearedPosts: number }> {
    const found = this.spaces.get(spaceId);
    if (found) found.last_cleared_at = nowIso;
    const clearedCheckins = this.liveCheckins.get(spaceId) ?? 0;
    this.liveCheckins.set(spaceId, 0);
    return { clearedCheckins, clearedPosts: 0 };
  }

  async deleteSpace(spaceId: string): Promise<void> {
    this.spaces.delete(spaceId);
    this.offers.delete(spaceId);
  }

  async findOffersBySpaceIds(spaceIds: string[]): Promise<Map<string, RadarSpaceOfferRow[]>> {
    const map = new Map<string, RadarSpaceOfferRow[]>();
    for (const sid of spaceIds) {
      map.set(sid, [...(this.offers.get(sid) ?? [])]);
    }
    return map;
  }

  async countLiveCheckinsBySpaceIds(
    spaceIds: string[],
  ): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    for (const sid of spaceIds) {
      map.set(sid, this.liveCheckins.get(sid) ?? 0);
    }
    return map;
  }

  async upsertOffer(spaceId: string, offer: PoolOfferInputDto): Promise<RadarSpaceOfferRow> {
    const list = this.offers.get(spaceId) ?? [];
    if (offer.id) {
      const idx = list.findIndex((o) => o.id === offer.id);
      if (idx !== -1) {
        const next: RadarSpaceOfferRow = {
          ...list[idx]!,
          title: offer.title,
          discount_label: offer.discountLabel,
          code: offer.code.toUpperCase(),
          terms: offer.terms,
          active: offer.active,
          trigger_type: offer.triggerType ?? "pair_match",
          max_redemptions: offer.maxRedemptions ?? null,
          expires_at: offer.expiresAt ?? null,
        };
        list[idx] = next;
        this.offers.set(spaceId, list);
        return next;
      }
    }

    const created: RadarSpaceOfferRow = {
      id: crypto.randomUUID(),
      space_id: spaceId,
      title: offer.title,
      discount_label: offer.discountLabel,
      code: offer.code.toUpperCase(),
      terms: offer.terms,
      active: offer.active,
      trigger_type: offer.triggerType ?? "pair_match",
      max_redemptions: offer.maxRedemptions ?? null,
      expires_at: offer.expiresAt ?? null,
      redemptions_count: 0,
    };
    this.offers.set(spaceId, [...list, created]);
    return created;
  }

  async deleteOffer(spaceId: string, offerId: string): Promise<void> {
    const list = this.offers.get(spaceId) ?? [];
    this.offers.set(
      spaceId,
      list.filter((o) => o.id !== offerId),
    );
  }
}
