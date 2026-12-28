import process from "node:process";
import type { AuthSessionOutput } from "@dropnote/contracts";
import { getOptionalAuth } from "../../utils/auth";
import { getDbPool, hasConfiguredDatabase } from "../../utils/db";
import {
  isHostModeEnabledForEmail,
  isRadarSpacesEnabledForEmail,
} from "../../utils/feature-gates";
import { resolveDropNoteRuntimeEnv } from "../../utils/runtime-env";

export default defineEventHandler(async (event): Promise<AuthSessionOutput> => {
  const auth = await getOptionalAuth(event);
  const runtimeEnv = resolveDropNoteRuntimeEnv(process.env);
  const radarSpaces = isRadarSpacesEnabledForEmail(auth?.email, runtimeEnv);
  const hostMode = isHostModeEnabledForEmail(auth?.email, runtimeEnv);

  if (!auth) {
    return {
      authenticated: false,
      user: null,
      features: { radarSpaces, hostMode },
    };
  }

  let passkeyCount = 0;
  let radarEnabled = false;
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

    try {
      const res = await getDbPool().query(
        `SELECT radar_enabled FROM public.users WHERE id = $1::uuid LIMIT 1`,
        [auth.userId],
      );
      radarEnabled = Boolean(
        (res.rows[0] as { radar_enabled?: boolean } | undefined)?.radar_enabled,
      );
    } catch {
      radarEnabled = false;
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
      radarEnabled,
    },
    features: { radarSpaces, hostMode },
  };
});
