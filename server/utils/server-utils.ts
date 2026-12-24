const SAFE_IDENTIFIER_VALUE = /^[a-zA-Z0-9._:-]{1,128}$/;

export function isSafeIdentifierValue(val: string | null | undefined): val is string {
  return typeof val === "string" && SAFE_IDENTIFIER_VALUE.test(val);
}
