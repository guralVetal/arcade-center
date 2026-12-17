import { describe, it, expect } from "vitest";
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  CubeLinesGame,
  createRng,
  decodeEvents,
  encodeEvents,
  gravityIntervalMs,
  levelForLines,
  replayCubeLines,
  CUBE_LINES_ACTIONS,
  type PieceType,
  type CubeLinesAction,
} from "./engine.js";

const newGame = (overrides: Partial<{ seed: number; startLevel: number; autoLevel: boolean }> = {}) =>
  new CubeLinesGame({ seed: 42, startLevel: 1, autoLevel: true, ...overrides });

/** Replaces the active piece with a known one at spawn position. */
const force = (game: CubeLinesGame, type: PieceType, rotation: 0 | 1 | 2 | 3 = 0, x?: number, y = 1) => {
  game.active = { id: 999, type, rotation, x: x ?? (type === "O" ? 4 : 3), y };
};

/** Fills the given rows, leaving the listed columns empty. */
const fillRows = (game: CubeLinesGame, rows: number[], holes: number[]) => {
  for (const y of rows) {
    for (let x = 0; x < BOARD_WIDTH; x++) game.board[y]![x] = holes.includes(x) ? null : "Z";
  }
};

const bottom = (n: number) => Array.from({ length: n }, (_, i) => BOARD_HEIGHT - 1 - i);
const xs = (game: CubeLinesGame) => game.activeCells().map((c) => c.x);
const ys = (game: CubeLinesGame) => game.activeCells().map((c) => c.y);

describe("spawn & randomizer", () => {
  it("is deterministic for a given seed and uses a 7-bag", () => {
    const a = newGame({ seed: 7 });
    const b = newGame({ seed: 7 });
    expect(a.active!.type).toBe(b.active!.type);
    expect(a.queue.slice(0, 6)).toEqual(b.queue.slice(0, 6));
    // First bag: current + next 6 contain every piece exactly once.
    expect(new Set([a.active!.type, ...a.queue.slice(0, 6)]).size).toBe(7);
  });

  it("spawns pieces so their bottom row sits on the first visible row", () => {
    const g = newGame();
    expect(Math.max(...ys(g))).toBe(2);
  });
});

describe("movement & collisions", () => {
  it("moves left/right and stops at the walls", () => {
    const g = newGame();
    force(g, "T");
    expect(g.input("left", 0)).toBe(true);
    expect(Math.min(...xs(g))).toBe(2);
    for (let i = 0; i < 10; i++) g.input("left", 0);
    expect(Math.min(...xs(g))).toBe(0);
    expect(g.input("left", 0)).toBe(false);
    for (let i = 0; i < 10; i++) g.input("right", 0);
    expect(Math.max(...xs(g))).toBe(BOARD_WIDTH - 1);
    expect(g.input("right", 0)).toBe(false);
  });

  it("does not move into locked cells", () => {
    const g = newGame();
    force(g, "O"); // cols 4-5, rows 1-2
    g.board[2]![3] = "J";
    expect(g.input("left", 0)).toBe(false);
    expect(Math.min(...xs(g))).toBe(4);
  });

  it("falls one row per gravity interval", () => {
    const g = newGame({ startLevel: 1 });
    force(g, "O");
    g.advance(999);
    expect(Math.max(...ys(g))).toBe(2);
    g.advance(1000);
    expect(Math.max(...ys(g))).toBe(3);
    g.advance(3000);
    expect(Math.max(...ys(g))).toBe(5);
  });
});

describe("rotation", () => {
  it("rotates T clockwise and back counter-clockwise", () => {
    const g = newGame();
    force(g, "T", 0, 3, 5);
    const before = g.activeCells();
    g.input("cw", 0);
    expect(g.active!.rotation).toBe(1);
    expect(g.activeCells().map((c) => `${c.x},${c.y}`).sort()).toEqual(["4,5", "4,6", "4,7", "5,6"]);
    g.input("ccw", 0);
    expect(g.activeCells()).toEqual(before);
  });

  it("O piece does not rotate", () => {
    const g = newGame();
    force(g, "O");
    expect(g.input("cw", 0)).toBe(false);
    expect(g.active!.rotation).toBe(0);
  });

  it("uses wall kicks when rotating against a wall", () => {
    const g = newGame();
    // Vertical I hugging the right wall (rotation 1 occupies box column 2).
    force(g, "I", 1, 7, 6);
    expect(Math.max(...xs(g))).toBe(9);
    expect(g.input("cw", 0)).toBe(true); // to rotation 2 — needs a kick to stay inside
    expect(g.active!.rotation).toBe(2);
    expect(Math.max(...xs(g))).toBeLessThanOrEqual(9);
    expect(Math.min(...xs(g))).toBeGreaterThanOrEqual(0);
  });

  it("refuses rotation when every kick collides", () => {
    const g = newGame();
    force(g, "T", 0, 3, 5);
    // Wall the piece in completely.
    for (let y = 2; y < BOARD_HEIGHT; y++) for (let x = 0; x < BOARD_WIDTH; x++) {
      const occupied = g.activeCells().some((c) => c.x === x && c.y === y);
      if (!occupied) g.board[y]![x] = "Z";
    }
    expect(g.input("cw", 0)).toBe(false);
    expect(g.active!.rotation).toBe(0);
  });
});

describe("drops & scoring", () => {
  it("awards 1 point per soft-drop step", () => {
    const g = newGame();
    force(g, "O");
    g.input("soft", 0);
    g.input("soft", 0);
    expect(g.score).toBe(2);
  });

  it("awards 2 points per hard-drop cell and locks the piece", () => {
    const g = newGame();
    force(g, "O"); // bottom at row 2, floor at row 21 => 19 cells
    g.input("hard", 0);
    expect(g.score).toBe(19 * 2);
    expect(g.piecesPlaced).toBe(1);
    expect(g.board[21]![4]).toBe("O");
    expect(g.board[20]![5]).toBe("O");
  });

  it("clears a single line: 100 × level", () => {
    const g = newGame({ startLevel: 3, autoLevel: false });
    fillRows(g, bottom(1), [3, 4, 5, 6]);
    force(g, "I"); // horizontal at row 2, cols 3-6
    g.input("hard", 0);
    expect(g.lines).toBe(1);
    expect(g.score).toBe(19 * 2 + 100 * 3);
    expect(g.lastClear?.count).toBe(1);
    expect(g.board[21]!.every((c) => c === null)).toBe(true);
  });

  it("clears two lines: 300 × level", () => {
    const g = newGame({ startLevel: 2, autoLevel: false });
    fillRows(g, bottom(2), [4, 5]);
    force(g, "O");
    g.input("hard", 0);
    expect(g.lines).toBe(2);
    expect(g.score).toBe(19 * 2 + 300 * 2);
  });

  it("clears three lines: 500 × level", () => {
    const g = newGame({ startLevel: 1 });
    fillRows(g, bottom(3), [0]);
    force(g, "I", 1, -2, 1); // vertical I in column 0, rows 1..4
    g.input("hard", 0);
    // The I is 4 tall, 3 lines below are full except col 0 → three cleared, one block remains.
    expect(g.lines).toBe(3);
    expect(g.score).toBe(500 + 2 * (21 - 4));
    expect(g.board[21]![0]).toBe("I");
  });

  it("clears four lines (CubeLines): 800 × level", () => {
    const g = newGame({ startLevel: 4, autoLevel: false });
    fillRows(g, bottom(4), [9]);
    force(g, "I", 1, 7, 1); // vertical I in column 9
    g.input("hard", 0);
    expect(g.lines).toBe(4);
    expect(g.quads).toBe(1);
    expect(g.score).toBe(2 * (21 - 4) + 800 * 4);
    expect(g.board.slice(-4).every((row) => row.every((c) => c === null))).toBe(true);
  });

  it("shifts rows above a cleared line down", () => {
    const g = newGame();
    fillRows(g, bottom(1), [3, 4, 5, 6]);
    g.board[20]![0] = "S";
    force(g, "I");
    g.input("hard", 0);
    expect(g.board[21]![0]).toBe("S");
  });
});

describe("levels", () => {
  it("uses the documented gravity intervals", () => {
    expect([1, 2, 3, 4, 5].map(gravityIntervalMs)).toEqual([1000, 750, 500, 350, 200]);
  });

  it("levels up every 10 lines in auto mode and caps at 5", () => {
    expect(levelForLines(1, 9, true)).toBe(1);
    expect(levelForLines(1, 10, true)).toBe(2);
    expect(levelForLines(3, 25, true)).toBe(5);
    expect(levelForLines(1, 400, true)).toBe(5);
    expect(levelForLines(2, 400, false)).toBe(2);
  });

  it("applies the level change after a clear crosses the threshold", () => {
    const g = newGame({ startLevel: 1, autoLevel: true });
    g.lines = 9;
    fillRows(g, bottom(1), [3, 4, 5, 6]);
    force(g, "I");
    g.input("hard", 0);
    expect(g.lines).toBe(10);
    expect(g.level).toBe(2);
    // The clear itself was scored at the level in effect before the level-up.
    expect(g.score).toBe(19 * 2 + 100);
    expect(g.intervalMs).toBe(750);
  });

  it("keeps the chosen level in manual mode", () => {
    const g = newGame({ startLevel: 5, autoLevel: false });
    expect(g.intervalMs).toBe(200);
    g.lines = 9;
    fillRows(g, bottom(1), [3, 4, 5, 6]);
    force(g, "I");
    g.input("hard", 0);
    expect(g.level).toBe(5);
  });
});

describe("game over", () => {
  it("ends when a new piece cannot spawn and ignores further input", () => {
    const g = newGame();
    for (let y = 2; y < BOARD_HEIGHT; y++) for (let x = 1; x < BOARD_WIDTH; x++) g.board[y]![x] = "Z";
    force(g, "O", 0, 4, 0); // sits in the hidden zone on top of the stack
    g.input("hard", 500);
    expect(g.over).toBe(true);
    expect(g.endedAt).toBe(500);
    const events = g.events.length;
    expect(g.input("left", 600)).toBe(false);
    expect(g.events.length).toBe(events);
  });

  it("ends by itself when nobody plays", () => {
    const g = newGame({ startLevel: 5 });
    g.advance(60 * 60 * 1000);
    expect(g.over).toBe(true);
    expect(g.piecesPlaced).toBeGreaterThan(5);
  });
});

describe("replay & encoding", () => {
  const playRandom = (seed: number) => {
    const g = new CubeLinesGame({ seed, startLevel: 2, autoLevel: true });
    const rnd = createRng(seed * 31 + 1);
    let t = 0;
    for (let i = 0; i < 5000 && !g.over; i++) {
      t += Math.floor(rnd() * 120);
      if (rnd() < 0.3) g.advance(t); // rAF ticks between inputs must not change the outcome
      const action = CUBE_LINES_ACTIONS[Math.floor(rnd() * CUBE_LINES_ACTIONS.length)] as CubeLinesAction;
      g.input(action, t);
    }
    g.advance(t + 60 * 60 * 1000);
    return g;
  };

  it("round-trips the event log encoding", () => {
    const events = [
      { t: 0, action: "left" as const },
      { t: 15, action: "cw" as const },
      { t: 15, action: "hard" as const },
      { t: 123456, action: "ccw" as const },
    ];
    const encoded = encodeEvents(events);
    expect(encoded).toBe("l0.cf.h0.a2n8x");
    expect(decodeEvents(encoded)).toEqual(events);
    expect(decodeEvents("")).toEqual([]);
  });

  it("rejects malformed tokens", () => {
    expect(() => decodeEvents("x10")).toThrow();
    expect(() => decodeEvents("l")).toThrow();
    expect(() => decodeEvents("l1..r2")).toThrow();
  });

  it("replays a recorded game to identical stats", () => {
    for (const seed of [1, 2, 3, 99, 123456]) {
      const g = playRandom(seed);
      expect(g.over).toBe(true);
      const replayed = replayCubeLines(g.settings, decodeEvents(encodeEvents(g.events)));
      expect(replayed).toEqual(g.stats());
    }
  });

  it("detects a tampered log (different seed → different outcome)", () => {
    const g = playRandom(5);
    const replayed = replayCubeLines({ ...g.settings, seed: 6 }, g.events);
    expect(replayed).not.toEqual(g.stats());
  });
});
