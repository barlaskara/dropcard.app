import { deviceChallengeInputSchema, type DeviceChallengeOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<DeviceChallengeOutput> => {
  await enforceRateLimit(event, "device:challenge", 20, 60_000);
  const data = await readValidatedBodySafe(event, deviceChallengeInputSchema);
  try {
    return await getBackendServices().identity.challenge(data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
