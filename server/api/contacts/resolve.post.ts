import { contactResolveInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, "contacts:resolve", 30, 60_000);
  const data = await readValidatedBodySafe(event, contactResolveInputSchema);
  const identity = await resolveIdentity(event, data.anonToken);
  try {
    return await getBackendServices().contacts.resolve(identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
