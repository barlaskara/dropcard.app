import { chatSendInputSchema, type ChatSendOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<ChatSendOutput> => {
  await enforceRateLimit(event, "chats:send", 40, 60_000);
  const data = await readValidatedBodySafe(event, chatSendInputSchema, {
    fallbackMessage: "Invalid message.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().chats.send(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
