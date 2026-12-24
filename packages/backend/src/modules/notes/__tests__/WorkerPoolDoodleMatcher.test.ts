import { afterEach, describe, expect, it } from "vitest";
import { packBitmap, type StoredDrawCode } from "@dropnote/vision-core";
import { WorkerPoolDoodleMatcher } from "../infra/WorkerPoolDoodleMatcher";

function makeDiagonalBitmap(seedOffset = 0): Uint8Array {
  const bmp = new Uint8Array(64 * 64);
  for (let i = 10; i < 54; i += 1) {
    const x = (i + seedOffset) % 64;
    bmp[i * 64 + x] = 1;
    if (x + 1 < 64) bmp[i * 64 + x + 1] = 1;
  }
  return bmp;
}

describe("WorkerPoolDoodleMatcher", () => {
  let matcher: WorkerPoolDoodleMatcher | null = null;

  afterEach(async () => {
    if (matcher) {
      await matcher.dispose();
      matcher = null;
    }
  });

  it("matches stored DropCodes and detects duplicates in a real worker thread", async () => {
    matcher = new WorkerPoolDoodleMatcher({ poolSize: 1 });
    const bmp = makeDiagonalBitmap(0);
    const stored: StoredDrawCode[] = [
      {
        id: "123456",
        grid_size: 64,
        bitmap: packBitmap(bmp, 64),
        payload: "123456",
        kind: "text",
        scan_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];

    const matchRes = await matcher.findBestMatch(bmp, stored, false);
    expect(matchRes.matched).toBe(true);
    expect(matchRes.bestMatch?.codeId).toBe("123456");

    const dupRes = await matcher.checkDuplicateWithLocation(bmp, stored);
    expect(dupRes.isDuplicate).toBe(true);
  });
});
