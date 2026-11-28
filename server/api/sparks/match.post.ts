import { noteMatchInputSchema, type NoteMatchOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<NoteMatchOutput> => {
  enforceRateLimit(event, "sparks:match", 60, 60_000);
  const data = await readValidatedBodySafe(event, noteMatchInputSchema, {
    fallbackMessage: "Invalid match request.",
  });
  try {
    return await getBackendServices().notes.match(data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
