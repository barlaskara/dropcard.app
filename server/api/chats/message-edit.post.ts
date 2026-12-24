import { chatEditMessageInputSchema, type ChatEditMessageOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<ChatEditMessageOutput> => {
  await enforceRateLimit(event, "chats:message-edit", 30, 60_000);
  const data = await readValidatedBodySafe(event, chatEditMessageInputSchema, {
    fallbackMessage: "Invalid message edit request.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().chats.editMessage(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
