import type { AvatarConfigDto } from "@dropnote/contracts";

export function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function pick<T>(items: readonly T[], n: number): T {
  return items[Math.abs(n) % items.length]!;
}

export const AVATAR_SKINS = [
  "#F7D9B8",
  "#E7B98F",
  "#C98A5E",
  "#8D5A3B",
  "#5E3A26",
  "#F2C4A0",
] as const;

export const AVATAR_HAIRS = [
  "#2E2A3B",
  "#6D3B1F",
  "#C9782F",
  "#E3C25B",
  "#7E5BEF",
  "#3A7D6B",
  "#B84A62",
] as const;

export const AVATAR_BACKS = [
  "#EADCFB",
  "#D9EFE6",
  "#FDE7C9",
  "#DCE8FB",
  "#FBDDE7",
  "#E6E9DF",
] as const;

export interface AvatarArt {
  back: string;
  skin: string;
  hair: string;
  hairStyle: number;
  eyes: number;
  mouth: number;
  accessory: number;
}

export function avatarArt(seed: string, config?: AvatarConfigDto): AvatarArt {
  const h = hashSeed(seed);
  return {
    back:
      config?.backIndex !== undefined
        ? AVATAR_BACKS[Math.abs(config.backIndex) % AVATAR_BACKS.length]!
        : pick(AVATAR_BACKS, h >>> 2),
    skin:
      config?.skinIndex !== undefined
        ? AVATAR_SKINS[Math.abs(config.skinIndex) % AVATAR_SKINS.length]!
        : pick(AVATAR_SKINS, h >>> 5),
    hair:
      config?.hairIndex !== undefined
        ? AVATAR_HAIRS[Math.abs(config.hairIndex) % AVATAR_HAIRS.length]!
        : pick(AVATAR_HAIRS, h >>> 9),
    hairStyle: config?.hairStyle !== undefined ? Math.abs(config.hairStyle) % 5 : (h >>> 13) % 5,
    eyes: config?.eyes !== undefined ? Math.abs(config.eyes) % 4 : (h >>> 17) % 4,
    mouth: config?.mouth !== undefined ? Math.abs(config.mouth) % 4 : (h >>> 21) % 4,
    accessory: config?.accessory !== undefined ? Math.abs(config.accessory) % 5 : (h >>> 25) % 5,
  };
}
