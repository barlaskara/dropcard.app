import { contactRespondInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, contactRespondInputSchema);
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().contacts.respond(identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
