import { noteClaimInputSchema, type NoteClaimOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<NoteClaimOutput> => {
  await enforceRateLimit(event, "sparks:claim", 25, 60_000);
  const data = await readValidatedBodySafe(event, noteClaimInputSchema, {
    fallbackMessage: "Invalid claim request.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().notes.claim(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
