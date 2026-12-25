import { describe, expect, it } from "vitest";
import {
  THEMES,
  buildThemeInitScript,
  getThemeMeta,
  normalizeThemeId,
} from "../themes";

describe("@dropnote/ui theme tokens", () => {
  it("defines the exact 5 unified themes", () => {
    expect(THEMES).toHaveLength(5);
    expect(THEMES.map((t) => t.id)).toEqual([
      "playful",
      "editorial-mint",
      "night",
      "ember",
      "brutal",
    ]);
  });

  it("normalizes canonical theme IDs and falls back to playful for removed/legacy/unknown IDs", () => {
    expect(normalizeThemeId("playful")).toBe("playful");
    expect(normalizeThemeId("editorial-mint")).toBe("editorial-mint");
    expect(normalizeThemeId("night")).toBe("night");
    expect(normalizeThemeId("ember")).toBe("ember");
    expect(normalizeThemeId("brutal")).toBe("brutal");

    expect(normalizeThemeId("dark")).toBe("playful");
    expect(normalizeThemeId("light")).toBe("playful");
    expect(normalizeThemeId("paper")).toBe("playful");
    expect(normalizeThemeId("mint")).toBe("playful");
    expect(normalizeThemeId("editorial")).toBe("playful");
    expect(normalizeThemeId("unknown")).toBe("playful");
    expect(normalizeThemeId(null)).toBe("playful");
  });

  it("returns ThemeMeta matching the merged palettes", () => {
    expect(getThemeMeta("editorial-mint")).toMatchObject({
      id: "editorial-mint",
      dark: false,
      bg: "#fbf8f3",
      color: "#6ba489",
    });
    expect(getThemeMeta("night")).toMatchObject({
      id: "night",
      dark: true,
      bg: "#111113",
      color: "#3ecf8e",
    });
    expect(getThemeMeta("ember").dark).toBe(true);
  });

  it("generates a unified init script for all 5 themes with zero legacy/console branches", () => {
    const script = buildThemeInitScript();
    for (const theme of THEMES) {
      expect(script).toContain(theme.id);
      expect(script).toContain(theme.bg);
    }
    expect(script).toContain("matchbox-theme");
    expect(script).not.toContain("matchbox_theme");
    expect(script).not.toContain("dropnote.console_theme.v1");
    expect(script).not.toContain("theme-console-");
    expect(script).not.toContain("theme-paper");
    expect(script).not.toContain("theme-mint");
    expect(script).not.toContain('"theme-editorial"');
    expect(script).not.toContain('"dark":');
    expect(script).not.toContain('"light":');
  });
});
