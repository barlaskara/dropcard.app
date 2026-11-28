import { noteUpdateInputSchema, type NoteUpdateOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<NoteUpdateOutput> => {
  const data = await readValidatedBodySafe(event, noteUpdateInputSchema, {
    fallbackMessage: "Invalid update request.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().notes.update(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
