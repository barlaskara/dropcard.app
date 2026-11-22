import type { ThemeName } from "~~/shared/matchbox/types";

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

export function normalizeThemeId(v: string | null | undefined): ThemeName {
  if (v === "dark") return "night";
  if (v === "light") return "paper";
  return (THEMES.find((t) => t.id === v)?.id ?? DEFAULT_THEME) as ThemeName;
}

export function getThemeMeta(id: ThemeName | string | null | undefined): ThemeMeta {
  const normalized = normalizeThemeId(id);
  return THEMES.find((t) => t.id === normalized) ?? DEFAULT_THEME_META;
}

export function readSavedTheme(): ThemeName {
  if (typeof localStorage === "undefined") return DEFAULT_THEME;
  try {
    const raw =
      localStorage.getItem(THEME_STORAGE_KEY) ?? localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    return normalizeThemeId(raw);
  } catch {
    return DEFAULT_THEME;
  }
}

export function writeSavedTheme(id: ThemeName): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
    localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function clearSavedTheme(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(THEME_STORAGE_KEY);
    localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function applyDocumentTheme(id: ThemeName): void {
  if (typeof document === "undefined") return;
  const theme = getThemeMeta(id);
  const html = document.documentElement;
  html.classList.remove("dark", "light", ...THEMES.map((t) => `theme-${t.id}`));
  html.classList.add(`theme-${theme.id}`, theme.dark ? "dark" : "light");
  html.dataset.theme = theme.id;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme.bg);
}
