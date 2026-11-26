import {
  DEFAULT_THEME,
  LEGACY_THEME_STORAGE_KEY,
  THEMES,
  THEME_STORAGE_KEY,
  getThemeMeta,
  normalizeThemeId,
  type ThemeName,
} from "@dropnote/ui/tokens";

export {
  DEFAULT_THEME,
  DEFAULT_THEME_META,
  LEGACY_THEME_STORAGE_KEY,
  THEMES,
  THEME_STORAGE_KEY,
  getThemeMeta,
  normalizeThemeId,
  type ThemeMeta,
} from "@dropnote/ui/tokens";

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
