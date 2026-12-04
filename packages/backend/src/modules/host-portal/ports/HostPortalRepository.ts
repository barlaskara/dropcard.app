import type {
  HostBusinessTypeDto,
  HostOrgUpsertInput,
  HostPlanTierDto,
  HostSubscriptionStatusDto,
  HostVerificationStatusDto,
  PoolOfferInputDto,
} from "@dropnote/contracts";
import type { RadarSpaceOfferRow, RadarSpaceRecord } from "../../radar";

export interface HostOrganizationRow {
  id: string;
  owner_host_user_id: string;
  business_name: string;
  business_type: HostBusinessTypeDto;
  address_line: string | null;
  city: string | null;
  country: string;
  website_url: string | null;
  contact_phone: string | null;
  tax_or_reg_id: string | null;
  plan_tier: HostPlanTierDto;
  subscription_status: HostSubscriptionStatusDto;
  verification_status: HostVerificationStatusDto;
  verified_at: string | null;
  verified_by_email: string | null;
  verification_note: string | null;
  pos_provider: string | null;
  erp_external_ref: string | null;
  created_at: string;
  updated_at: string;
}

export interface HostPortalRepository {
  findOrgByHostUserId(hostUserId: string): Promise<HostOrganizationRow | null>;
  upsertOrg(hostUserId: string, input: HostOrgUpsertInput): Promise<HostOrganizationRow>;
  listOrgSpaces(orgId: string): Promise<RadarSpaceRecord[]>;
  findOrgSpaceByShortId(orgId: string, shortId: string): Promise<RadarSpaceRecord | null>;
  createOrgSpace(input: {
    orgId: string;
    hostPortalUserId: string;
    shortId: string;
    name: string;
    category: HostBusinessTypeDto;
    description: string;
    lat: number | null;
    lng: number | null;
    radiusM: number;
    discoverableOnMap: boolean;
    requirePreapproval: boolean;
    checkinTtlMinutes: number;
    endsAt: string | null;
  }): Promise<RadarSpaceRecord>;
  updateSpaceSettings(
    spaceId: string,
    patch: {
      name?: string;
      category?: HostBusinessTypeDto;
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
  ): Promise<RadarSpaceRecord | null>;
  setSpaceActive(spaceId: string, active: boolean): Promise<void>;
  clearSpace(spaceId: string, nowIso: string): Promise<{ clearedCheckins: number; clearedPosts: number }>;
  deleteSpace(spaceId: string): Promise<void>;
  findOffersBySpaceIds(spaceIds: string[]): Promise<Map<string, RadarSpaceOfferRow[]>>;
  countLiveCheckinsBySpaceIds(
    spaceIds: string[],
    sinceIso: string,
    nowIso: string,
  ): Promise<Map<string, number>>;
  upsertOffer(spaceId: string, offer: PoolOfferInputDto): Promise<RadarSpaceOfferRow>;
  deleteOffer(spaceId: string, offerId: string): Promise<void>;
}
