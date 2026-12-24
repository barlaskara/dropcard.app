import { chatBatchLeaveInputSchema, type ChatBatchLeaveOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<ChatBatchLeaveOutput> => {
  await enforceRateLimit(event, "chats:batch-leave", 20, 60_000);
  const data = await readValidatedBodySafe(event, chatBatchLeaveInputSchema, {
    fallbackMessage: "Invalid batch delete chat request.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().chats.batchLeave(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
