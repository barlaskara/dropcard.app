import { chatGetInputSchema, type ChatGetOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<ChatGetOutput> => {
  await enforceRateLimit(event, "chats:get", 60, 60_000);
  const data = await readValidatedBodySafe(event, chatGetInputSchema, {
    fallbackMessage: "Invalid chat ID.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().chats.get(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
