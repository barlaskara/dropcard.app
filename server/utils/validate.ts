import type { H3Event } from "h3";
import type { ZodType, z } from "zod";

/**
 * Reads and validates a Nitro JSON request body with Zod, consistently
 * returning HTTP 400 with a clean message instead of an unhandled 500 ZodError.
 */
export async function readValidatedBodySafe<T extends ZodType>(
  event: H3Event,
  schema: T,
  options?: { allowEmpty?: boolean; fallbackMessage?: string },
): Promise<z.infer<T>> {
  const raw = options?.allowEmpty
    ? ((await readBody(event).catch(() => ({}))) ?? {})
    : ((await readBody(event).catch(() => null)) ?? {});

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage:
        parsed.error.issues[0]?.message || options?.fallbackMessage || "Invalid request payload.",
    });
  }
  return parsed.data;
}
