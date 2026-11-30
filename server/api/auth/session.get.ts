import type { AuthSessionOutput } from "@dropnote/contracts";
import { getOptionalAuth } from "../../utils/auth";
import { getDbPool, hasConfiguredDatabase } from "../../utils/db";

export default defineEventHandler(async (event): Promise<AuthSessionOutput> => {
  const auth = await getOptionalAuth(event);
  if (!auth) {
    return { authenticated: false, user: null };
  }

  let passkeyCount = 0;
  if (hasConfiguredDatabase()) {
    try {
      const res = await getDbPool().query(
        `SELECT COUNT(*)::int AS cnt FROM public.user_passkeys WHERE user_id = $1`,
        [auth.userId],
      );
      passkeyCount = Number((res.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0);
    } catch {
      passkeyCount = 0;
    }
  }

  return {
    authenticated: true,
    user: {
      id: auth.userId,
      email: auth.email ?? "",
      role: auth.role,
      hasPasskey: passkeyCount > 0,
      passkeyCount,
    },
  };
});
