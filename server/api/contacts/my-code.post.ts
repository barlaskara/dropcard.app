import { contactMyCodeInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, contactMyCodeInputSchema, { allowEmpty: true });
  const identity = await requireIdentity(event);
  try {
    return await getBackendServices().contacts.getOrCreateMyCode(identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
