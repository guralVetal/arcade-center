import { describe, expect, it } from "vitest";
import { levelForXp, levelProgress, xpForLevel, xpToNextLevel } from "./levels.js";

describe("level curve", () => {
  it("matches the table: 100 × L × (L − 1) / 2", () => {
    expect([1, 2, 3, 4, 5, 6, 10].map(xpForLevel)).toEqual([0, 100, 300, 600, 1000, 1500, 4500]);
    expect(xpToNextLevel(7)).toBe(700);
  });

  it("derives the level from total XP at and around every boundary", () => {
    for (let level = 1; level <= 200; level += 1) {
      const at = xpForLevel(level);
      expect(levelForXp(at)).toBe(level);
      if (at > 0) expect(levelForXp(at - 1)).toBe(level - 1);
    }
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(-50)).toBe(1);
    expect(levelForXp(Number.NaN)).toBe(1);
  });

  it("reports progress to the next level", () => {
    expect(levelProgress(2350)).toEqual({
      level: 7, totalXp: 2350, currentLevelXp: 2100, nextLevelXp: 2800,
      xpIntoLevel: 250, xpForNextLevel: 700, xpRemaining: 450, percent: 35.7,
    });
    expect(levelProgress(0)).toMatchObject({ level: 1, nextLevelXp: 100, xpRemaining: 100, percent: 0 });
  });
});
