import { spaceSnapshotInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, spaceSnapshotInputSchema, { allowEmpty: true });
  const identity = await resolveIdentity(event, data.anonToken);
  try {
    return await getBackendServices().radar.snapshot(auth.userId, identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
