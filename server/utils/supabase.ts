import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../shared/supabase/types";
import { createMockSupabaseClient } from "../../shared/supabase/mock-db";
import { ensureSchemaBootstrapped } from "./bootstrap";

type RecordedOp = { method: string; args: unknown[] };
const warnedMissingTables = new Set<string>();

export function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; message?: unknown };
  const code = typeof e.code === "string" ? e.code : "";
  const msg = typeof e.message === "string" ? e.message.toLowerCase() : "";
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    msg.includes("could not find the table") ||
    msg.includes("schema cache") ||
    (msg.includes("relation") && msg.includes("does not exist"))
  );
}

function replayMockQuery(
  mockClient: ReturnType<typeof createMockSupabaseClient>,
  tableName: string,
  ops: RecordedOp[],
) {
  let builder: any = mockClient.from(tableName);
  for (const op of ops) {
    if (typeof builder[op.method] === "function") {
      builder = builder[op.method](...op.args);
    }
  }
  return builder;
}

function buildRealQuery(
  realClient: SupabaseClient<Database>,
  tableName: string,
  ops: RecordedOp[],
) {
  let builder: any = realClient.from(tableName as never);
  for (const op of ops) {
    if (typeof builder[op.method] === "function") {
      builder = builder[op.method](...op.args);
    }
  }
  return builder;
}

function wrapQueryBuilder(
  realClient: SupabaseClient<Database>,
  mockClient: ReturnType<typeof createMockSupabaseClient>,
  tableName: string,
  ops: RecordedOp[] = [],
): any {
  const target = {};
  return new Proxy(target, {
    get(_, prop) {
      if (prop === "then") {
        return (onfulfilled?: (v: any) => any, onrejected?: (r: any) => any) => {
          const exec = (async () => {
            const status = await ensureSchemaBootstrapped();
            let result = await buildRealQuery(realClient, tableName, ops);

            if (result?.error && isMissingTableError(result.error)) {
              if (status === "ready") {
                await new Promise((r) => setTimeout(r, 250));
                result = await buildRealQuery(realClient, tableName, ops);
              }
            }

            if (result?.error && isMissingTableError(result.error)) {
              if (!warnedMissingTables.has(tableName)) {
                warnedMissingTables.add(tableName);
                console.warn(
                  `[supabase] Remote table 'public.${tableName}' not found in schema cache; falling back to in-memory store until migrations are applied or SUPABASE_DB_URL is set.`,
                );
              }
              return await replayMockQuery(mockClient, tableName, ops);
            }

            return result;
          })();
          return exec.then(onfulfilled, onrejected);
        };
      }

      if (prop === "catch" || prop === "finally") {
        const exec = (async () => {
          const status = await ensureSchemaBootstrapped();
          let result = await buildRealQuery(realClient, tableName, ops);
          if (result?.error && isMissingTableError(result.error) && status === "ready") {
            await new Promise((r) => setTimeout(r, 250));
            result = await buildRealQuery(realClient, tableName, ops);
          }
          if (result?.error && isMissingTableError(result.error)) {
            return await replayMockQuery(mockClient, tableName, ops);
          }
          return result;
        })();
        return (...args: any[]) => (exec as any)[prop](...args);
      }

      if (typeof prop === "string") {
        return (...args: unknown[]) =>
          wrapQueryBuilder(realClient, mockClient, tableName, [
            ...ops,
            { method: prop, args },
          ]);
      }

      return undefined;
    },
  });
}

function createResilientClient(realClient: SupabaseClient<Database>): SupabaseClient<Database> {
  const mockClient = createMockSupabaseClient();
  return new Proxy(realClient, {
    get(target, prop, receiver) {
      if (prop === "from") {
        return (tableName: string) => wrapQueryBuilder(realClient, mockClient, tableName);
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

function createSupabaseAdminClient(): SupabaseClient<Database> {
  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.NUXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const isConfigured = Boolean(
    supabaseUrl &&
      !supabaseUrl.includes("placeholder") &&
      serviceRoleKey &&
      !serviceRoleKey.includes("placeholder"),
  );

  if (!isConfigured) {
    return createMockSupabaseClient() as unknown as SupabaseClient<Database>;
  }

  const realClient = createClient<Database>(supabaseUrl!, serviceRoleKey!, {
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return createResilientClient(realClient);
}

let _supabaseAdmin: ReturnType<typeof createSupabaseAdminClient> | undefined;

export const supabaseAdmin = new Proxy({} as ReturnType<typeof createSupabaseAdminClient>, {
  get(_, prop, receiver) {
    if (!_supabaseAdmin) _supabaseAdmin = createSupabaseAdminClient();
    return Reflect.get(_supabaseAdmin, prop, receiver);
  },
});
