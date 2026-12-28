import process from "node:process";
import { createError, defineEventHandler } from "h3";
import { getOptionalAuth } from "../utils/auth";
import {
  evaluateFeatureGatePolicy,
  isHostModeApiPath,
  isRadarSpacesApiPath,
} from "../utils/feature-gates";
import { resolveDropNoteRuntimeEnv } from "../utils/runtime-env";

/**
 * Enforces the consumer Radar & Spaces and Host Mode release gates across `/api/spaces/*` endpoints.
 * Host Portal, Admin Console, and AirNotes endpoints are untouched.
 */
export default defineEventHandler(async (event) => {
  if (!isRadarSpacesApiPath(event.path)) {
    return;
  }

  const runtimeEnv = resolveDropNoteRuntimeEnv(process.env);
  const isHostPath = isHostModeApiPath(event.path);
  if (runtimeEnv.radarSpacesEnabled && (!isHostPath || runtimeEnv.hostModeEnabled)) {
    return;
  }

  const auth = await getOptionalAuth(event);
  const result = evaluateFeatureGatePolicy({
    path: event.path,
    email: auth?.email,
    radarSpacesEnabled: runtimeEnv.radarSpacesEnabled,
    radarSpacesAllowlistEmails: runtimeEnv.radarSpacesAllowlistEmails,
    hostModeEnabled: runtimeEnv.hostModeEnabled,
    hostModeAllowlistEmails: runtimeEnv.hostModeAllowlistEmails,
  });

  if (!result.allowed) {
    throw createError({
      statusCode: 403,
      statusMessage: result.message,
      data: { code: result.code },
    });
  }
});
