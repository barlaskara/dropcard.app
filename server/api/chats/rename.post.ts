import { chatRenameInputSchema, type ChatRenameOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<ChatRenameOutput> => {
  await enforceRateLimit(event, "chats:rename", 30, 60_000);
  const data = await readValidatedBodySafe(event, chatRenameInputSchema, {
    fallbackMessage: "Invalid chat title.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().chats.rename(data, identity);
  } catch (err) {
    handleDomainError(err, event);
  }
});
