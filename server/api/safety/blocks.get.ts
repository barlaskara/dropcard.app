import type { SafetyBlocksListOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<SafetyBlocksListOutput> => {
  await enforceRateLimit(event, "safety:blocks", 30, 60_000);
  const identity = await requireIdentity(event);
  try {
    return await getBackendServices().safety.listBlocks(identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
