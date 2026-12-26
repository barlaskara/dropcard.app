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

// Existing indices 0..5 preserved for backwards compatibility
export const AVATAR_SKINS = [
  "#F7D9B8",
  "#E7B98F",
  "#C98A5E",
  "#8D5A3B",
  "#5E3A26",
  "#F2C4A0",
  "#FBE5CE",
  "#DDA578",
  "#A86B47",
  "#42281A",
] as const;

// Existing indices 0..6 preserved for backwards compatibility
export const AVATAR_HAIRS = [
  "#2E2A3B",
  "#6D3B1F",
  "#C9782F",
  "#E3C25B",
  "#7E5BEF",
  "#3A7D6B",
  "#B84A62",
  "#16151C",
  "#432818",
  "#9CA3AF",
  "#EFE3B8",
] as const;

// Existing indices 0..5 preserved for backwards compatibility
export const AVATAR_BACKS = [
  "#EADCFB",
  "#D9EFE6",
  "#FDE7C9",
  "#DCE8FB",
  "#FBDDE7",
  "#E6E9DF",
  "#E0E7FF",
  "#FCE7F3",
  "#FEF3C7",
  "#D1FAE5",
] as const;

export const AVATAR_OUTFIT_COLORS = [
  "#334155",
  "#2563EB",
  "#0F766E",
  "#E11D48",
  "#7C3AED",
  "#D97706",
  "#18181B",
  "#64748B",
] as const;

export const AVATAR_EYE_COLORS = [
  "#3E2723",
  "#6D4C2D",
  "#8B6B2E",
  "#3D7A5A",
  "#2F6DA8",
  "#4B5563",
] as const;

const HEX6_RE = /^#([0-9a-fA-F]{6})$/;

function parseHexRgb(hex: string): [number, number, number] | null {
  const m = HEX6_RE.exec(hex.trim());
  if (!m) return null;
  const n = Number.parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex2(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0");
}

/**
 * Pure zero-dependency RGB color mixer. Blends `hexA` toward `hexB` by `ratio` (clamped 0..1).
 */
export function mixHex(hexA: string, hexB: string, ratio: number): string {
  const a = parseHexRgb(hexA);
  const b = parseHexRgb(hexB);
  if (!a || !b) return hexA;
  const t = Math.max(0, Math.min(1, ratio));
  const r = a[0] + (b[0] - a[0]) * t;
  const g = a[1] + (b[1] - a[1]) * t;
  const bl = a[2] + (b[2] - a[2]) * t;
  return `#${toHex2(r)}${toHex2(g)}${toHex2(bl)}`;
}

export const AVATAR_HAIR_STYLES = [
  "Classic",
  "Wavy",
  "Buns",
  "Fringe",
  "Swoop",
  "Buzz",
  "Long",
  "Curly",
  "Bob",
  "Ponytail",
] as const;

export const AVATAR_EYEBROW_STYLES = [
  "Natural",
  "Arched",
  "Bold",
  "Soft",
  "Raised",
] as const;

export const AVATAR_EYE_STYLES = [
  "Calm",
  "Happy",
  "Bright",
  "Soft",
  "Almond",
  "Wink",
] as const;

export const AVATAR_NOSE_STYLES = [
  "Subtle",
  "Rounded",
  "Classic",
  "Button",
] as const;

export const AVATAR_MOUTH_STYLES = [
  "Smile",
  "Chill",
  "Cheer",
  "Tiny",
  "Grin",
  "Smirk",
] as const;

export const AVATAR_FACIAL_HAIR_STYLES = [
  "None",
  "Stubble",
  "Mustache",
  "Goatee",
  "Short Beard",
  "Full Beard",
] as const;

export const AVATAR_OUTFIT_STYLES = [
  "Crewneck",
  "Hoodie",
  "Collar",
  "V-Neck",
  "Turtleneck",
] as const;

export const AVATAR_ACCESSORY_STYLES = [
  "None",
  "Round Glasses",
  "Beanie",
  "Freckles",
  "Square Glasses",
  "Sunglasses",
  "Cap",
  "Headphones",
  "Hoop Earrings",
  "Stud Earrings",
  "Beauty Mark",
] as const;

export type AvatarAccessorySlot = "eyewear" | "headwear" | "earrings" | "audio" | "face";

export interface AvatarAccessoryItem {
  id: number;
  label: string;
  slot: AvatarAccessorySlot;
  exclusive: boolean;
}

export const AVATAR_ACCESSORY_ITEMS: readonly AvatarAccessoryItem[] = [
  { id: 1, label: "Round Glasses", slot: "eyewear", exclusive: true },
  { id: 4, label: "Square Glasses", slot: "eyewear", exclusive: true },
  { id: 5, label: "Sunglasses", slot: "eyewear", exclusive: true },
  { id: 2, label: "Beanie", slot: "headwear", exclusive: true },
  { id: 6, label: "Cap", slot: "headwear", exclusive: true },
  { id: 8, label: "Hoop Earrings", slot: "earrings", exclusive: true },
  { id: 9, label: "Stud Earrings", slot: "earrings", exclusive: true },
  { id: 7, label: "Headphones", slot: "audio", exclusive: false },
  { id: 3, label: "Freckles", slot: "face", exclusive: false },
  { id: 10, label: "Beauty Mark", slot: "face", exclusive: false },
] as const;

const ACCESSORY_ITEM_BY_ID = new Map<number, AvatarAccessoryItem>(
  AVATAR_ACCESSORY_ITEMS.map((item) => [item.id, item]),
);

/**
 * Toggles an accessory ID while allowing free stacking across different body
 * slots (e.g. Beanie + Glasses + Freckles + Earrings + Headphones) and only
 * auto-swapping items that physically occupy the same exclusive slot.
 */
export function toggleAvatarAccessory(current: readonly number[], id: number): number[] {
  if (id <= 0) return [];
  const next = new Set(current.filter((x) => x > 0 && ACCESSORY_ITEM_BY_ID.has(x)));
  if (next.has(id)) {
    next.delete(id);
    return Array.from(next).sort((a, b) => a - b);
  }
  const target = ACCESSORY_ITEM_BY_ID.get(id);
  if (!target) return Array.from(next).sort((a, b) => a - b);
  if (target.exclusive) {
    for (const existingId of Array.from(next)) {
      if (ACCESSORY_ITEM_BY_ID.get(existingId)?.slot === target.slot) {
        next.delete(existingId);
      }
    }
  }
  next.add(id);
  return Array.from(next).sort((a, b) => a - b);
}

function normalizeAccessories(
  seedHash: number,
  config?: AvatarConfigDto,
): number[] {
  const maxId = AVATAR_ACCESSORY_STYLES.length - 1;
  if (Array.isArray(config?.accessories)) {
    const out = new Set<number>();
    for (const raw of config.accessories) {
      if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= maxId) {
        out.add(raw);
      }
    }
    return Array.from(out).sort((a, b) => a - b);
  }
  if (config?.accessory !== undefined) {
    const normalized = Math.abs(config.accessory) % AVATAR_ACCESSORY_STYLES.length;
    return normalized > 0 ? [normalized] : [];
  }
  // Deterministic default: 50% clean, 50% a single classic accessory (1..7)
  if (((seedHash >>> 25) & 1) === 0) return [];
  return [1 + ((seedHash >>> 26) % 7)];
}

export interface AvatarArt {
  back: string;
  backAccent: string;
  backDeep: string;
  skin: string;
  skinShadow: string;
  skinHighlight: string;
  lipColor: string;
  hair: string;
  hairDark: string;
  hairLight: string;
  hairStyle: number;
  eyeColor: string;
  eyeColorIndex: number;
  eyebrows: number;
  eyes: number;
  nose: number;
  mouth: number;
  facialHair: number;
  outfit: number;
  outfitColor: string;
  outfitDark: string;
  outfitLight: string;
  outfitColorIndex: number;
  accessory: number;
  accessories: number[];
}

export function avatarArt(seed: string, config?: AvatarConfigDto): AvatarArt {
  const h = hashSeed(seed);
  const h2 = hashSeed(`${seed}:v2`);
  const hairCount = AVATAR_HAIR_STYLES.length;
  const browCount = AVATAR_EYEBROW_STYLES.length;
  const eyeCount = AVATAR_EYE_STYLES.length;
  const noseCount = AVATAR_NOSE_STYLES.length;
  const mouthCount = AVATAR_MOUTH_STYLES.length;
  const facialHairCount = AVATAR_FACIAL_HAIR_STYLES.length;
  const outfitCount = AVATAR_OUTFIT_STYLES.length;

  const back =
    config?.backIndex !== undefined
      ? AVATAR_BACKS[Math.abs(config.backIndex) % AVATAR_BACKS.length]!
      : pick(AVATAR_BACKS, h >>> 2);
  const skin =
    config?.skinIndex !== undefined
      ? AVATAR_SKINS[Math.abs(config.skinIndex) % AVATAR_SKINS.length]!
      : pick(AVATAR_SKINS, h >>> 5);
  const hair =
    config?.hairIndex !== undefined
      ? AVATAR_HAIRS[Math.abs(config.hairIndex) % AVATAR_HAIRS.length]!
      : pick(AVATAR_HAIRS, h >>> 9);

  const eyeColorIndex =
    config?.eyeColor !== undefined
      ? Math.abs(config.eyeColor) % AVATAR_EYE_COLORS.length
      : Math.abs(h2 >>> 19) % AVATAR_EYE_COLORS.length;
  const eyeColor = AVATAR_EYE_COLORS[eyeColorIndex]!;

  const outfitColorIndex =
    config?.outfitColor !== undefined
      ? Math.abs(config.outfitColor) % AVATAR_OUTFIT_COLORS.length
      : Math.abs(h2 >>> 11) % AVATAR_OUTFIT_COLORS.length;
  const outfitColor = AVATAR_OUTFIT_COLORS[outfitColorIndex]!;

  const accessories = normalizeAccessories(h, config);

  return {
    back,
    backAccent: mixHex(back, "#FFFFFF", 0.45),
    backDeep: mixHex(back, "#334155", 0.14),
    skin,
    skinShadow: mixHex(skin, "#6B2D1A", 0.26),
    skinHighlight: mixHex(skin, "#FFFFFF", 0.24),
    lipColor: mixHex(skin, "#B84A4A", 0.44),
    hair,
    hairDark: mixHex(hair, "#0B0912", 0.34),
    hairLight: mixHex(hair, "#FFFFFF", 0.26),
    hairStyle:
      config?.hairStyle !== undefined
        ? Math.abs(config.hairStyle) % hairCount
        : (h >>> 13) % hairCount,
    eyeColor,
    eyeColorIndex,
    eyebrows:
      config?.eyebrows !== undefined
        ? Math.abs(config.eyebrows) % browCount
        : (h2 >>> 2) % browCount,
    eyes:
      config?.eyes !== undefined
        ? Math.abs(config.eyes) % eyeCount
        : (h >>> 17) % eyeCount,
    nose:
      config?.nose !== undefined
        ? Math.abs(config.nose) % noseCount
        : (h2 >>> 6) % noseCount,
    mouth:
      config?.mouth !== undefined
        ? Math.abs(config.mouth) % mouthCount
        : (h >>> 21) % mouthCount,
    // Default facialHair to 0 when omitted so legacy saved avatars stay clean
    facialHair:
      config?.facialHair !== undefined
        ? Math.abs(config.facialHair) % facialHairCount
        : 0,
    outfit:
      config?.outfit !== undefined
        ? Math.abs(config.outfit) % outfitCount
        : (h2 >>> 15) % outfitCount,
    outfitColor,
    outfitDark: mixHex(outfitColor, "#09090B", 0.28),
    outfitLight: mixHex(outfitColor, "#FFFFFF", 0.22),
    outfitColorIndex,
    accessory: accessories[0] ?? 0,
    accessories,
  };
}

export type AvatarPresetGender = "any" | "feminine" | "masculine" | "neutral";
export type AvatarPresetAgeBand = "any" | "18-29" | "30-44" | "45+";

function pickWeighted<T>(items: ReadonlyArray<{ value: T; weight: number }>, rng: () => number): T {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let cursor = Math.min(Math.max(rng(), 0), 0.999999) * total;
  for (const item of items) {
    cursor -= item.weight;
    if (cursor < 0) return item.value;
  }
  return items[items.length - 1]!.value;
}

function pickRandomIndex(length: number, rng: () => number): number {
  return Math.floor(Math.min(Math.max(rng(), 0), 0.999999) * length);
}

function pickFromList(list: readonly number[], rng: () => number): number {
  return list[pickRandomIndex(list.length, rng)]!;
}

/**
 * Generates a cohesive, valid `AvatarConfigDto` tailored to optional
 * gender presentation and approximate age band hints.
 */
export function generateRandomAvatarConfig(options?: {
  gender?: AvatarPresetGender;
  ageBand?: AvatarPresetAgeBand;
  rng?: () => number;
}): AvatarConfigDto {
  const gender = options?.gender ?? "any";
  const ageBand = options?.ageBand ?? "any";
  const rng = options?.rng ?? Math.random;

  // Hair styles:
  // 0 Classic, 1 Wavy, 2 Buns, 3 Fringe, 4 Swoop, 5 Buzz, 6 Long, 7 Curly, 8 Bob, 9 Ponytail
  const hairPool =
    gender === "feminine"
      ? ageBand === "45+"
        ? [0, 1, 3, 6, 8, 8, 9]
        : ageBand === "18-29"
          ? [1, 2, 2, 3, 6, 6, 7, 8, 9, 9]
          : [1, 2, 3, 6, 7, 8, 9]
      : gender === "masculine"
        ? ageBand === "45+"
          ? [0, 0, 4, 5, 5, 7]
          : ageBand === "18-29"
            ? [0, 1, 3, 4, 4, 5, 7]
            : [0, 1, 4, 4, 5, 7]
        : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const hairStyle = pickFromList(hairPool, rng);

  // Hair colors: 0..3 natural, 4..6 expressive, 7..8 dark, 9 silver/gray, 10 platinum
  const hairIndex = pickWeighted(
    ageBand === "45+"
      ? [
          { value: 0, weight: 2 },
          { value: 1, weight: 2 },
          { value: 3, weight: 1 },
          { value: 7, weight: 2 },
          { value: 8, weight: 2 },
          { value: 9, weight: 5 },
          { value: 10, weight: 2 },
        ]
      : ageBand === "18-29"
        ? [
            { value: 0, weight: 2 },
            { value: 1, weight: 2 },
            { value: 2, weight: 2 },
            { value: 3, weight: 2 },
            { value: 4, weight: 1 },
            { value: 5, weight: 1 },
            { value: 6, weight: 1 },
            { value: 7, weight: 2 },
            { value: 8, weight: 2 },
            { value: 10, weight: 1 },
          ]
        : [
            { value: 0, weight: 3 },
            { value: 1, weight: 3 },
            { value: 2, weight: 2 },
            { value: 3, weight: 2 },
            { value: 4, weight: 0.5 },
            { value: 5, weight: 0.5 },
            { value: 6, weight: 0.5 },
            { value: 7, weight: 3 },
            { value: 8, weight: 3 },
            { value: 9, weight: 1 },
            { value: 10, weight: 1 },
          ],
    rng,
  );

  // Eyebrows: 0 Natural, 1 Arched, 2 Bold, 3 Soft, 4 Raised
  const eyebrowPool =
    gender === "feminine"
      ? [0, 1, 1, 3, 4]
      : gender === "masculine"
        ? [0, 0, 2, 2, 4]
        : [0, 1, 2, 3, 4];
  const eyebrows = pickFromList(eyebrowPool, rng);

  // Eyes: 0 Calm, 1 Happy, 2 Bright, 3 Soft, 4 Almond, 5 Wink
  const eyePool =
    ageBand === "45+"
      ? [0, 0, 1, 3, 4, 4]
      : ageBand === "18-29"
        ? [0, 1, 2, 2, 4, 4, 5]
        : [0, 1, 2, 3, 4, 4, 5];
  const eyes = pickFromList(eyePool, rng);

  // Facial hair: 0 None, 1 Stubble, 2 Mustache, 3 Goatee, 4 Short Beard, 5 Full Beard
  let facialHair = 0;
  if (gender === "masculine") {
    facialHair = pickWeighted(
      ageBand === "18-29"
        ? [
            { value: 0, weight: 4 },
            { value: 1, weight: 3 },
            { value: 2, weight: 1 },
            { value: 3, weight: 1 },
            { value: 4, weight: 2 },
            { value: 5, weight: 1 },
          ]
        : ageBand === "45+"
          ? [
              { value: 0, weight: 2 },
              { value: 1, weight: 2 },
              { value: 2, weight: 2 },
              { value: 3, weight: 2 },
              { value: 4, weight: 3 },
              { value: 5, weight: 3 },
            ]
          : [
              { value: 0, weight: 3 },
              { value: 1, weight: 3 },
              { value: 2, weight: 1 },
              { value: 3, weight: 1 },
              { value: 4, weight: 3 },
              { value: 5, weight: 2 },
            ],
      rng,
    );
  } else if (gender === "neutral" || gender === "any") {
    const roll = rng();
    if (roll < 0.2) {
      facialHair = 1 + pickRandomIndex(AVATAR_FACIAL_HAIR_STYLES.length - 1, rng);
    }
  }

  // Outfits: 0 Crewneck, 1 Hoodie, 2 Collar, 3 V-Neck, 4 Turtleneck
  const outfitPool =
    ageBand === "45+"
      ? [0, 2, 2, 3, 4, 4]
      : ageBand === "18-29"
        ? [0, 1, 1, 1, 3, 4]
        : [0, 1, 2, 3, 4];
  const outfit = pickFromList(outfitPool, rng);

  // Accessories: compose 0-2 compatible accessories across slots
  let accessories: number[] = [];
  const primaryAcc = pickWeighted(
    ageBand === "45+"
      ? [
          { value: 0, weight: 5 },
          { value: 1, weight: 3 },
          { value: 4, weight: 3 },
          { value: 5, weight: 1.5 },
          { value: 2, weight: 0.5 },
          { value: 6, weight: 0.5 },
        ]
      : ageBand === "18-29"
        ? [
            { value: 0, weight: 4 },
            { value: 1, weight: 1.5 },
            { value: 2, weight: 1.5 },
            { value: 3, weight: 1.5 },
            { value: 4, weight: 1 },
            { value: 5, weight: 1.5 },
            { value: 6, weight: 1.5 },
            { value: 7, weight: 2 },
          ]
        : [
            { value: 0, weight: 5 },
            { value: 1, weight: 1.8 },
            { value: 2, weight: 1 },
            { value: 3, weight: 1.2 },
            { value: 4, weight: 1.8 },
            { value: 5, weight: 1.5 },
            { value: 6, weight: 1 },
            { value: 7, weight: 1.2 },
          ],
    rng,
  );
  if (primaryAcc > 0) {
    accessories = toggleAvatarAccessory(accessories, primaryAcc);
  }
  if (gender === "feminine" && rng() < 0.45) {
    accessories = toggleAvatarAccessory(accessories, rng() < 0.5 ? 8 : 9);
  } else if (gender === "neutral" && rng() < 0.25) {
    accessories = toggleAvatarAccessory(accessories, rng() < 0.5 ? 8 : 9);
  }
  if (rng() < 0.2) {
    accessories = toggleAvatarAccessory(accessories, rng() < 0.55 ? 3 : 10);
  }

  // Eye color: weighted toward natural browns/hazel/green/blue
  const eyeColor = pickWeighted(
    [
      { value: 0, weight: 3.5 },
      { value: 1, weight: 3 },
      { value: 2, weight: 2 },
      { value: 3, weight: 1.5 },
      { value: 4, weight: 1.5 },
      { value: 5, weight: 0.7 },
    ],
    rng,
  );

  return {
    backIndex: pickRandomIndex(AVATAR_BACKS.length, rng),
    skinIndex: pickRandomIndex(AVATAR_SKINS.length, rng),
    hairIndex,
    hairStyle,
    eyeColor,
    eyebrows,
    eyes,
    nose: pickRandomIndex(AVATAR_NOSE_STYLES.length, rng),
    mouth: pickRandomIndex(AVATAR_MOUTH_STYLES.length, rng),
    facialHair,
    outfit,
    outfitColor: pickRandomIndex(AVATAR_OUTFIT_COLORS.length, rng),
    accessory: accessories[0] ?? 0,
    accessories,
  };
}
