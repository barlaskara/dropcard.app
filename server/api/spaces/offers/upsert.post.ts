import { spaceOfferUpsertInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  await enforceRateLimit(event, "spaces:offers:upsert", 20, 60_000);
  const data = await readValidatedBodySafe(event, spaceOfferUpsertInputSchema);
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().radar.upsertOfferItem(
      auth.userId,
      { deviceId: identity.deviceId, role: auth.role },
      data,
    );
  } catch (err) {
    handleDomainError(err, event);
  }
});
