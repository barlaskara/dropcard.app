import type { HostAuthSessionOutput } from "@dropnote/contracts";
import { getBackendServices } from "../../utils/container";
import { getDbPool, hasConfiguredDatabase } from "../../utils/db";
import { getOptionalHostAuth } from "../../utils/plane-auth";

export default defineEventHandler(async (event): Promise<HostAuthSessionOutput> => {
  const hostAuth = await getOptionalHostAuth(event);
  if (!hostAuth) {
    return { authenticated: false, user: null, organization: null };
  }

  let passkeyCount = 0;
  if (hasConfiguredDatabase()) {
    try {
      const res = await getDbPool().query(
        `SELECT COUNT(*)::int AS cnt FROM public.host_passkeys WHERE user_id = $1`,
        [hostAuth.hostUserId],
      );
      passkeyCount = Number((res.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0);
    } catch {
      passkeyCount = 0;
    }
  }

  const organization = await getBackendServices()
    .hostPortal.getOrgByHostUser(hostAuth.hostUserId)
    .catch(() => null);

  return {
    authenticated: true,
    user: {
      id: hostAuth.hostUserId,
      email: hostAuth.email,
      name: hostAuth.name,
      hasPasskey: passkeyCount > 0,
      passkeyCount,
    },
    organization,
  };
});
