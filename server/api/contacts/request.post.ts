import { contactRequestInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, "contacts:request", 20, 60_000);
  const data = await readValidatedBodySafe(event, contactRequestInputSchema);
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().contacts.sendRequest(identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
