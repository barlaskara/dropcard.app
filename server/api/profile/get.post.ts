import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  try {
    return await getBackendServices().profile.get(auth.userId);
  } catch (err) {
    handleDomainError(err, event);
  }
});
