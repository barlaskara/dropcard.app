import { contactKeepInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, contactKeepInputSchema);
  const identity = await requireIdentity(event);
  try {
    return await getBackendServices().contacts.setKeep(identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
