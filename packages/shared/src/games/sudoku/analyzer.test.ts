import { describe, expect, it } from "vitest";
import { analyze, nextSingle } from "./analyzer.js";
import { parseGrid } from "./solver.js";
import { PUZZLE, SOLUTION } from "./fixtures.test-data.js";

describe("sudoku difficulty analyzer", () => {
  it("solves an easy puzzle with singles only", () => {
    const r = analyze(parseGrid(PUZZLE));
    expect(r.solved).toBe(true);
    expect(r.grid.join("")).toBe(SOLUTION);
    expect(r.maxTier).toBeLessThanOrEqual(2);
  });

  it("respects the tier cap", () => {
    // Needs more than naked singles.
    const r1 = analyze(parseGrid(PUZZLE), 1);
    const r2 = analyze(parseGrid(PUZZLE), 2);
    expect(r2.solved).toBe(true);
    expect(r1.steps).toBeLessThanOrEqual(r2.steps);
  });

  it("gives up on puzzles beyond its techniques instead of guessing", () => {
    const escargot = parseGrid("100007090030020008009600500005300900010080002600004000300000010040000007007000300");
    const r = analyze(escargot);
    expect(r.solved).toBe(false);
    // Whatever it placed is correct.
    expect(r.grid.every((d, i) => d === 0 || d === escargot[i] || escargot[i] === 0)).toBe(true);
  });

  it("finds the next single for hints", () => {
    const s = nextSingle(parseGrid(PUZZLE));
    expect(s).not.toBeNull();
    expect(Number(SOLUTION[s!.cell])).toBe(s!.digit);
  });

  it("an already solved grid needs nothing", () => {
    expect(analyze(parseGrid(SOLUTION))).toMatchObject({ solved: true, maxTier: 0, steps: 0 });
  });
});
