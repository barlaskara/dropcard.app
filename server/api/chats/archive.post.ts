import { chatArchiveInputSchema, type ChatArchiveOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<ChatArchiveOutput> => {
  await enforceRateLimit(event, "chats:archive", 40, 60_000);
  const data = await readValidatedBodySafe(event, chatArchiveInputSchema, {
    fallbackMessage: "Invalid archive chat request.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().chats.archive(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
