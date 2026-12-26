import { describe, expect, it } from "vitest";
import {
  AVATAR_ACCESSORY_STYLES,
  AVATAR_BACKS,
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
    expect(legacy.facialHair).toBe(0);
  });

  it("resolves all expanded realistic traits deterministically", () => {
    const custom = avatarArt("seed-xyz", {
      backIndex: 9,
      skinIndex: 8,
      hairIndex: 10,
      hairStyle: 9,
      eyebrows: 4,
      eyes: 5,
      nose: 3,
      mouth: 5,
      facialHair: 5,
      outfit: 4,
      outfitColor: 7,
      accessory: 7,
    });

    expect(custom.back).toBe(AVATAR_BACKS[9]);
    expect(custom.skin).toBe(AVATAR_SKINS[8]);
    expect(custom.hair).toBe(AVATAR_HAIRS[10]);
    expect(custom.hairStyle).toBe(AVATAR_HAIR_STYLES.length - 1);
    expect(custom.eyebrows).toBe(4);
    expect(custom.eyes).toBe(AVATAR_EYE_STYLES.length - 1);
    expect(custom.nose).toBe(AVATAR_NOSE_STYLES.length - 1);
    expect(custom.mouth).toBe(AVATAR_MOUTH_STYLES.length - 1);
    expect(custom.facialHair).toBe(AVATAR_FACIAL_HAIR_STYLES.length - 1);
    expect(custom.outfit).toBe(AVATAR_OUTFIT_STYLES.length - 1);
    expect(custom.outfitColor).toBe(AVATAR_OUTFIT_COLORS[7]);
    expect(custom.outfitColorIndex).toBe(7);
    expect(custom.accessory).toBe(AVATAR_ACCESSORY_STYLES.length - 1);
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
