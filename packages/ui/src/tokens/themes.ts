export type ThemeName =
  | "playful"
  | "editorial-mint"
  | "night"
  | "ember"
  | "brutal";

export interface ThemeMeta {
  id: ThemeName;
  label: string;
  dark: boolean;
  color: string;
  bg: string;
}

export const DEFAULT_THEME: ThemeName = "playful";

export const THEMES: ThemeMeta[] = [
  { id: "playful", label: "Playful", dark: false, color: "#f43f5e", bg: "#fff7ed" },
  { id: "editorial-mint", label: "Editorial Mint", dark: false, color: "#6ba489", bg: "#fbf8f3" },
  { id: "night", label: "Night", dark: true, color: "#3ecf8e", bg: "#111113" },
  { id: "ember", label: "Ember", dark: true, color: "#fb7185", bg: "#120d10" },
  { id: "brutal", label: "Brutal", dark: true, color: "#d7ff3e", bg: "#16132a" },
];

export const DEFAULT_THEME_META: ThemeMeta =
  THEMES.find((t) => t.id === DEFAULT_THEME) ?? THEMES[0]!;

export const THEME_STORAGE_KEY = "matchbox-theme";

export function normalizeThemeId(v: string | null | undefined): ThemeName {
  return (THEMES.find((t) => t.id === v)?.id ?? DEFAULT_THEME) as ThemeName;
}

export function getThemeMeta(id: ThemeName | string | null | undefined): ThemeMeta {
  const normalized = normalizeThemeId(id);
  return THEMES.find((t) => t.id === normalized) ?? DEFAULT_THEME_META;
}

/**
 * Generates the synchronous pre-hydration theme bootstrap IIFE for `<head>`
 * from the single canonical `THEMES` registry, shared across User, Host Portal,
 * and Admin Console to avoid any theme flash on reload.
 */
export function buildThemeInitScript(): string {
  const mapEntries: Record<string, { cls: string; bg: string; id: ThemeName }> = {};
  for (const t of THEMES) {
    mapEntries[t.id] = {
      cls: `theme-${t.id} ${t.dark ? "dark" : "light"}`,
      bg: t.bg,
      id: t.id,
    };
  }

  const classList = [
    "dark",
    "light",
    ...THEMES.map((t) => `theme-${t.id}`),
  ];

  const removeClasses = classList.map((c) => JSON.stringify(c)).join(",");

  return `(function(){try{if(window.__dnUnsupportedBrowser)return;var r=document.documentElement;r.classList.remove(${removeClasses});var raw=localStorage.getItem(${JSON.stringify(
    THEME_STORAGE_KEY,
  )});var map=${JSON.stringify(
    mapEntries,
  )};var cfg=map[raw]||map[${JSON.stringify(
    DEFAULT_THEME,
  )}];cfg.cls.split(' ').forEach(function(c){r.classList.add(c);});r.dataset.theme=cfg.id;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',cfg.bg);}catch(e){}})();`;
}
