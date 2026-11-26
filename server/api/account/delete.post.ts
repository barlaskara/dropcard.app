import { deleteCookie } from "h3";
import { accountDeleteInputSchema, type AccountDeleteOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";
import { DEVICE_COOKIE } from "../../utils/device-session";
import { resolveIdentity } from "../../utils/identity";

export default defineEventHandler(async (event): Promise<AccountDeleteOutput> => {
  enforceRateLimit(event, "account:delete", 5, 60_000);
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, accountDeleteInputSchema, {
    fallbackMessage: "Type DELETE to confirm account deletion.",
  });
  const identity = await resolveIdentity(event, data.anonToken);

  try {
    const result = await getBackendServices().identity.deleteAccount({
      userId: auth.userId,
      identity,
      fallbackAnonToken: data.anonToken ?? null,
    });
    deleteCookie(event, DEVICE_COOKIE, { path: "/" });
    return result;
  } catch (err) {
    handleDomainError(err, event);
  }
});
