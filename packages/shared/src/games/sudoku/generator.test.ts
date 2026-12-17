import { describe, expect, it } from "vitest";
import { createRng } from "../cube-lines/engine.js";
import { analyze } from "./analyzer.js";
import { generateFullGrid, generateSudoku, generateSudokuAsync } from "./generator.js";
import { BOX_UNITS, COL_UNITS, ROW_UNITS, countGivens, countSolutions, isSolvedGrid } from "./solver.js";
import { SUDOKU_LEVELS, sudokuDailyDifficulty, sudokuDailySeed } from "./config.js";

const noDuplicates = (grid: readonly number[], units: readonly (readonly number[])[]) =>
  units.every((u) => new Set(u.map((c) => grid[c])).size === 9);

describe("sudoku generator", () => {
  it("builds valid, random full grids", () => {
    const rng = createRng(42);
    const a = generateFullGrid(rng);
    const b = generateFullGrid(rng);
    for (const g of [a, b]) {
      expect(isSolvedGrid(g)).toBe(true);
      expect(noDuplicates(g, ROW_UNITS)).toBe(true);
      expect(noDuplicates(g, COL_UNITS)).toBe(true);
      expect(noDuplicates(g, BOX_UNITS)).toBe(true);
    }
    expect(a.join("")).not.toBe(b.join(""));
  });

  it.each(SUDOKU_LEVELS.map((l) => [l.name, l] as const))("%s: unique solution, right technique tier and givens", (_, level) => {
    for (const seed of [11, 2024]) {
      const p = generateSudoku({ seed, difficulty: level.level });
      expect(countSolutions(p.puzzle, 2)).toBe(1);
      expect(isSolvedGrid(p.solution)).toBe(true);
      p.puzzle.forEach((d, i) => { if (d) expect(d).toBe(p.solution[i]); });
      expect(p.givens).toBe(countGivens(p.puzzle));
      expect(p.givens).toBeGreaterThanOrEqual(level.minGivens);
      expect(p.givens).toBeLessThanOrEqual(level.maxGivens);
      // Graded by technique, not by count: solvable within the level's tier, and needs its minimum.
      const within = analyze(p.puzzle, level.maxTier);
      expect(within.solved).toBe(true);
      expect(within.maxTier).toBeGreaterThanOrEqual(level.minTier);
      if (level.minTier > 1) expect(analyze(p.puzzle, level.minTier - 1).solved).toBe(false);
    }
  }, 60_000);

  it("is deterministic for a seed (Daily Sudoku is the same for everybody)", async () => {
    const date = "2026-11-14";
    const opts = { seed: sudokuDailySeed(date), difficulty: sudokuDailyDifficulty(date) };
    const sync = generateSudoku(opts);
    const asyncP = await generateSudokuAsync(opts, async () => undefined);
    expect(asyncP.puzzle.join("")).toBe(sync.puzzle.join(""));
    expect(generateSudoku({ seed: 7, difficulty: 3 }).puzzle.join("")).not.toBe(generateSudoku({ seed: 8, difficulty: 3 }).puzzle.join(""));
  }, 60_000);

  it("daily seed and difficulty depend only on the UTC date", () => {
    expect(sudokuDailySeed("2026-11-14")).toBe(sudokuDailySeed("2026-11-14"));
    expect(sudokuDailySeed("2026-11-14")).not.toBe(sudokuDailySeed("2026-11-15"));
    expect(sudokuDailyDifficulty("2026-11-14")).toBe(5); // Saturday
    expect(sudokuDailyDifficulty("2026-11-16")).toBe(2); // Monday
  });
});
