import { parentPort } from "node:worker_threads";
import {
  checkDuplicateWithLocation,
  findBestMatch,
  type DrawCodeLocation,
  type SearchOptions,
  type StoredDrawCode,
} from "@dropnote/vision-core";

type WorkerRequest =
  | {
      id: number;
      op: "findBestMatch";
      queryBitmap: Uint8Array;
      storedCodes: StoredDrawCode[];
      orientationUncertain: boolean;
      searchOptions?: SearchOptions;
    }
  | {
      id: number;
      op: "checkDuplicateWithLocation";
      candidateBitmap: Uint8Array;
      existingCodes: StoredDrawCode[];
      candidateLocation?: DrawCodeLocation;
    };

function toUint8(value: Uint8Array): Uint8Array {
  return value instanceof Uint8Array ? value : new Uint8Array(value);
}

function normalizeStoredCodes(codes: StoredDrawCode[]): StoredDrawCode[] {
  return codes.map((c) => ({
    ...c,
    bitmap: toUint8(c.bitmap),
    variants: Array.isArray(c.variants) ? c.variants.map(toUint8) : undefined,
  }));
}

if (parentPort) {
  const port = parentPort;
  port.on("message", (msg: WorkerRequest) => {
    try {
      if (msg.op === "findBestMatch") {
        const result = findBestMatch(
          toUint8(msg.queryBitmap),
          normalizeStoredCodes(msg.storedCodes),
          msg.orientationUncertain,
          msg.searchOptions,
        );
        port.postMessage({ id: msg.id, ok: true, result });
        return;
      }

      if (msg.op === "checkDuplicateWithLocation") {
        const result = checkDuplicateWithLocation(
          toUint8(msg.candidateBitmap),
          normalizeStoredCodes(msg.existingCodes),
          msg.candidateLocation,
        );
        port.postMessage({ id: msg.id, ok: true, result });
        return;
      }

      port.postMessage({
        id: (msg as { id?: number }).id ?? -1,
        ok: false,
        error: "Unknown worker operation.",
      });
    } catch (err) {
      port.postMessage({
        id: msg.id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });
}
