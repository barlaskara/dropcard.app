export type BootstrapStatus = "unconfigured" | "ready" | "skipped_no_db_url" | "error";

/**
 * Schema bootstrap is disabled.
 * Migrations should be applied directly to Supabase via the Dashboard SQL Editor or Supabase CLI.
 */
export function ensureSchemaBootstrapped(): Promise<BootstrapStatus> {
  return Promise.resolve("ready");
}

export function getBootstrapStatus(): BootstrapStatus {
  return "ready";
}
