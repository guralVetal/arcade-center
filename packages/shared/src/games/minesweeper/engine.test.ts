import { describe, it, expect } from "vitest";
import { createRng } from "../cube-lines/engine.js";
import {
  CellState,
  MINESWEEPER_LEVELS,
  MinesweeperGame,
  minesweeperEventCodec,
  minesweeperScore,
  replayMinesweeper,
  type MinesweeperSettings,
} from "./engine.js";
import { MINESWEEPER_ACHIEVEMENTS } from "./achievements.js";

const settings = (o: Partial<MinesweeperSettings> = {}): MinesweeperSettings => ({
  seed: 7, difficulty: 1, questionMarks: true, mode: "classic", ...o,
});

/** A game with a hand-placed mine layout (as if the first reveal already generated it). */
const withMines = (mines: number[], o: Partial<MinesweeperSettings> = {}) => {
  const g = new MinesweeperGame(settings(o));
  (g as { mineCount: number }).mineCount = mines.length;
  g.mines = new Uint8Array(g.size);
  for (const m of mines) g.mines[m] = 1;
  for (let i = 0; i < g.size; i++) g.adjacent[i] = g.neighbours(i).reduce((n, j) => n + g.mines![j]!, 0);
  g.startedAt = 0;
  return g;
};
const idx = (g: MinesweeperGame, r: number, c: number) => r * g.cols + c;
const countState = (g: MinesweeperGame, s: CellState) => Array.from(g.state).filter((x) => x === s).length;

describe("levels & generation", () => {
  it("has the five documented presets", () => {
    expect(MINESWEEPER_LEVELS.map((l) => [l.rows, l.cols, l.mines])).toEqual([
      [9, 9, 10], [12, 12, 20], [16, 16, 40], [16, 30, 99], [20, 30, 150],
    ]);
  });

  it.each([1, 2, 3, 4, 5])("level %i places exactly the preset number of distinct mines in bounds", (difficulty) => {
    for (const seed of [1, 2, 3]) {
      const g = new MinesweeperGame(settings({ seed, difficulty }));
      expect(g.mines).toBeNull(); // nothing before the first click
      g.input("reveal", Math.floor(g.size / 2), 0);
      expect(g.mines).toHaveLength(g.size);
      expect(Array.from(g.mines!).filter((m) => m === 1)).toHaveLength(g.mineCount);
    }
  });

  it("first click is always safe and opens an area (no mines around it)", () => {
    for (let seed = 1; seed <= 50; seed++) {
      for (const difficulty of [1, 5]) {
        const g = new MinesweeperGame(settings({ seed, difficulty }));
        const first = createRng(seed)() < 0.5 ? 0 : g.size - 1;
        g.input("reveal", first, 0);
        expect(g.isMine(first)).toBe(false);
        expect(g.neighbours(first).some((n) => g.isMine(n))).toBe(false);
        expect(g.over).toBe(false);
        expect(g.revealed).toBeGreaterThan(1);
      }
    }
  });

  it("computes correct number hints", () => {
    const g = new MinesweeperGame(settings({ seed: 11, difficulty: 3 }));
    g.input("reveal", 0, 0);
    for (let i = 0; i < g.size; i++) {
      if (g.isMine(i)) continue;
      expect(g.adjacent[i]).toBe(g.neighbours(i).filter((n) => g.isMine(n)).length);
    }
  });

  it("is deterministic per seed", () => {
    const a = new MinesweeperGame(settings({ seed: 5, difficulty: 3 }));
    const b = new MinesweeperGame(settings({ seed: 5, difficulty: 3 }));
    a.input("reveal", 100, 0);
    b.input("reveal", 100, 0);
    expect(Array.from(a.mines!)).toEqual(Array.from(b.mines!));
  });
});

describe("revealing & flood fill", () => {
  it("opens a single numbered cell", () => {
    const g = withMines([0]);
    expect(g.input("reveal", 1, 0)).toBe(true);
    expect(g.state[1]).toBe(CellState.Revealed);
    expect(g.revealed).toBe(1);
    expect(g.numbered).toBe(1);
  });

  it("flood-fills empty regions up to the numbered border, skipping flags", () => {
    const g = withMines([0]);
    g.input("flag", idx(g, 8, 8), 0);
    g.input("reveal", idx(g, 4, 4), 0);
    // Everything except the mine, its 3 numbered neighbours' interior… all safe cells but the flag open.
    expect(g.state[idx(g, 8, 8)]).toBe(CellState.Flagged);
    expect(g.state[0]).toBe(CellState.Hidden);
    expect(g.revealed).toBe(81 - 1 - 1);
    expect(g.lastReveal!.cells[0]).toBe(idx(g, 4, 4));
  });

  it("handles the largest board without recursion", () => {
    const g = withMines([], { difficulty: 5 });
    g.input("reveal", 0, 0);
    expect(g.revealed).toBe(600);
  });

  it("refuses to open flagged or already opened cells", () => {
    const g = withMines([0, 40]);
    g.input("flag", 1, 0);
    expect(g.input("reveal", 1, 0)).toBe(false);
    g.input("reveal", 2, 0);
    const revealed = g.revealed;
    expect(g.input("reveal", 2, 0)).toBe(false); // number without flags around → no chord
    expect(g.revealed).toBe(revealed);
  });
});

describe("flags & question marks", () => {
  it("cycles hidden → flag → ? → hidden with question marks", () => {
    const g = withMines([0]);
    g.input("flag", 5, 0);
    expect(g.state[5]).toBe(CellState.Flagged);
    expect(g.flags).toBe(1);
    g.input("flag", 5, 0);
    expect(g.state[5]).toBe(CellState.Questioned);
    expect(g.flags).toBe(0);
    g.input("flag", 5, 0);
    expect(g.state[5]).toBe(CellState.Hidden);
  });

  it("cycles hidden ↔ flag without question marks", () => {
    const g = withMines([0], { questionMarks: false });
    g.input("flag", 5, 0);
    g.input("flag", 5, 0);
    expect(g.state[5]).toBe(CellState.Hidden);
  });

  it("allows more flags than mines (remaining goes negative) and counts mistakes", () => {
    const g = withMines([0]);
    for (const c of [1, 2, 3]) g.input("flag", c, 0);
    expect(g.flags).toBe(3);
    expect(g.mineCount - g.flags).toBe(-2); // Remaining Mines = Total - Flags
    expect(g.flagMistakes).toBe(3);
  });

  it("cannot flag before the first reveal", () => {
    const g = new MinesweeperGame(settings());
    expect(g.input("flag", 3, 0)).toBe(false);
  });
});

describe("chording", () => {
  it("opens remaining neighbours when flags match the number", () => {
    const g = withMines([0, 2]);
    g.input("reveal", 1, 0); // "2"
    g.input("flag", 0, 0);
    g.input("flag", 2, 0);
    expect(g.input("chord", 1, 0)).toBe(true);
    expect(g.state[idx(g, 1, 0)]).toBe(CellState.Revealed);
    expect(g.state[idx(g, 1, 1)]).toBe(CellState.Revealed);
    expect(g.state[idx(g, 1, 2)]).toBe(CellState.Revealed);
    expect(g.over).toBe(false);
  });

  it("does nothing when the flag count doesn't match", () => {
    const g = withMines([0, 2]);
    g.input("reveal", 1, 0);
    g.input("flag", 0, 0);
    expect(g.input("chord", 1, 0)).toBe(false);
  });

  it("explodes when a flag is wrong", () => {
    const g = withMines([0, 2]);
    g.input("reveal", 1, 0);
    g.input("flag", 0, 0);
    g.input("flag", idx(g, 1, 1), 0); // wrong flag
    g.input("chord", 1, 0);
    expect(g.over).toBe(true);
    expect(g.won).toBe(false);
    expect(g.exploded).toBe(2);
    expect(g.flagAccuracy()).toEqual({ correct: 1, wrong: 1 });
  });

  it("a click on a revealed number chords too", () => {
    const g = withMines([0]);
    g.input("reveal", 1, 0);
    g.input("flag", 0, 0);
    expect(g.input("reveal", 1, 0)).toBe(true);
    expect(g.chords).toBe(1);
  });
});

describe("win, loss & timer", () => {
  it("loses on a mine and stops everything", () => {
    const g = withMines([40]);
    g.input("reveal", 31, 1000); // a "1" next to the mine — opens just that cell
    expect(g.revealed).toBe(1);
    g.input("reveal", 40, 5000);
    expect(g.over).toBe(true);
    expect(g.won).toBe(false);
    expect(g.exploded).toBe(40);
    expect(g.input("reveal", 80, 6000)).toBe(false);
    g.advance(60_000);
    expect(g.elapsedMs).toBe(5000);
  });

  it("wins when every safe cell is open, flags not required", () => {
    const g = withMines([0]);
    g.input("reveal", 80, 0);
    expect(g.over).toBe(true);
    expect(g.won).toBe(true);
    expect(g.flags).toBe(0);
  });

  it("timer starts on the first reveal and reports changes per second", () => {
    const g = new MinesweeperGame(settings());
    g.advance(3000);
    expect(g.elapsedMs).toBe(0);
    g.input("reveal", 40, 3000);
    expect(g.advance(3500)).toBe(false);
    expect(g.advance(4000)).toBe(true);
    expect(g.elapsedMs).toBe(1000);
  });
});

describe("scoring", () => {
  it("counts revealed and numbered cells, then win bonuses", () => {
    expect(minesweeperScore({ difficulty: 1, revealed: 10, numbered: 4, won: false, durationMs: 0, usedFlags: true }).total).toBe(18);
    const win = minesweeperScore({ difficulty: 3, revealed: 216, numbered: 100, won: true, durationMs: 100_000, usedFlags: false });
    expect(win.revealPoints).toBe(216 + 200);
    expect(win.winBonus).toBe(1000);
    expect(win.speedBonus).toBe((300 - 100) * 5 * 2);
    expect(win.noFlagBonus).toBe(500);
    expect(win.total).toBe(416 + 1000 + 2000 + 500);
  });

  it("speed bonus never goes negative and difficulty multiplies", () => {
    const slow = minesweeperScore({ difficulty: 5, revealed: 0, numbered: 0, won: true, durationMs: 10_000_000, usedFlags: true });
    expect(slow.speedBonus).toBe(0);
    expect(slow.winBonus).toBe(2500);
  });

  it("never scores a cell twice", () => {
    const g = withMines([0]);
    g.input("reveal", 1, 0);
    const s = g.stats().score;
    g.input("reveal", 1, 0);
    expect(g.stats().score).toBe(s);
  });
});

describe("replay & encoding", () => {
  const playRandom = (seed: number, difficulty: number) => {
    const g = new MinesweeperGame(settings({ seed, difficulty }));
    const rnd = createRng(seed * 13 + 5);
    let t = 0;
    for (let i = 0; i < 2000 && !g.over; i++) {
      t += Math.floor(rnd() * 400);
      const cell = Math.floor(rnd() * g.size);
      const r = rnd();
      g.input(r < 0.75 ? "reveal" : r < 0.95 ? "flag" : "chord", cell, t);
      if (rnd() < 0.2) g.advance(t + 50);
    }
    return g;
  };

  it("round-trips the log", () => {
    const events = [
      { t: 0, action: "reveal" as const, cell: 40 },
      { t: 1500, action: "flag" as const, cell: 599 },
      { t: 1500, action: "chord" as const, cell: 3 },
    ];
    const encoded = minesweeperEventCodec.encode(events);
    expect(encoded).toBe("r14:0.fgn:15o.c3:0");
    expect(minesweeperEventCodec.decode(encoded)).toEqual(events);
    expect(() => minesweeperEventCodec.decode("x1:2")).toThrow();
    expect(() => minesweeperEventCodec.decode("r1")).toThrow();
  });

  it("replays games to identical stats", () => {
    for (const [seed, difficulty] of [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]] as const) {
      const g = playRandom(seed, difficulty);
      const replayed = replayMinesweeper(g.settings, minesweeperEventCodec.decode(minesweeperEventCodec.encode(g.events)));
      expect(replayed).toEqual(g.stats());
    }
  });
});

describe("achievements", () => {
  const unlocked = (game: Record<string, unknown>, totals: Record<string, number> = {}) =>
    MINESWEEPER_ACHIEVEMENTS.filter((a) => a.isUnlocked({ game: { score: 0, level: 1, ...game }, totals })).map((a) => a.code);

  it("unlocks by the documented conditions", () => {
    const base = { won: true, mines: 10, correctFlags: 0, wrongFlags: 0, flagMistakes: 1 };
    expect(unlocked({ won: false, difficulty: 1 })).toEqual([]);
    expect(unlocked({ ...base, difficulty: 1, durationMs: 90_000 })).toEqual(["first_win", "beginner_master"]);
    expect(unlocked({ ...base, difficulty: 1, durationMs: 59_000 })).toContain("speed_demon");
    expect(unlocked({ ...base, difficulty: 3, durationMs: 1 })).toEqual(["first_win", "intermediate"]);
    expect(unlocked({ ...base, difficulty: 5, durationMs: 299_000 })).toEqual(["first_win", "expert", "lightning"]);
    expect(unlocked({ ...base, difficulty: 2, correctFlags: 10, flagMistakes: 0 })).toEqual(["first_win", "flag_master", "perfect_game"]);
    expect(unlocked({ won: false }, { wins: 50 })).toEqual(["first_win", "minesweeper_master"]);
  });
});
