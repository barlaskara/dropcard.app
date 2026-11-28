const SAFE_POSTGREST_VALUE = /^[a-zA-Z0-9._:-]{1,128}$/;

export function isSafePostgrestValue(val: string | null | undefined): val is string {
  return typeof val === "string" && SAFE_POSTGREST_VALUE.test(val);
}
