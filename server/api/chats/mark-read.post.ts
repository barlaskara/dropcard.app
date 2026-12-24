import { chatMarkReadInputSchema, type ChatMarkReadOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<ChatMarkReadOutput> => {
  await enforceRateLimit(event, "chats:mark-read", 60, 60_000);
  const data = await readValidatedBodySafe(event, chatMarkReadInputSchema, {
    fallbackMessage: "Invalid read cursor request.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().chats.markRead(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
