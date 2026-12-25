import type { ConsoleAuthSessionOutput } from "@dropnote/contracts";
import { getDbPool, hasConfiguredDatabase } from "../../utils/db";
import { getOptionalConsoleAuth } from "../../utils/plane-auth";
import { enforceRateLimit } from "../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleAuthSessionOutput> => {
  await enforceRateLimit(event, "console-auth:session", 60, 60_000);
  const admin = await getOptionalConsoleAuth(event);
  if (!admin) {
    return { authenticated: false, admin: null };
  }

  let passkeyCount = 0;
  if (hasConfiguredDatabase()) {
    try {
      const res = await getDbPool().query(
        `SELECT COUNT(*)::int AS cnt FROM public.console_passkeys WHERE user_id = $1`,
        [admin.adminUserId],
      );
      passkeyCount = Number((res.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0);
    } catch {
      passkeyCount = 0;
    }
  }

  return {
    authenticated: true,
    admin: {
      id: admin.adminUserId,
      email: admin.email,
      role: admin.role,
      hasPasskey: passkeyCount > 0,
      passkeyCount,
    },
  };
});
