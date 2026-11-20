import { computeAccountBalances } from "../../utils/spaces";
import { DEFAULT_MAX_AGE, DEFAULT_MIN_AGE, DEFAULT_RADAR_RADIUS_KM } from "~~/shared/matchbox/types";

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const [{ data }, account] = await Promise.all([
    supabaseAdmin
      .from("profiles")
      .select("id, first_name, age, photo_url, gender, bio, cartoon_url, avatar_mode, interests")
      .eq("id", auth.userId)
      .maybeSingle(),
    computeAccountBalances(auth.userId),
  ]);

  const meta = account.latestMeta;
  const location =
    typeof meta.lat === "number" && typeof meta.lng === "number"
      ? {
          lat: meta.lat,
          lng: meta.lng,
          label: meta.locationLabel || "Current area",
        }
      : null;

  return {
    id: auth.userId,
    first_name: data?.first_name ?? null,
    age: data?.age ?? null,
    photo_url: data?.photo_url ?? null,
    gender: data?.gender ?? null,
    bio: data?.bio ?? null,
    cartoon_url: data?.cartoon_url ?? null,
    interests: Array.isArray(data?.interests) ? data.interests : ([] as string[]),
    avatar_mode: data?.avatar_mode === "photo" && data?.photo_url ? "photo" : "cartoon",
    avatar_config: meta.avatarConfig ?? null,
    anonymity: meta.anonymity ?? 0.2,
    balance: account.balance,
    location,
    radiusKm: meta.radiusKm ?? DEFAULT_RADAR_RADIUS_KM,
    joinedSpaceIds: meta.joinedSpaceIds ?? ["open"],
    activeSpaceIds: meta.activeSpaceIds ?? ["open"],
    filters: {
      genders: meta.filterGenders ?? [],
      minAge: meta.filterMinAge ?? DEFAULT_MIN_AGE,
      maxAge: meta.filterMaxAge ?? DEFAULT_MAX_AGE,
    },
  };
});
