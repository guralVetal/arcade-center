import { describe, expect, it } from "vitest";
import { SudokuGame, replaySudoku, restoreSudoku, sudokuEventCodec, type SudokuSettings } from "./engine.js";
import { sudokuScore } from "./config.js";
import { PUZZLE, SOLUTION } from "./fixtures.test-data.js";

const settings = (over: Partial<SudokuSettings> = {}): SudokuSettings => ({
  puzzle: PUZZLE, difficulty: 2, mode: "classic", checkMode: "instant", autoRemoveNotes: true, ...over,
});
const empties = [...PUZZLE].map((ch, i) => (ch === "0" ? i : -1)).filter((i) => i >= 0);
const right = (cell: number) => Number(SOLUTION[cell]);
const wrong = (cell: number) => (right(cell) % 9) + 1;

/** Fills every empty cell correctly, one second apart. */
const solveAll = (g: SudokuGame, from = 1000, skip: number[] = []) => {
  let t = from;
  for (const c of empties) if (!skip.includes(c) && g.values[c] !== right(c) && !g.over) g.input("value", (t += 1000), c, right(c));
  return t;
};

describe("SudokuGame", () => {
  it("rejects puzzles without a unique solution", () => {
    expect(() => new SudokuGame(settings({ puzzle: "0".repeat(81) }))).toThrow();
  });

  it("enters, replaces and erases digits; givens are read-only", () => {
    const g = new SudokuGame(settings());
    const c = empties[0]!;
    expect(g.input("value", 100, 0, 1)).toBe(false); // given
    expect(g.input("value", 100, c, right(c))).toBe(true);
    expect(g.input("value", 200, c, right(c))).toBe(false); // same digit again
    expect(g.input("value", 300, c, wrong(c))).toBe(true); // replace
    expect(g.values[c]).toBe(wrong(c));
    expect(g.input("erase", 400, c)).toBe(true);
    expect(g.values[c]).toBe(0);
    expect(g.input("erase", 500, c)).toBe(false); // nothing to erase
    expect(g.moves).toBe(3);
  });

  it("instant check: a wrong digit is a mistake once per cell+digit, shown as error", () => {
    const g = new SudokuGame(settings());
    const c = empties[0]!;
    g.input("value", 100, c, wrong(c));
    expect(g.mistakes).toBe(1);
    expect(g.isError(c)).toBe(true);
    g.input("erase", 200, c);
    g.input("value", 300, c, wrong(c));
    expect(g.mistakes).toBe(1);
    g.input("value", 400, c, right(c));
    expect(g.isError(c)).toBe(false);
  });

  it("check on demand: mistakes count only when checking", () => {
    const g = new SudokuGame(settings({ checkMode: "onDemand" }));
    const [a, b] = empties;
    g.input("value", 100, a!, wrong(a!));
    g.input("value", 200, b!, wrong(b!));
    expect(g.mistakes).toBe(0);
    expect(g.isError(a!)).toBe(false);
    expect(g.input("check", 300)).toBe(true);
    expect(g.mistakes).toBe(2);
    expect(g.isError(a!)).toBe(true);
    g.input("check", 400);
    expect(g.mistakes).toBe(2); // already counted
    expect(new SudokuGame(settings()).input("check", 1)).toBe(false); // not in instant mode
  });

  it("ends a ranked game at the mistake limit (Easy: 5), Beginner and Practice are unlimited", () => {
    const g = new SudokuGame(settings({ difficulty: 2 }));
    let t = 0;
    for (const c of empties.slice(0, 5)) g.input("value", (t += 100), c, wrong(c));
    expect(g.over).toBe(true);
    expect(g.lost).toBe(true);
    expect(g.mistakeLimitReached).toBe(true);
    expect(g.input("value", t + 100, empties[6]!, 1)).toBe(false);

    for (const s of [settings({ difficulty: 1 }), settings({ difficulty: 5, mode: "practice" })]) {
      const free = new SudokuGame(s);
      t = 0;
      for (const c of empties.slice(0, 10)) free.input("value", (t += 100), c, wrong(c));
      expect(free.mistakes).toBe(10);
      expect(free.over).toBe(false);
    }
  });

  it("notes toggle, auto-clear on placement, auto notes fill candidates", () => {
    const g = new SudokuGame(settings());
    const c = empties[0]!; // r0c2
    expect(g.input("note", 100, c, 1)).toBe(true);
    expect(g.input("note", 200, c, 6)).toBe(true);
    expect(g.notes[c]).toBe(0b100001);
    g.input("note", 300, c, 1);
    expect(g.notes[c]).toBe(0b100000);
    // A peer in the same row (r0c3) gets its digit 6 → removed from c's notes.
    const peer = empties[1]!;
    expect(right(peer)).toBe(6);
    g.input("value", 400, peer, 6);
    expect(g.notes[c]).toBe(0);
    // Placing into a noted cell clears its notes.
    g.input("note", 500, c, 2);
    g.input("value", 600, c, right(c));
    expect(g.notes[c]).toBe(0);
    expect(g.input("autoNotes", 700)).toBe(true);
    const other = empties.find((x) => !g.values[x])!;
    expect(g.notes[other]).toBeGreaterThan(0);
    // Notes don't count as values (no mistakes, no win).
    expect(g.mistakes).toBe(0);
  });

  it("undo / redo values, erasures and notes; history is cleared by a new move", () => {
    const g = new SudokuGame(settings());
    const c = empties[0]!;
    g.input("value", 100, c, wrong(c));
    g.input("erase", 200, c);
    g.input("note", 300, c, 3);
    g.input("undo", 400);
    expect(g.notes[c]).toBe(0);
    g.input("undo", 500);
    expect(g.values[c]).toBe(wrong(c)); // erasure undone
    g.input("redo", 600);
    expect(g.values[c]).toBe(0);
    expect(g.canRedo).toBe(true);
    g.input("value", 700, c, right(c));
    expect(g.canRedo).toBe(false);
    expect(g.mistakes).toBe(1); // undo never removes mistakes
    expect(g.input("redo", 800)).toBe(false);
  });

  it("hints fill the right digit, lock the cell, respect the limit", () => {
    const g = new SudokuGame(settings({ difficulty: 5 })); // Expert: 1 hint
    const c = empties[3]!;
    expect(g.hintTarget(c)).toBe(c);
    expect(g.input("hint", 100, c)).toBe(true);
    expect(g.values[c]).toBe(right(c));
    expect(g.isHinted(c)).toBe(true);
    expect(g.input("value", 200, c, 1)).toBe(false); // locked
    expect(g.input("hint", 300, empties[4]!)).toBe(false); // limit reached
    expect(g.hintsUsed).toBe(1);
    expect(g.hintsLeft).toBe(0);

    const p = new SudokuGame(settings({ difficulty: 5, mode: "practice" }));
    let t = 0;
    for (const x of empties.slice(0, 8)) expect(p.input("hint", (t += 10), x)).toBe(true);
  });

  it("undo does not touch a cell that was hinted later", () => {
    const g = new SudokuGame(settings());
    const c = empties[0]!;
    g.input("value", 100, c, wrong(c));
    g.input("hint", 200, c);
    g.input("undo", 300);
    expect(g.values[c]).toBe(right(c));
  });

  it("wins when every cell is correct; time is the finishing input", () => {
    const g = new SudokuGame(settings());
    const end = solveAll(g);
    expect(g.won).toBe(true);
    expect(g.over).toBe(true);
    expect(g.stats().durationMs).toBe(end);
    expect(g.advance(end + 5000)).toBe(false); // timer stopped
    expect(g.stats().score).toBeGreaterThan(0);
  });

  it("check on demand: a full but wrong board is not a win", () => {
    const g = new SudokuGame(settings({ checkMode: "onDemand", difficulty: 1 }));
    g.input("value", 10, empties[0]!, wrong(empties[0]!));
    solveAll(g, 1000, [empties[0]!]);
    expect(g.fullButWrong).toBe(true);
    expect(g.won).toBe(false);
    g.input("value", 999_999, empties[0]!, right(empties[0]!));
    expect(g.won).toBe(true);
  });

  it("advance only reports a change when the shown second ticks", () => {
    const g = new SudokuGame(settings());
    expect(g.advance(400)).toBe(false);
    expect(g.advance(1100)).toBe(true);
    expect(g.advance(1000)).toBe(false); // never goes back
  });

  it("the replay log round-trips and reproduces the game", () => {
    const g = new SudokuGame(settings({ checkMode: "onDemand" }));
    const c = empties[0]!;
    g.input("note", 50, c, 9);
    g.input("value", 120, c, wrong(c));
    g.input("check", 200);
    g.input("undo", 230);
    g.input("redo", 260);
    g.input("hint", 300, empties[1]!);
    g.input("autoNotes", 333);
    g.input("erase", 400, c);
    solveAll(g, 1000);
    const encoded = sudokuEventCodec.encode(g.events);
    expect(sudokuEventCodec.alphabet.test(encoded)).toBe(true);
    const decoded = sudokuEventCodec.decode(encoded);
    expect(decoded).toEqual(g.events);
    expect(replaySudoku(g.settings, decoded)).toEqual(g.stats());
  });

  it("a tampered log is rejected", () => {
    expect(() => sudokuEventCodec.decode("x1:1")).toThrow();
    expect(() => sudokuEventCodec.decode("u5:1")).toThrow(); // undo takes no argument
    // Writing over a given is not a legal input.
    expect(() => restoreSudoku(settings(), [{ t: 1, action: "value", cell: 0, digit: 9 }])).toThrow();
    // Inputs after the end of the game.
    const g = new SudokuGame(settings());
    solveAll(g);
    expect(() => restoreSudoku(settings(), [...g.events, { t: 999_999, action: "undo" }])).toThrow();
  });

  it("quit ends the game as a loss", () => {
    const g = new SudokuGame(settings());
    g.input("quit", 5000);
    expect(g.stats()).toMatchObject({ over: true, won: false, lost: true, score: 0, durationMs: 5000 });
  });
});

describe("sudokuScore", () => {
  it("rewards accuracy, no hints and speed; losses and practice score nothing", () => {
    const base = { difficulty: 3, mode: "classic" as const, won: true, mistakes: 0, hintsUsed: 0, durationMs: 15 * 60_000 };
    const perfect = sudokuScore(base).score;
    expect(perfect).toBe(Math.round(350 * 1.3 * 1.2 * 1));
    expect(sudokuScore({ ...base, mistakes: 2 }).score).toBeLessThan(perfect);
    expect(sudokuScore({ ...base, hintsUsed: 1 }).score).toBeLessThan(perfect);
    expect(sudokuScore({ ...base, durationMs: 60_000 }).score).toBeGreaterThan(perfect);
    expect(sudokuScore({ ...base, won: false, durationMs: 1000 }).score).toBe(0);
    expect(sudokuScore({ ...base, mode: "practice" }).score).toBe(0);
    expect(sudokuScore({ ...base, mode: "daily" }).base).toBe(1350);
    // Harder levels are worth more even when slower.
    expect(sudokuScore({ ...base, difficulty: 5, durationMs: 60 * 60_000 }).score).toBeGreaterThan(sudokuScore({ ...base, difficulty: 1, durationMs: 60_000 }).score);
  });
});
