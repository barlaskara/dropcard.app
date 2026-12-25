import { describe, expect, it } from "vitest";
import {
  THEMES,
  buildThemeInitScript,
  getThemeMeta,
  normalizeThemeId,
} from "../themes";

describe("@dropnote/ui theme tokens", () => {
  it("normalizes legacy and unknown theme IDs", () => {
    expect(normalizeThemeId("dark")).toBe("night");
    expect(normalizeThemeId("light")).toBe("paper");
    expect(normalizeThemeId("mint")).toBe("mint");
    expect(normalizeThemeId("unknown")).toBe("playful");
    expect(normalizeThemeId(null)).toBe("playful");
  });

  it("returns ThemeMeta matching the registry", () => {
    expect(getThemeMeta("ember").dark).toBe(true);
    expect(getThemeMeta("paper").bg).toBe("#fafaf9");
  });

  it("generates an init script containing all 7 theme IDs, bg colors, and console system theme bootstrap", () => {
    const script = buildThemeInitScript();
    for (const theme of THEMES) {
      expect(script).toContain(theme.id);
      expect(script).toContain(theme.bg);
    }
    expect(script).toContain("matchbox-theme");
    expect(script).toContain("dropnote.console_theme.v1");
    expect(script).toContain("prefers-color-scheme: dark");
    expect(script).toContain("theme-console-dark");
    expect(script).toContain("theme-console-light");
  });
});
