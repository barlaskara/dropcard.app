import { chatLeaveInputSchema, type ChatLeaveOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<ChatLeaveOutput> => {
  await enforceRateLimit(event, "chats:leave", 20, 60_000);
  const data = await readValidatedBodySafe(event, chatLeaveInputSchema, {
    fallbackMessage: "Invalid leave chat request.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().chats.leave(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
