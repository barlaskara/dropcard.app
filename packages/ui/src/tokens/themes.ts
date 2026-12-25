export type ThemeName =
  | "night"
  | "ember"
  | "brutal"
  | "paper"
  | "mint"
  | "playful"
  | "editorial";

export type ConsoleThemePreference = "system" | "light" | "dark";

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
  { id: "night", label: "Night", dark: true, color: "#fbbf24", bg: "#09090b" },
  { id: "ember", label: "Ember", dark: true, color: "#fb7185", bg: "#120d10" },
  { id: "brutal", label: "Brutal", dark: true, color: "#d7ff3e", bg: "#16132a" },
  { id: "paper", label: "Paper", dark: false, color: "#d97706", bg: "#fafaf9" },
  { id: "mint", label: "Mint", dark: false, color: "#0d9488", bg: "#f2f8f6" },
  { id: "editorial", label: "Editorial", dark: false, color: "#9a3412", bg: "#fbf8f3" },
];

export const DEFAULT_THEME_META: ThemeMeta =
  THEMES.find((t) => t.id === DEFAULT_THEME) ?? THEMES[0]!;

export const THEME_STORAGE_KEY = "matchbox-theme";
export const LEGACY_THEME_STORAGE_KEY = "matchbox_theme";
export const CONSOLE_THEME_STORAGE_KEY = "dropnote.console_theme.v1";

export function normalizeThemeId(v: string | null | undefined): ThemeName {
  if (v === "dark") return "night";
  if (v === "light") return "paper";
  return (THEMES.find((t) => t.id === v)?.id ?? DEFAULT_THEME) as ThemeName;
}

export function getThemeMeta(id: ThemeName | string | null | undefined): ThemeMeta {
  const normalized = normalizeThemeId(id);
  return THEMES.find((t) => t.id === normalized) ?? DEFAULT_THEME_META;
}

/**
 * Generates the synchronous pre-hydration theme bootstrap IIFE for `<head>`
 * from the single canonical `THEMES` registry.
 * On Admin Console routes (`/console*` or `console.*`), resolves the dedicated
 * neutral Supabase-style `theme-console-light` / `theme-console-dark` palette
 * defaulting to system preference (`prefers-color-scheme: dark`).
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
  // Legacy aliases
  mapEntries.dark = mapEntries.night!;
  mapEntries.light = mapEntries.paper!;

  const classList = [
    "dark",
    "light",
    "theme-console-light",
    "theme-console-dark",
    ...THEMES.map((t) => `theme-${t.id}`),
  ];

  const removeClasses = classList.map((c) => JSON.stringify(c)).join(",");

  return `(function(){try{if(window.__dnUnsupportedBrowser)return;var r=document.documentElement;var p=location.pathname||'';var h=(location.hostname||'').toLowerCase();var isConsole=(p==='/console'||p.indexOf('/console/')===0||h==='console'||h.indexOf('console.')===0);r.classList.remove(${removeClasses});if(isConsole){var cp=localStorage.getItem(${JSON.stringify(
    CONSOLE_THEME_STORAGE_KEY,
  )});var sysDark=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;var mode=(cp==='light'||cp==='dark')?cp:(sysDark?'dark':'light');r.classList.add('theme-console-'+mode,mode);r.dataset.theme='console-'+mode;var cm=document.querySelector('meta[name="theme-color"]');if(cm)cm.setAttribute('content',mode==='dark'?'#111113':'#f8f9fa');return;}var raw=localStorage.getItem(${JSON.stringify(
    THEME_STORAGE_KEY,
  )})||localStorage.getItem(${JSON.stringify(
    LEGACY_THEME_STORAGE_KEY,
  )});var map=${JSON.stringify(
    mapEntries,
  )};var cfg=map[raw]||map[${JSON.stringify(
    DEFAULT_THEME,
  )}];cfg.cls.split(' ').forEach(function(c){r.classList.add(c);});r.dataset.theme=cfg.id;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',cfg.bg);}catch(e){}})();`;
}
