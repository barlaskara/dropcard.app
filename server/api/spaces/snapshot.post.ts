import { spaceSnapshotInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  await enforceRateLimit(event, "spaces:snapshot", 60, 60_000);
  const data = await readValidatedBodySafe(event, spaceSnapshotInputSchema, { allowEmpty: true });
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().radar.snapshot(auth.userId, identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
