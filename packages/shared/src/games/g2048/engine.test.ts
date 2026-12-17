import { describe, it, expect } from "vitest";
import {
  G2048_LEVELS,
  G2048_UNDO_LIMIT,
  Game2048,
  game2048EventCodec,
  hasMoves,
  moveBoard,
  replayGame2048,
  restoreGame2048,
  slideLine,
  suggestMove,
  type Settings2048,
} from "./engine.js";
import { G2048_ACHIEVEMENTS } from "./achievements.js";

const settings = (o: Partial<Settings2048> = {}): Settings2048 => ({
  seed: 42, difficulty: 2, continueAfterWin: true, mode: "classic", ...o,
});

/** Game with a hand-set board (4×4 unless the level says otherwise). */
const withBoard = (board: number[], o: Partial<Settings2048> = {}) => {
  const g = new Game2048(settings(o));
  g.board = board.slice();
  g.maxTile = Math.max(...board);
  return g;
};

describe("slideLine (pure merge rules)", () => {
  it.each([
    [[2, 2, 0, 0], [4, 0, 0, 0], 4, 1],
    [[2, 0, 2, 0], [4, 0, 0, 0], 4, 1],
    [[2, 2, 2, 0], [4, 2, 0, 0], 4, 1],
    [[2, 2, 2, 2], [4, 4, 0, 0], 8, 2],
    [[4, 4, 8, 0], [8, 8, 0, 0], 8, 1], // merged 8 is not merged again with the existing 8
    [[2, 2, 4, 0], [4, 4, 0, 0], 4, 1], // ditto for 4
    [[8, 4, 2, 2], [8, 4, 4, 0], 4, 1],
    [[2, 4, 8, 16], [2, 4, 8, 16], 0, 0],
    [[0, 0, 0, 0], [0, 0, 0, 0], 0, 0],
    [[1024, 1024, 0, 0], [2048, 0, 0, 0], 2048, 1],
  ])("%j → %j (+%i, %i merges)", (input, line, gained, merges) => {
    const r = slideLine(input);
    expect(r.line).toEqual(line);
    expect(r.gained).toBe(gained);
    expect(r.merges).toBe(merges);
  });
});

describe("moveBoard in all four directions", () => {
  const b = [
    2, 2, 0, 0,
    0, 4, 0, 4,
    2, 0, 0, 2,
    0, 0, 8, 8,
  ];
  it("left", () => expect(moveBoard(b, 4, "left").board).toEqual([4, 0, 0, 0, 8, 0, 0, 0, 4, 0, 0, 0, 16, 0, 0, 0]));
  it("right", () => expect(moveBoard(b, 4, "right").board).toEqual([0, 0, 0, 4, 0, 0, 0, 8, 0, 0, 0, 4, 0, 0, 0, 16]));
  it("up", () => expect(moveBoard(b, 4, "up").board).toEqual([4, 2, 8, 4, 0, 4, 0, 2, 0, 0, 0, 8, 0, 0, 0, 0]));
  it("down", () => expect(moveBoard(b, 4, "down").board).toEqual([0, 0, 0, 0, 0, 0, 0, 4, 0, 2, 0, 2, 4, 4, 8, 8]));

  it("reports no movement for a blocked direction and never mutates the input", () => {
    const blocked = [2, 4, 8, 16, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const copy = blocked.slice();
    expect(moveBoard(blocked, 4, "left").moved).toBe(false);
    expect(moveBoard(blocked, 4, "up").moved).toBe(false);
    expect(blocked).toEqual(copy);
  });

  it("describes transitions for animations", () => {
    const r = moveBoard([2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4, "left");
    expect(r.transitions.find((t) => t.to === 0)).toEqual({ to: 0, from: [0, 1], value: 4, merged: true });
  });
});

describe("spawning", () => {
  it("starts with two tiles of 2 or 4 on an otherwise empty board", () => {
    for (let seed = 0; seed < 50; seed++) {
      const g = new Game2048(settings({ seed }));
      const tiles = g.board.filter((v) => v !== 0);
      expect(tiles).toHaveLength(2);
      for (const t of tiles) expect([2, 4]).toContain(t);
    }
  });

  it("spawns ~90% twos and ~10% fours", () => {
    let fours = 0;
    let total = 0;
    for (let seed = 0; seed < 3000; seed++) {
      const g = new Game2048(settings({ seed }));
      for (const v of g.board) if (v) { total++; if (v === 4) fours++; }
    }
    expect(fours / total).toBeGreaterThan(0.08);
    expect(fours / total).toBeLessThan(0.12);
  });

  it("adds exactly one tile after a valid move and none after an invalid one", () => {
    const g = withBoard([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(g.input("left", 0)).toBe(false);
    expect(g.board.filter(Boolean)).toHaveLength(1);
    expect(g.moves).toBe(0);
    expect(g.events).toHaveLength(0);
    expect(g.input("right", 0)).toBe(true);
    expect(g.board.filter(Boolean)).toHaveLength(2);
    expect(g.moves).toBe(1);
  });

  it("is deterministic per seed", () => {
    const a = new Game2048(settings({ seed: 9 }));
    const b = new Game2048(settings({ seed: 9 }));
    for (const d of ["left", "up", "right", "down"] as const) { a.input(d, 0); b.input(d, 0); }
    expect(a.board).toEqual(b.board);
  });
});

describe("scoring & counters", () => {
  it("adds the value of every merged tile, counts merges and moves", () => {
    const g = withBoard([2, 2, 4, 4, 8, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    g.input("left", 0);
    expect(g.score).toBe(4 + 8 + 16);
    expect(g.merges).toBe(3);
    expect(g.moves).toBe(1);
    expect(g.maxTile).toBe(16);
  });

  it("gives no points for a slide without merges", () => {
    const g = withBoard([0, 2, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    g.input("left", 0);
    expect(g.score).toBe(0);
    expect(g.merges).toBe(0);
  });

  it("counts created 2048 tiles", () => {
    const g = withBoard([1024, 1024, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], { difficulty: 3 });
    g.input("left", 0);
    expect(g.tiles2048).toBe(1);
  });
});

describe("win, continue & game over", () => {
  it("wins at the level target and keeps playing by default", () => {
    const g = withBoard([256, 256, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], { difficulty: 2 }); // target 512
    g.input("left", 0);
    expect(g.won).toBe(true);
    expect(g.over).toBe(false);
    expect(g.input("right", 0)).toBe(true); // continue playing
    expect(g.input("finish", 0)).toBe(true);
    expect(g.over).toBe(true);
    expect(g.gameOver).toBe(false);
  });

  it("ends at the target when continueAfterWin is off", () => {
    const g = withBoard([256, 256, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], { difficulty: 2, continueAfterWin: false });
    g.input("left", 0);
    expect(g.won).toBe(true);
    expect(g.over).toBe(true);
  });

  it("cannot finish voluntarily before winning", () => {
    const g = new Game2048(settings());
    expect(g.input("finish", 0)).toBe(false);
  });

  it("detects game over (full board, no equal neighbours) and blocks moves", () => {
    expect(hasMoves([2, 4, 2, 4, 2, 4, 2, 4, 2], 3)).toBe(false);
    expect(hasMoves([2, 4, 2, 4, 2, 4, 2, 4, 4], 3)).toBe(true);
    expect(hasMoves([2, 4, 2, 4, 0, 4, 2, 4, 2], 3)).toBe(true);
    const g = withBoard([2, 4, 2, 4, 2, 4, 2, 4, 0], { difficulty: 1 });
    // Only "right"/"down" fill the hole; whichever spawn comes in, check the result is consistent.
    g.input("down", 0);
    expect(g.over).toBe(!hasMoves(g.board, 3));
    if (g.over) {
      expect(g.gameOver).toBe(true);
      expect(g.input("left", 1)).toBe(false);
    }
  });
});

describe("undo", () => {
  it("restores board, score, counters and the spawn RNG (one per game)", () => {
    const g = new Game2048(settings({ seed: 3 }));
    expect(g.canUndo).toBe(false);
    const before = g.board.slice();
    let dir: "left" | "right" | "up" | "down" = "left";
    for (const d of ["left", "right", "up", "down"] as const) if (moveBoard(g.board, 4, d).moved) { dir = d; break; }
    g.input(dir, 100);
    const after = g.board.slice();
    expect(g.canUndo).toBe(true);
    expect(g.input("undo", 200)).toBe(true);
    expect(g.board).toEqual(before);
    expect(g.moves).toBe(0);
    expect(g.undosUsed).toBe(1);
    // Same move again → same spawned tile (no re-rolling through undo).
    g.input(dir, 300);
    expect(g.board).toEqual(after);
    expect(g.canUndo).toBe(G2048_UNDO_LIMIT > 1);
    expect(g.input("undo", 400)).toBe(false);
  });
});

describe("hints", () => {
  it("never suggests an invalid move and prefers merges", () => {
    expect(suggestMove([2, 4, 2, 4, 2, 4, 2, 4, 2], 3)).toBeNull();
    const board = [2, 2, 0, 0, 4, 8, 16, 32, 64, 128, 256, 512, 2, 4, 8, 16];
    const dir = suggestMove(board, 4)!;
    expect(moveBoard(board, 4, dir).moved).toBe(true);
    expect(["left", "right"]).toContain(dir); // the only merge is horizontal
  });

  it("is deterministic and counted", () => {
    const g = new Game2048(settings({ seed: 5 }));
    expect(g.input("hint", 0)).toBe(true);
    const h = g.hint;
    expect(h).toBe(suggestMove(g.board, 4));
    expect(g.hintsUsed).toBe(1);
  });
});

describe("levels", () => {
  it("has the five documented configurations", () => {
    expect(G2048_LEVELS.map((l) => [l.size, l.target])).toEqual([[3, 128], [4, 512], [4, 2048], [5, 4096], [6, 8192]]);
    for (const l of G2048_LEVELS) {
      const g = new Game2048(settings({ difficulty: l.level }));
      expect(g.board).toHaveLength(l.size * l.size);
      expect(g.target).toBe(l.target);
    }
  });
});

describe("replay, resume & timer", () => {
  const play = (seed: number, difficulty: number, n: number) => {
    const g = new Game2048(settings({ seed, difficulty }));
    const order = ["left", "down", "right", "down"] as const;
    let t = 500;
    for (let i = 0; i < n && !g.over; i++) {
      t += 120;
      if (i === 7) g.input("hint", t);
      if (i === 9) g.input("undo", t);
      const d = order[i % 4]!;
      if (!g.input(d, t)) for (const alt of ["up", "left", "right", "down"] as const) if (g.input(alt, t)) break;
    }
    return g;
  };

  it("round-trips the log", () => {
    const events = [{ t: 0, action: "left" as const }, { t: 300, action: "undo" as const }, { t: 300, action: "hint" as const }];
    expect(game2048EventCodec.encode(events)).toBe("l0.z8c.h0");
    expect(game2048EventCodec.decode("l0.z8c.h0")).toEqual(events);
    expect(() => game2048EventCodec.decode("q1")).toThrow();
  });

  it("replays finished games to identical stats on every level", () => {
    for (const difficulty of [1, 2, 3, 4, 5]) {
      const g = play(difficulty * 11, difficulty, 5000);
      // A long Expert game can still be running after the target — bank it like a player would.
      if (!g.over) g.input("finish", g.t + 100);
      expect(g.over).toBe(true);
      const replayed = replayGame2048(g.settings, game2048EventCodec.decode(game2048EventCodec.encode(g.events)));
      expect(replayed).toEqual(g.stats());
    }
  });

  it("restores an unfinished game exactly from its log (resume after reload)", () => {
    const g = play(77, 3, 40);
    const restored = restoreGame2048(g.settings, game2048EventCodec.decode(game2048EventCodec.encode(g.events)));
    expect(restored.board).toEqual(g.board);
    expect(restored.stats()).toEqual(g.stats());
    expect(restored.canUndo).toBe(g.canUndo);
  });

  it("timer starts on the first successful move", () => {
    const g = new Game2048(settings({ seed: 1 }));
    g.advance(5000);
    expect(g.elapsedMs).toBe(0);
    for (const d of ["left", "right", "up", "down"] as const) if (g.input(d, 5000)) break;
    expect(g.advance(5900)).toBe(false);
    expect(g.advance(6000)).toBe(true);
    expect(g.elapsedMs).toBe(1000);
  });
});

describe("achievements", () => {
  const codes = (game: Record<string, unknown>, totals: Record<string, number> = {}) =>
    G2048_ACHIEVEMENTS.filter((a) => a.isUnlocked({ game: { score: 0, level: 1, ...game }, totals })).map((a) => a.code);

  it("unlocks by the documented conditions", () => {
    expect(codes({ merges: 0, maxTile: 4 })).toEqual([]);
    expect(codes({ merges: 3, maxTile: 128, undosUsed: 1, hintsUsed: 2 })).toEqual(["first_merge", "getting_started"]);
    expect(codes({ merges: 9, maxTile: 4096, won: true, undosUsed: 0, hintsUsed: 0, difficulty: 5 })).toEqual([
      "first_merge", "getting_started", "smart_player", "club_1024", "master_2048", "beyond_2048",
      "perfect_strategy", "no_help_needed", "puzzle_champion",
    ]);
    expect(codes({}, { gamesPlayed: 50 })).toEqual(["persistent_player"]);
  });
});
