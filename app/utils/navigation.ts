export const MAIN_NAV_PATHS = new Set(["/", "/airnotes", "/radar", "/chats", "/profile"]);

export function isMainNavPath(path: string): boolean {
  const normalized = path === "/" ? "/" : path.replace(/\/+$/, "");
  return MAIN_NAV_PATHS.has(normalized);
}
