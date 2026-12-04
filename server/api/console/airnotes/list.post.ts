import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";

export default defineEventHandler(async (event) => {
  await requireConsoleAuth(event);
  try {
    return await getBackendServices().adminConsole.listPublicAirNotes();
  } catch (err) {
    handleDomainError(err, event);
  }
});
