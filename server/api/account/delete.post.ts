import { accountDeleteInputSchema, type AccountDeleteOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";
import { clearDeviceCookie } from "../../utils/device-session";
import { resolveIdentity } from "../../utils/identity";

export default defineEventHandler(async (event): Promise<AccountDeleteOutput> => {
  await enforceRateLimit(event, "account:delete", 5, 60_000);
  const auth = await requireAuth(event, { disableCookieCache: true });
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
    clearDeviceCookie(event);
    return result;
  } catch (err) {
    handleDomainError(err, event);
  }
});
