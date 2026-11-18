import React from "react";
import type { AvatarCustomConfig } from "./types";

/**
 * Deterministic cartoon identity avatar.
 * The same seed (derived from the public key) always yields the same face,
 * with optional manual trait overrides or uploaded image photo.
 */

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

export const AVATAR_SKINS = ["#F7D9B8", "#E7B98F", "#C98A5E", "#8D5A3B", "#5E3A26", "#F2C4A0"] as const;
export const AVATAR_HAIRS = ["#2E2A3B", "#6D3B1F", "#C9782F", "#E3C25B", "#7E5BEF", "#3A7D6B", "#B84A62"] as const;
export const AVATAR_BACKS = ["#EADCFB", "#D9EFE6", "#FDE7C9", "#DCE8FB", "#FBDDE7", "#E6E9DF"] as const;

export interface AvatarArt {
  back: string;
  skin: string;
  hair: string;
  hairStyle: number;
  eyes: number;
  mouth: number;
  accessory: number;
}

export function avatarArt(seed: string, config?: AvatarCustomConfig): AvatarArt {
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

export interface CartoonAvatarProps {
  seed: string;
  size?: number;
  /** 0 = crisp, 1 = heavily fuzzed for anonymity. */
  fuzz?: number;
  config?: AvatarCustomConfig;
  imageUrl?: string;
  className?: string;
  title?: string;
}

export function CartoonAvatar({
  seed,
  size = 64,
  fuzz = 0,
  config,
  imageUrl,
  className,
  title,
}: CartoonAvatarProps) {
  if (imageUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`relative shrink-0 overflow-hidden rounded-full bg-surface-2 ${className ?? ""}`}
      >
        <img
          src={imageUrl}
          alt={title ?? `Identity avatar for ${seed}`}
          className="size-full object-cover"
          style={fuzz > 0 ? { filter: `blur(${(fuzz * 5).toFixed(1)}px)` } : undefined}
        />
      </div>
    );
  }

  const a = avatarArt(seed, config);
  const id = `mb-${hashSeed(seed).toString(36)}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label={title ?? `Cartoon identity avatar for ${seed}`}
      className={className}
      style={fuzz > 0 ? { filter: `blur(${(fuzz * 5).toFixed(1)}px)` } : undefined}
    >
      <defs>
        <clipPath id={`${id}-clip`}>
          <circle cx="50" cy="50" r="50" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-clip)`}>
        <rect width="100" height="100" fill={a.back} />
        {/* shoulders */}
        <ellipse cx="50" cy="105" rx="38" ry="30" fill={a.hair} opacity="0.85" />
        {/* head */}
        <ellipse cx="50" cy="52" rx="27" ry="29" fill={a.skin} />
        {/* ears */}
        <circle cx="23" cy="54" r="5" fill={a.skin} />
        <circle cx="77" cy="54" r="5" fill={a.skin} />
        {/* hair styles */}
        {a.hairStyle === 0 && <path d="M23 46c2-20 52-20 54 0 -6-8-48-8-54 0z" fill={a.hair} />}
        {a.hairStyle === 1 && (
          <path d="M22 50c-2-24 58-24 56 0 0-6-6-12-14-8-6-10-30-10-34 2-4 0-8 2-8 6z" fill={a.hair} />
        )}
        {a.hairStyle === 2 && (
          <>
            <path d="M22 48c0-22 56-22 56 0 0-4-4-6-8-6H30c-4 0-8 2-8 6z" fill={a.hair} />
            <circle cx="26" cy="40" r="10" fill={a.hair} />
            <circle cx="74" cy="40" r="10" fill={a.hair} />
          </>
        )}
        {a.hairStyle === 3 && (
          <>
            <path d="M23 48c2-22 52-22 54 0 -4-6-12-10-27-10s-23 4-27 10z" fill={a.hair} />
            <path d="M24 45v18c3-4 6-2 6-6V45z" fill={a.hair} />
            <path d="M76 45v18c-3-4-6-2-6-6V45z" fill={a.hair} />
          </>
        )}
        {a.hairStyle === 4 && (
          <path
            d="M22 48c2-18 20-24 28-24 16 0 28 8 28 24 -4-4-10-6-16-4 -6-6-24-4-28 4 -4 0-8 2-12 0z"
            fill={a.hair}
          />
        )}

        {/* eyes */}
        {a.eyes === 0 && (
          <>
            <circle cx="41" cy="53" r="3" fill="#1e1b18" />
            <circle cx="59" cy="53" r="3" fill="#1e1b18" />
          </>
        )}
        {a.eyes === 1 && (
          <>
            <path d="M37 53c2-3 6-3 8 0" stroke="#1e1b18" strokeWidth="2.5" strokeLinecap="round" fill="none" />
            <path d="M55 53c2-3 6-3 8 0" stroke="#1e1b18" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          </>
        )}
        {a.eyes === 2 && (
          <>
            <circle cx="41" cy="53" r="3.5" fill="#1e1b18" />
            <circle cx="42" cy="52" r="1" fill="#fff" />
            <circle cx="59" cy="53" r="3.5" fill="#1e1b18" />
            <circle cx="60" cy="52" r="1" fill="#fff" />
          </>
        )}
        {a.eyes === 3 && (
          <>
            <path d="M37 54c2 2 6 2 8 0" stroke="#1e1b18" strokeWidth="2.5" strokeLinecap="round" fill="none" />
            <path d="M55 54c2 2 6 2 8 0" stroke="#1e1b18" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          </>
        )}

        {/* cheeks */}
        <circle cx="34" cy="59" r="4" fill="#ff7f7f" opacity="0.35" />
        <circle cx="66" cy="59" r="4" fill="#ff7f7f" opacity="0.35" />

        {/* mouth */}
        {a.mouth === 0 && (
          <path d="M44 65c2 3 10 3 12 0" stroke="#5a2f1c" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        )}
        {a.mouth === 1 && (
          <path d="M45 64c2 1 8 1 10 0" stroke="#5a2f1c" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        )}
        {a.mouth === 2 && (
          <path d="M44 64c1 4 11 4 12 0z" fill="#9e3b2e" stroke="#5a2f1c" strokeWidth="1" />
        )}
        {a.mouth === 3 && (
          <circle cx="50" cy="65" r="2.5" fill="#5a2f1c" />
        )}

        {/* accessories */}
        {a.accessory === 1 && (
          /* round glasses */
          <>
            <circle cx="41" cy="53" r="7" stroke="#1e1b18" strokeWidth="2" fill="none" />
            <circle cx="59" cy="53" r="7" stroke="#1e1b18" strokeWidth="2" fill="none" />
            <path d="M48 53h4" stroke="#1e1b18" strokeWidth="2" />
          </>
        )}
        {a.accessory === 2 && (
          /* tiny beanie */
          <path d="M28 36c4-14 40-14 44 0 -4 4-40 4-44 0z" fill="#fb7185" />
        )}
        {a.accessory === 3 && (
          /* spark mark on cheek */
          <path d="M33 66l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="#f59e0b" />
        )}
      </g>
    </svg>
  );
}
