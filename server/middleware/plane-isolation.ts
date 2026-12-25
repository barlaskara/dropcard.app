import process from "node:process";
import { createError, defineEventHandler, getRequestHost } from "h3";
import { evaluatePlaneIsolationPolicy } from "../utils/plane-isolation";
import { resolveDropNoteRuntimeEnv } from "../utils/runtime-env";

export default defineEventHandler((event) => {
  const { isProduction, trustProxy } = resolveDropNoteRuntimeEnv(process.env);
  if (!isProduction) return;

  const host = getRequestHost(event, { xForwardedHost: trustProxy });
  const result = evaluatePlaneIsolationPolicy({
    path: event.path || "",
    host,
    isProduction,
  });

  if (!result.allowed) {
    throw createError({
      statusCode: 404,
      statusMessage: "Not found.",
    });
  }
});
