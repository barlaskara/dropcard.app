import { hexToBytes, type StoredDrawCode } from "../drawcode";
import type { DropSlot } from "./types";

/**
 * Converts active local Spark DropSlot entries with DrawCode hex bitmaps into
 * StoredDrawCode structures used by duplicate detection & local scanning.
 */
export function dropsToStoredDrawCodes(
  drops: DropSlot[],
  includeVariants = false,
): StoredDrawCode[] {
  const list: StoredDrawCode[] = [];

  for (const drop of drops) {
    if (drop.status !== "active" || !drop.doodleHex) continue;
    try {
      const bitmap = hexToBytes(drop.doodleHex);
      let variants: Uint8Array[] | undefined;

      if (includeVariants) {
        const parsedVariants: Uint8Array[] = [];
        for (const vHex of drop.doodleVariantsHex ?? []) {
          const vBytes = hexToBytes(vHex);
          if (vBytes.length > 0) parsedVariants.push(vBytes);
        }
        variants = parsedVariants.length > 0 ? parsedVariants : [bitmap];
      }

      list.push({
        id: drop.slotId,
        title: drop.label,
        bitmap,
        ...(variants ? { variants } : {}),
        payload: drop.message || "Secret Spark Note",
        kind: "text",
        scan_count: drop.claims ?? 0,
        created_at: new Date(drop.createdAt || Date.now()).toISOString(),
        updated_at: new Date().toISOString(),
        location:
          drop.lat != null && drop.lng != null
            ? {
                latitude: drop.lat,
                longitude: drop.lng,
                radiusMeters: drop.radiusM ?? 300,
                name: drop.locationLabel,
              }
            : undefined,
      });
    } catch {
      // ignore malformed bitmap data
    }
  }

  return list;
}
