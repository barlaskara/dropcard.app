import process from "node:process";
import { createError, defineEventHandler } from "h3";
import { getOptionalAuth } from "../utils/auth";
import { evaluateFeatureGatePolicy, isRadarSpacesApiPath } from "../utils/feature-gates";
import { resolveDropNoteRuntimeEnv } from "../utils/runtime-env";

/**
 * Enforces the consumer Radar & Spaces release gate across `/api/spaces/*` endpoints.
 * Host Portal, Admin Console, and AirNotes endpoints are untouched.
 */
export default defineEventHandler(async (event) => {
  if (!isRadarSpacesApiPath(event.path)) {
    return;
  }

  const runtimeEnv = resolveDropNoteRuntimeEnv(process.env);
  if (runtimeEnv.radarSpacesEnabled) {
    return;
  }

  const auth = await getOptionalAuth(event);
  const result = evaluateFeatureGatePolicy({
    path: event.path,
    email: auth?.email,
    radarSpacesEnabled: runtimeEnv.radarSpacesEnabled,
    radarSpacesAllowlistEmails: runtimeEnv.radarSpacesAllowlistEmails,
  });

  if (!result.allowed) {
    throw createError({
      statusCode: 403,
      statusMessage: result.message,
      data: { code: result.code },
    });
  }
});
