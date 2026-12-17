import { describe, it, expect } from "vitest";
import {
  MEMORY_CONFIG,
  MEMORY_LEVELS,
  MEMORY_THEMES,
  MEMORY_THEME_CODES,
  MemoryGame,
  createMemoryDeck,
  fisherYates,
  memoryComboBonus,
  memoryEventCodec,
  memoryScore,
  replayMemory,
  type MemorySettings,
} from "./engine.js";
import { MEMORY_ACHIEVEMENTS } from "./achievements.js";
import { createRng } from "../cube-lines/engine.js";

const settings = (over: Partial<MemorySettings> = {}): MemorySettings =>
  ({ seed: 42, difficulty: 1, theme: "emojis", mode: "classic", ...over });

/** Cell indexes of every pair, in pair-id order. */
const pairsOf = (g: MemoryGame): [number, number][] => {
  const byPair = new Map<number, number[]>();
  g.cards.forEach((c) => byPair.set(c.pairId, [...(byPair.get(c.pairId) ?? []), c.id]));
  return [...byPair.values()] as [number, number][];
};

/** Two face-down cards that do not match. */
const mismatchOf = (g: MemoryGame): [number, number] => {
  const down = g.cards.filter((c) => c.state === "down");
  const a = down[0]!;
  return [a.id, down.find((c) => c.pairId !== a.pairId)!.id];
};

/** Finds every pair without a miss, one flip per `step` ms. */
const playPerfect = (g: MemoryGame, start = 1000, step = 500) => {
  let t = start;
  for (const [a, b] of pairsOf(g)) {
    if (g.cards[a]!.state === "matched") continue;
    g.input("flip", a, t);
    g.input("flip", b, (t += step));
    t += step;
  }
  return g;
};

describe("deck", () => {
  it.each(MEMORY_LEVELS)("level $level deals $rows×$cols with every pair exactly twice", (l) => {
    const g = new MemoryGame(settings({ difficulty: l.level }));
    expect(g.size).toBe(l.rows * l.cols);
    expect(g.size).toBe(l.pairs * 2);
    expect(g.size % 2).toBe(0);
    const pairs = pairsOf(g);
    expect(pairs).toHaveLength(l.pairs);
    for (const [a, b] of pairs) {
      expect(a).not.toBe(b);
      expect(g.cards[a]!.symbol).toBe(g.cards[b]!.symbol);
    }
    expect(new Set(g.cards.map((c) => c.symbol[0])).size).toBe(l.pairs);
    expect(g.cards.every((c) => c.state === "down")).toBe(true);
    expect(g.cards.map((c) => c.id)).toEqual(g.cards.map((_, i) => i));
  });

  it("is deterministic per seed and differs between seeds", () => {
    const layout = (seed: number) => createMemoryDeck(seed, 18, "animals").map((c) => c.pairId).join(",");
    expect(layout(7)).toBe(layout(7));
    const layouts = new Set(Array.from({ length: 30 }, (_, seed) => layout(seed)));
    expect(layouts.size).toBe(30);
  });

  it("the theme changes the faces but not the layout", () => {
    const a = createMemoryDeck(5, 10, "fruits");
    const b = createMemoryDeck(5, 10, "technology");
    expect(a.map((c) => c.pairId)).toEqual(b.map((c) => c.pairId));
    expect(a.map((c) => c.symbol[0])).not.toEqual(b.map((c) => c.symbol[0]));
  });

  it("every theme has unique symbols for the largest board", () => {
    expect(MEMORY_THEME_CODES.length).toBeGreaterThanOrEqual(5);
    for (const code of MEMORY_THEME_CODES) {
      const glyphs = MEMORY_THEMES[code].symbols.map((s) => s[0]);
      expect(new Set(glyphs).size).toBe(glyphs.length);
      expect(glyphs.length).toBeGreaterThanOrEqual(MEMORY_LEVELS.at(-1)!.pairs);
    }
  });

  it("Fisher–Yates keeps every item and is roughly uniform", () => {
    const rng = createRng(123);
    const firstPosition = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) {
      const out = fisherYates([0, 1, 2, 3], rng);
      expect([...out].sort()).toEqual([0, 1, 2, 3]);
      firstPosition[out[0]!]!++;
    }
    for (const n of firstPosition) expect(n).toBeGreaterThan(850);
  });
});

describe("moves", () => {
  it("opens a card, counts a move only after the second one and keeps a found pair open", () => {
    const g = new MemoryGame(settings());
    const [a, b] = pairsOf(g)[0]!;
    expect(g.input("flip", a, 100)).toBe(true);
    expect(g.cards[a]!.state).toBe("up");
    expect(g.moves).toBe(0);
    expect(g.input("flip", a, 150)).toBe(false); // the same card twice
    expect(g.input("flip", b, 200)).toBe(true);
    expect(g).toMatchObject({ moves: 1, matches: 1, misses: 0, combo: 1, first: null, pending: null });
    expect([g.cards[a]!.state, g.cards[b]!.state]).toEqual(["matched", "matched"]);
    expect(g.input("flip", a, 300)).toBe(false); // found pairs are out of play
    expect(g.moves).toBe(1);
  });

  it("closes a mismatched pair after the delay and blocks a third card meanwhile", () => {
    const g = new MemoryGame(settings());
    const [a, b] = mismatchOf(g);
    const third = g.cards.find((c) => c.id !== a && c.id !== b)!.id;
    g.input("flip", a, 100);
    g.input("flip", b, 200);
    expect(g).toMatchObject({ moves: 1, misses: 1, matches: 0, locked: true });
    expect(g.input("flip", third, 200 + MEMORY_CONFIG.mismatchDelayMs - 1)).toBe(false);
    expect(g.cards[third]!.state).toBe("down");
    expect(g.advance(200 + MEMORY_CONFIG.mismatchDelayMs)).toBe(true);
    expect([g.cards[a]!.state, g.cards[b]!.state]).toEqual(["down", "down"]);
    expect(g.input("flip", third, 200 + MEMORY_CONFIG.mismatchDelayMs)).toBe(true);
    expect(g.events).toHaveLength(3);
  });

  it("ignores out-of-range cells", () => {
    const g = new MemoryGame(settings());
    expect(g.input("flip", -1, 0)).toBe(false);
    expect(g.input("flip", g.size, 0)).toBe(false);
    expect(g.input("flip", 1.5, 0)).toBe(false);
    expect(g.startedAt).toBeNull();
  });
});

describe("timer", () => {
  it("starts with the first card, follows game time and stops on a win", () => {
    const g = new MemoryGame(settings());
    g.advance(5000);
    expect(g.elapsedMs).toBe(0);
    playPerfect(g, 6000, 500);
    expect(g.over && g.won).toBe(true);
    const end = g.elapsedMs;
    expect(end).toBe(g.endedAt! - 6000);
    g.advance(999_999);
    expect(g.elapsedMs).toBe(end);
    expect(g.input("flip", 0, 999_999)).toBe(false);
  });

  it("advance reports a change once per displayed second", () => {
    const g = new MemoryGame(settings());
    g.input("flip", 0, 0);
    expect(g.advance(500)).toBe(false);
    expect(g.advance(1000)).toBe(true);
    expect(g.advance(1001)).toBe(false);
  });
});

describe("combo and score", () => {
  it("combo bonuses follow the table", () => {
    expect([1, 2, 3, 4, 5, 9].map(memoryComboBonus)).toEqual([0, 25, 50, 75, 75, 75]);
  });

  it("a streak earns bonuses, a miss resets it and nothing is scored twice", () => {
    const g = new MemoryGame(settings());
    const pairs = pairsOf(g);
    let t = 0;
    const find = (i: number) => { g.input("flip", pairs[i]![0], (t += 300)); g.input("flip", pairs[i]![1], (t += 300)); };
    find(0); find(1); find(2);
    expect(g).toMatchObject({ combo: 3, maxCombo: 3, comboPoints: 75 });
    expect(g.lastMatch).toMatchObject({ combo: 3, points: 150 });
    const [a, b] = mismatchOf(g);
    g.input("flip", a, (t += 300));
    g.input("flip", b, (t += 300));
    expect(g).toMatchObject({ combo: 0, maxCombo: 3, misses: 1 });
    t += MEMORY_CONFIG.mismatchDelayMs;
    find(3);
    expect(g).toMatchObject({ combo: 1, comboPoints: 75, matches: 4 });
    expect(g.stats().score).toBe(4 * 100 + 75);
    // Re-clicking found cards changes nothing.
    g.input("flip", pairs[0]![0], (t += 300));
    expect(g.stats().score).toBe(475);
  });

  it("a flawless fast win gets speed, accuracy and perfect bonuses scaled by difficulty", () => {
    const base = { pairs: 6, matches: 6, moves: 6, misses: 0, comboPoints: 0, hintsUsed: 0, won: true };
    const s = memoryScore({ ...base, difficulty: 1, durationMs: 20_000 });
    expect(s).toMatchObject({ pairPoints: 600, speedBonus: 180, accuracyBonus: 240, perfectBonus: 150, hintPenalty: 0 });
    expect(s.total).toBe(600 + 180 + 240 + 150);
    expect(memoryScore({ ...base, difficulty: 1, durationMs: 45_000 }).speedBonus).toBe(120);
    expect(memoryScore({ ...base, difficulty: 1, durationMs: 119_000 }).speedBonus).toBe(60);
    expect(memoryScore({ ...base, difficulty: 1, durationMs: 120_000 }).speedBonus).toBe(0);
    expect(memoryScore({ ...base, difficulty: 5, durationMs: 20_000 }).speedBonus).toBe(450);
  });

  it("misses lower the accuracy bonus, hints shrink the bonuses and a loss gets none", () => {
    const base = { difficulty: 1, pairs: 6, matches: 6, moves: 12, misses: 6, comboPoints: 0, durationMs: 200_000, won: true };
    expect(memoryScore({ ...base, hintsUsed: 0 })).toMatchObject({ accuracyBonus: 120, perfectBonus: 0, total: 720 });
    expect(memoryScore({ ...base, hintsUsed: 1 })).toMatchObject({ hintPenalty: 30, total: 690 });
    expect(memoryScore({ ...base, hintsUsed: 2 }).total).toBe(660);
    expect(memoryScore({ ...base, matches: 3, won: false, hintsUsed: 0 }).total).toBe(300);
  });
});

describe("hints", () => {
  it("shows every card for the hint duration, then hides the unfound ones", () => {
    const g = new MemoryGame(settings());
    const [a, b] = pairsOf(g)[0]!;
    g.input("flip", a, 0);
    g.input("flip", b, 100);
    expect(g.input("hint", 0, 200)).toBe(true);
    expect(g.hintsUsed).toBe(1);
    expect(g.cards.every((c) => g.isFaceUp(c.id))).toBe(true);
    expect(g.input("flip", mismatchOf(g)[0], 300)).toBe(false); // blocked while showing
    expect(g.advance(200 + MEMORY_CONFIG.hintDurationMs)).toBe(true);
    expect(g.cards.filter((c) => g.isFaceUp(c.id)).map((c) => c.id).sort()).toEqual([a, b].sort());
  });

  it("is limited to two per Classic game and refused mid-move or while a pair is checked", () => {
    const g = new MemoryGame(settings());
    const [a, b] = mismatchOf(g);
    g.input("flip", a, 0);
    expect(g.input("hint", 0, 10)).toBe(false); // a card is open
    g.input("flip", b, 20);
    expect(g.input("hint", 0, 30)).toBe(false); // mismatch still showing
    let t = 20 + MEMORY_CONFIG.mismatchDelayMs;
    expect(g.input("hint", 0, t)).toBe(true);
    expect(g.input("hint", 0, t + 10)).toBe(false); // already showing
    t += MEMORY_CONFIG.hintDurationMs;
    expect(g.input("hint", 0, t)).toBe(true);
    t += MEMORY_CONFIG.hintDurationMs;
    expect(g.hintsLeft).toBe(0);
    expect(g.input("hint", 0, t)).toBe(false);
    expect(g.hintsUsed).toBe(2);
  });

  it("Practice has unlimited hints", () => {
    const g = new MemoryGame(settings({ mode: "practice" }));
    let t = 0;
    for (let i = 0; i < 5; i++) {
      expect(g.input("hint", 0, t)).toBe(true);
      t += MEMORY_CONFIG.hintDurationMs;
    }
    expect(g.hintsLeft).toBe(Infinity);
    expect(g.hintsUsed).toBe(5);
  });
});

describe("end of game", () => {
  it.each(MEMORY_LEVELS)("level $level is won when every pair is found", (l) => {
    const g = playPerfect(new MemoryGame(settings({ difficulty: l.level, seed: l.level })));
    const s = g.stats();
    expect(s).toMatchObject({
      over: true, won: true, pairs: l.pairs, matches: l.pairs, moves: l.pairs, misses: 0, maxCombo: l.pairs, level: l.level,
    });
    expect(g.cards.every((c) => c.state === "matched")).toBe(true);
  });

  it("giving up a started game ends it as a loss; an untouched game can't be given up", () => {
    const g = new MemoryGame(settings());
    expect(g.input("giveUp", 0, 0)).toBe(false);
    const [a, b] = pairsOf(g)[0]!;
    g.input("flip", a, 100);
    g.input("flip", b, 200);
    expect(g.input("giveUp", 0, 300)).toBe(true);
    expect(g.stats()).toMatchObject({ over: true, won: false, matches: 1, score: 100, durationMs: 200 });
  });

  it("rejects unavailable modes and unknown themes", () => {
    expect(() => new MemoryGame(settings({ mode: "timeAttack" }))).toThrow();
    expect(() => new MemoryGame(settings({ theme: "nope" as never }))).toThrow();
  });
});

describe("replay", () => {
  it("the encoded log replays to the same stats", () => {
    const g = new MemoryGame(settings({ difficulty: 3, seed: 99 }));
    const [a, b] = mismatchOf(g);
    g.input("flip", a, 1000);
    g.input("flip", b, 1400);
    g.input("hint", 0, 3000);
    playPerfect(g, 6000, 400);
    const encoded = memoryEventCodec.encode(g.events);
    expect(encoded).toMatch(memoryEventCodec.alphabet);
    const decoded = memoryEventCodec.decode(encoded);
    expect(decoded).toEqual(g.events);
    expect(replayMemory(g.settings, decoded)).toEqual(g.stats());
  });

  it("rejects malformed tokens and logs that break the rules", () => {
    expect(() => memoryEventCodec.decode("f1:0.zz")).toThrow();
    expect(memoryEventCodec.decode("")).toEqual([]);
    const g = new MemoryGame(settings());
    const [a, b] = mismatchOf(g);
    const third = g.cards.find((c) => c.id !== a && c.id !== b)!.id;
    const flip = (cell: number, t: number) => ({ t, action: "flip" as const, cell });
    expect(() => replayMemory(settings(), [flip(a, 0), flip(a, 10)])).toThrow(/not allowed/);
    expect(() => replayMemory(settings(), [flip(a, 0), flip(b, 10), flip(third, 20)])).toThrow(/not allowed/);
    expect(() => replayMemory(settings(), [flip(a, 0), flip(b, 10), flip(third, 10 + MEMORY_CONFIG.mismatchDelayMs)])).not.toThrow();
  });
});

describe("achievements", () => {
  const unlocked = (game: Record<string, unknown>, totals: Record<string, number> = {}) =>
    MEMORY_ACHIEVEMENTS.filter((a) => a.isUnlocked({ game: { score: 0, level: 1, ...game }, totals })).map((a) => a.code);

  it("defines the ten achievements", () => {
    expect(MEMORY_ACHIEVEMENTS.map((a) => a.code)).toEqual([
      "first_pair", "first_victory", "sharp_memory", "quick_mind", "perfect_memory",
      "combo_master", "expert_player", "memory_champion", "no_help_needed", "speed_memory",
    ]);
  });

  it("unlocks from a result", () => {
    expect(unlocked({ won: false, matches: 1, maxCombo: 1, misses: 3, durationMs: 10_000 })).toEqual(["first_pair"]);
    expect(unlocked({ won: true, difficulty: 1, matches: 6, hintsUsed: 0, misses: 0, maxCombo: 6, durationMs: 30_000 }))
      .toEqual(["first_pair", "first_victory", "sharp_memory", "quick_mind", "perfect_memory", "combo_master"]);
    expect(unlocked({ won: true, difficulty: 5, matches: 18, hintsUsed: 1, misses: 9, maxCombo: 3, durationMs: 150_000 }))
      .toEqual(["first_pair", "first_victory", "expert_player"]);
  });

  it("unlocks from lifetime totals", () => {
    const codes = unlocked({ won: false, matches: 0 }, { wins: 50, winsNoHints: 10, levelsWon: 5, pairsFound: 400 });
    expect(codes).toEqual(expect.arrayContaining(["memory_champion", "no_help_needed", "speed_memory"]));
    expect(unlocked({ won: false, matches: 0 }, { wins: 49, winsNoHints: 9, levelsWon: 4 })).toEqual(["first_victory"]);
  });
});
