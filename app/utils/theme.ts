import type { ThemeName } from "~~/shared/matchbox/types";

export interface ThemeMeta {
  id: ThemeName;
  label: string;
  dark: boolean;
  color: string;
  bg: string;
}

export const THEMES: ThemeMeta[] = [
  { id: "night", label: "Night", dark: true, color: "#fbbf24", bg: "#09090b" },
  { id: "ember", label: "Ember", dark: true, color: "#fb7185", bg: "#120d10" },
  { id: "brutal", label: "Brutal", dark: true, color: "#d7ff3e", bg: "#16132a" },
  { id: "paper", label: "Paper", dark: false, color: "#d97706", bg: "#fafaf9" },
  { id: "mint", label: "Mint", dark: false, color: "#0d9488", bg: "#f2f8f6" },
  { id: "playful", label: "Playful", dark: false, color: "#f43f5e", bg: "#fff7ed" },
  { id: "editorial", label: "Editorial", dark: false, color: "#9a3412", bg: "#fbf8f3" },
];

export const THEME_STORAGE_KEY = "matchbox-theme";
export const LEGACY_THEME_STORAGE_KEY = "matchbox_theme";

export function normalizeThemeId(v: string | null | undefined): ThemeName {
  if (v === "dark") return "night";
  if (v === "light") return "paper";
  return (THEMES.find((t) => t.id === v)?.id ?? "playful") as ThemeName;
}

export function readSavedTheme(): ThemeName {
  if (typeof localStorage === "undefined") return "playful";
  try {
    const raw =
      localStorage.getItem(THEME_STORAGE_KEY) ?? localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    return normalizeThemeId(raw);
  } catch {
    return "playful";
  }
}

export function applyDocumentTheme(id: ThemeName): void {
  if (typeof document === "undefined") return;
  const theme = THEMES.find((t) => t.id === id) ?? THEMES.find((t) => t.id === "playful") ?? THEMES[0]!;
  const html = document.documentElement;
  html.classList.remove("dark", "light", ...THEMES.map((t) => `theme-${t.id}`));
  html.classList.add(`theme-${theme.id}`, theme.dark ? "dark" : "light");
  html.dataset.theme = theme.id;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme.bg);
}
