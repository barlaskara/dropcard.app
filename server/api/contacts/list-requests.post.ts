import { contactListRequestsInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, contactListRequestsInputSchema, {
    allowEmpty: true,
  });
  const identity = await resolveIdentity(event, data.anonToken);
  try {
    return await getBackendServices().contacts.listRequests(identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
