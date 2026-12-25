import { consoleAuditLogsListInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:audit:list", 60, 60_000);
  const data = await readValidatedBodySafe(event, consoleAuditLogsListInputSchema, {
    allowEmpty: true,
  });
  try {
    return await getBackendServices().adminConsole.listAuditLogs(data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
