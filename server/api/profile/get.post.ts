import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  try {
    return await getBackendServices().profile.get(auth.userId);
  } catch (err) {
    handleDomainError(err, event);
  }
});
