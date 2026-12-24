import { noteCreateInputSchema, type NoteCreateOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<NoteCreateOutput> => {
  await enforceRateLimit(event, "sparks:create", 20, 60_000);
  const data = await readValidatedBodySafe(event, noteCreateInputSchema, {
    fallbackMessage: "Invalid note payload.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().notes.create(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
