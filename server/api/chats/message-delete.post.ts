import { chatDeleteMessageInputSchema, type ChatDeleteMessageOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<ChatDeleteMessageOutput> => {
  await enforceRateLimit(event, "chats:message-delete", 30, 60_000);
  const data = await readValidatedBodySafe(event, chatDeleteMessageInputSchema, {
    fallbackMessage: "Invalid message delete request.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().chats.deleteMessage(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
