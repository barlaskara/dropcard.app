import { noteMatchInputSchema, type NoteMatchOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<NoteMatchOutput> => {
  await enforceRateLimit(event, "sparks:match", 60, 60_000);
  const data = await readValidatedBodySafe(event, noteMatchInputSchema, {
    fallbackMessage: "Invalid match request.",
  });
  const identity = await resolveIdentity(event, data.anonToken);
  try {
    return await getBackendServices().notes.match(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
