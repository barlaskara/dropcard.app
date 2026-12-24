import { safetyReportInputSchema, type SafetyReportOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<SafetyReportOutput> => {
  await enforceRateLimit(event, "safety:report", 12, 60_000);
  const data = await readValidatedBodySafe(event, safetyReportInputSchema, {
    fallbackMessage: "Invalid safety report payload.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().safety.report(identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
