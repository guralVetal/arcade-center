import { describe, expect, it } from "vitest";
import {
  BOX_UNITS, COL_UNITS, ROW_UNITS, candidatesOf, conflictingCells, countSolutions, isConsistent,
  isSolvedGrid, parseGrid, search, solve, solveUnique,
} from "./solver.js";

import { PUZZLE, SOLUTION } from "./fixtures.test-data.js";

describe("sudoku solver", () => {
  it("solves a valid puzzle to its unique solution", () => {
    const sol = solveUnique(parseGrid(PUZZLE));
    expect(sol?.join("")).toBe(SOLUTION);
    expect(isSolvedGrid(sol!)).toBe(true);
  });

  it("detects unsolvable puzzles (contradictory givens and dead ends)", () => {
    const clash = parseGrid(PUZZLE);
    clash[2] = 5; // second 5 in row 1
    expect(isConsistent(clash)).toBe(false);
    expect(countSolutions(clash)).toBe(0);
    // Consistent givens but no solution: row 0 needs a 9 that column 8 already holds.
    const dead = parseGrid(("123456780" + "000000009").padEnd(81, "0"));
    expect(isConsistent(dead)).toBe(true);
    expect(solve(dead)).toBeNull();
    expect(countSolutions(dead)).toBe(0);
  });

  it("detects puzzles with several solutions and stops at the second", () => {
    expect(countSolutions(new Array(81).fill(0))).toBe(2);
    const sol = parseGrid(SOLUTION);
    const g = sol.slice();
    // Emptying the first 60 cells of a full grid leaves several completions.
    for (let i = 0; i < 60; i++) g[i] = 0;
    expect(countSolutions(g, 2)).toBe(2);
    expect(solveUnique(g)).toBeNull();
  });

  it("handles an already filled grid", () => {
    const full = parseGrid(SOLUTION);
    expect(countSolutions(full)).toBe(1);
    expect(solveUnique(full)?.join("")).toBe(SOLUTION);
  });

  it("MRV keeps the search small on a hard puzzle", () => {
    // "AI Escargot" — one of the hardest known puzzles.
    const hard = parseGrid("100007090030020008009600500005300900010080002600004000300000010040000007007000300");
    const res = search(hard, { limit: 2 });
    expect(res.count).toBe(1);
    expect(isSolvedGrid(res.first!)).toBe(true);
    expect(res.nodes).toBeLessThan(50_000);
  });

  it("computes candidates and conflicts", () => {
    const g = parseGrid(PUZZLE);
    const cand = candidatesOf(g);
    expect(cand[0]).toBe(0); // filled
    // r0c2: row has 5,3,7; col has 8; box has 5,3,6,9,8 → candidates 1,2,4
    expect(cand[2]).toBe((1 << 0) | (1 << 1) | (1 << 3));
    const bad = g.slice();
    bad[2] = 5;
    expect([...conflictingCells(bad)].sort()).toEqual([0, 2]);
  });

  it("units cover rows, columns and boxes", () => {
    expect(ROW_UNITS[1]).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(COL_UNITS[2]![8]).toBe(74);
    expect(BOX_UNITS[4]).toEqual([30, 31, 32, 39, 40, 41, 48, 49, 50]);
  });
});
