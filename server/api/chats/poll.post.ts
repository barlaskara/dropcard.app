import { chatPollInputSchema, type ChatPollOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<ChatPollOutput> => {
  await enforceRateLimit(event, "chats:poll", 90, 60_000);
  const data = await readValidatedBodySafe(event, chatPollInputSchema, {
    fallbackMessage: "Invalid poll request.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().chats.poll(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
