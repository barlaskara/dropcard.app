import { describe, expect, it } from "vitest";
import {
  AVATAR_ACCESSORY_STYLES,
  AVATAR_BACKS,
  AVATAR_EYE_COLORS,
  AVATAR_EYE_STYLES,
  AVATAR_FACIAL_HAIR_STYLES,
  AVATAR_HAIRS,
  AVATAR_HAIR_STYLES,
  AVATAR_MOUTH_STYLES,
  AVATAR_NOSE_STYLES,
  AVATAR_OUTFIT_COLORS,
  AVATAR_OUTFIT_STYLES,
  AVATAR_SKINS,
  avatarArt,
  generateRandomAvatarConfig,
  hashSeed,
  toggleAvatarAccessory,
  type AvatarPresetAgeBand,
  type AvatarPresetGender,
} from "../avatar";

describe("@dropnote/ui avatar utilities", () => {
  it("produces deterministic seed hashes and preserves legacy 7-field configs", () => {
    expect(hashSeed("dropnote-seed")).toBe(hashSeed("dropnote-seed"));
    expect(hashSeed("dropnote-seed")).not.toBe(hashSeed("other-seed"));

    const a1 = avatarArt("seed-123");
    const a2 = avatarArt("seed-123");
    expect(a1).toEqual(a2);
    expect(a1.facialHair).toBe(0);

    // Backwards compatibility: existing saved indices remain intact
    const legacy = avatarArt("seed-123", {
      backIndex: 1,
      skinIndex: 2,
      hairIndex: 3,
      hairStyle: 4,
      eyes: 2,
      mouth: 1,
      accessory: 3,
    });
    expect(legacy.back).toBe(AVATAR_BACKS[1]);
    expect(legacy.skin).toBe(AVATAR_SKINS[2]);
    expect(legacy.hair).toBe(AVATAR_HAIRS[3]);
    expect(legacy.hairStyle).toBe(4);
    expect(legacy.eyes).toBe(2);
    expect(legacy.mouth).toBe(1);
    expect(legacy.accessory).toBe(3);
    expect(legacy.accessories).toEqual([3]);
    expect(legacy.facialHair).toBe(0);
  });

  it("supports stacking multiple accessories across slots and auto-swapping exclusive slots", () => {
    let acc: number[] = [];
    // Stack across distinct slots: eyewear(1) + headwear(2) + face(3) + earrings(8) + audio(7) + face(10)
    acc = toggleAvatarAccessory(acc, 1);
    acc = toggleAvatarAccessory(acc, 2);
    acc = toggleAvatarAccessory(acc, 3);
    acc = toggleAvatarAccessory(acc, 8);
    acc = toggleAvatarAccessory(acc, 7);
    acc = toggleAvatarAccessory(acc, 10);
    expect(acc).toEqual([1, 2, 3, 7, 8, 10]);

    // Auto-swap within exclusive eyewear slot (1 -> 5) without dropping other slots
    acc = toggleAvatarAccessory(acc, 5);
    expect(acc).toEqual([2, 3, 5, 7, 8, 10]);

    // Auto-swap headwear (2 -> 6) and earrings (8 -> 9)
    acc = toggleAvatarAccessory(acc, 6);
    acc = toggleAvatarAccessory(acc, 9);
    expect(acc).toEqual([3, 5, 6, 7, 9, 10]);

    // Toggle off individual item
    acc = toggleAvatarAccessory(acc, 5);
    expect(acc).toEqual([3, 6, 7, 9, 10]);

    // Clear all with 0
    expect(toggleAvatarAccessory(acc, 0)).toEqual([]);

    // avatarArt respects explicit multi-accessory list
    const multi = avatarArt("seed-multi", { accessories: [9, 2, 1, 10, 2] });
    expect(multi.accessories).toEqual([1, 2, 9, 10]);
    expect(multi.accessory).toBe(1);
  });

  it("resolves all expanded realistic traits deterministically", () => {
    const custom = avatarArt("seed-xyz", {
      backIndex: 9,
      skinIndex: 8,
      hairIndex: 10,
      hairStyle: 9,
      eyeColor: 4,
      eyebrows: 4,
      eyes: 5,
      nose: 3,
      mouth: 5,
      facialHair: 5,
      outfit: 4,
      outfitColor: 7,
      accessory: 7,
    });

    const hex6 = /^#[0-9a-f]{6}$/i;
    expect(custom.back).toBe(AVATAR_BACKS[9]);
    expect(custom.backAccent).toMatch(hex6);
    expect(custom.backDeep).toMatch(hex6);
    expect(custom.skin).toBe(AVATAR_SKINS[8]);
    expect(custom.skinShadow).toMatch(hex6);
    expect(custom.skinHighlight).toMatch(hex6);
    expect(custom.lipColor).toMatch(hex6);
    expect(custom.hair).toBe(AVATAR_HAIRS[10]);
    expect(custom.hairDark).toMatch(hex6);
    expect(custom.hairLight).toMatch(hex6);
    expect(custom.hairStyle).toBe(AVATAR_HAIR_STYLES.length - 1);
    expect(custom.eyeColorIndex).toBe(4);
    expect(custom.eyeColor).toBe(AVATAR_EYE_COLORS[4]);
    expect(custom.eyebrows).toBe(4);
    expect(custom.eyes).toBe(AVATAR_EYE_STYLES.length - 1);
    expect(custom.nose).toBe(AVATAR_NOSE_STYLES.length - 1);
    expect(custom.mouth).toBe(AVATAR_MOUTH_STYLES.length - 1);
    expect(custom.facialHair).toBe(AVATAR_FACIAL_HAIR_STYLES.length - 1);
    expect(custom.outfit).toBe(AVATAR_OUTFIT_STYLES.length - 1);
    expect(custom.outfitColor).toBe(AVATAR_OUTFIT_COLORS[7]);
    expect(custom.outfitDark).toMatch(hex6);
    expect(custom.outfitLight).toMatch(hex6);
    expect(custom.outfitColorIndex).toBe(7);
    expect(custom.accessory).toBe(7);
    expect(custom.accessories).toEqual([7]);
  });

  it("generates valid in-bounds configs across gender and age-band presets", () => {
    const genders: AvatarPresetGender[] = ["any", "feminine", "masculine", "neutral"];
    const ages: AvatarPresetAgeBand[] = ["any", "18-29", "30-44", "45+"];

    for (const gender of genders) {
      for (const ageBand of ages) {
        let seed = 0.13;
        const rng = () => {
          seed = (seed * 9301 + 49297) % 233280;
          return seed / 233280;
        };
        for (let i = 0; i < 12; i++) {
          const cfg = generateRandomAvatarConfig({ gender, ageBand, rng });
          expect(cfg.backIndex).toBeGreaterThanOrEqual(0);
          expect(cfg.backIndex).toBeLessThan(AVATAR_BACKS.length);
          expect(cfg.skinIndex).toBeGreaterThanOrEqual(0);
          expect(cfg.skinIndex).toBeLessThan(AVATAR_SKINS.length);
          expect(cfg.hairIndex).toBeGreaterThanOrEqual(0);
          expect(cfg.hairIndex).toBeLessThan(AVATAR_HAIRS.length);
          expect(cfg.hairStyle).toBeGreaterThanOrEqual(0);
          expect(cfg.hairStyle).toBeLessThan(AVATAR_HAIR_STYLES.length);
          expect(cfg.eyeColor).toBeGreaterThanOrEqual(0);
          expect(cfg.eyeColor).toBeLessThan(AVATAR_EYE_COLORS.length);
          expect(cfg.eyes).toBeGreaterThanOrEqual(0);
          expect(cfg.eyes).toBeLessThan(AVATAR_EYE_STYLES.length);
          expect(cfg.nose).toBeGreaterThanOrEqual(0);
          expect(cfg.nose).toBeLessThan(AVATAR_NOSE_STYLES.length);
          expect(cfg.mouth).toBeGreaterThanOrEqual(0);
          expect(cfg.mouth).toBeLessThan(AVATAR_MOUTH_STYLES.length);
          expect(cfg.outfit).toBeGreaterThanOrEqual(0);
          expect(cfg.outfit).toBeLessThan(AVATAR_OUTFIT_STYLES.length);
          expect(cfg.outfitColor).toBeGreaterThanOrEqual(0);
          expect(cfg.outfitColor).toBeLessThan(AVATAR_OUTFIT_COLORS.length);
          expect(cfg.accessory).toBeGreaterThanOrEqual(0);
          expect(cfg.accessory).toBeLessThan(AVATAR_ACCESSORY_STYLES.length);
          expect(Array.isArray(cfg.accessories)).toBe(true);
          if (gender === "feminine") {
            expect(cfg.facialHair).toBe(0);
          }
        }
      }
    }

    // Custom deterministic RNG yields identical results
    const first = generateRandomAvatarConfig({
      gender: "masculine",
      ageBand: "45+",
      rng: () => 0.5,
    });
    const second = generateRandomAvatarConfig({
      gender: "masculine",
      ageBand: "45+",
      rng: () => 0.5,
    });
    expect(first).toEqual(second);
  });
});
