import { safetyBlockInputSchema, type SafetyBlockOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<SafetyBlockOutput> => {
  await enforceRateLimit(event, "safety:block", 20, 60_000);
  const data = await readValidatedBodySafe(event, safetyBlockInputSchema, {
    fallbackMessage: "Invalid block request.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().safety.block(identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
