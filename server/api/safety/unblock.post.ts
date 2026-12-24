import { safetyUnblockInputSchema, type SafetyUnblockOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<SafetyUnblockOutput> => {
  await enforceRateLimit(event, "safety:unblock", 20, 60_000);
  const data = await readValidatedBodySafe(event, safetyUnblockInputSchema, {
    fallbackMessage: "Invalid unblock request.",
  });
  const identity = await requireIdentity(event);
  try {
    return await getBackendServices().safety.unblock(identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
