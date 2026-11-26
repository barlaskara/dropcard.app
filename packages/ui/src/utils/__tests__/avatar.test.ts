import { describe, expect, it } from "vitest";
import { avatarArt, hashSeed } from "../avatar";

describe("@dropnote/ui avatar utilities", () => {
  it("produces deterministic seed hashes and art attributes", () => {
    expect(hashSeed("dropnote-seed")).toBe(hashSeed("dropnote-seed"));
    expect(hashSeed("dropnote-seed")).not.toBe(hashSeed("other-seed"));

    const a1 = avatarArt("seed-123");
    const a2 = avatarArt("seed-123");
    expect(a1).toEqual(a2);

    const custom = avatarArt("seed-123", {
      backIndex: 1,
      skinIndex: 2,
      hairIndex: 3,
      hairStyle: 4,
      eyes: 2,
      mouth: 1,
      accessory: 3,
    });
    expect(custom.hairStyle).toBe(4);
    expect(custom.eyes).toBe(2);
    expect(custom.mouth).toBe(1);
    expect(custom.accessory).toBe(3);
  });
});
