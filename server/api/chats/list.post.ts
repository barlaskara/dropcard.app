import { chatListInputSchema, type ChatListOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<ChatListOutput> => {
  await enforceRateLimit(event, "chats:list", 60, 60_000);
  const data = await readValidatedBodySafe(event, chatListInputSchema, { allowEmpty: true });
  const identity = await resolveIdentity(event, data.anonToken);
  try {
    return await getBackendServices().chats.list(identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
