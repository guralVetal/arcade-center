import { describe, it, expect, vi } from "vitest";
import { MEMORY_CONFIG, MemoryGame, memoryEventCodec, type MemorySettings } from "@pkg/shared";
import { MemorySessionInput } from "@pkg/shared";
import { memoryDefinition, verifyMemoryResult } from "./memory.js";
import { gamesService } from "./service.js";
import type { GamesQueries } from "./queries.js";

const SESSION_ID = "55555555-5555-4555-8555-555555555555";
const startedAt = new Date("2026-11-01T10:00:00Z");
const settings = { difficulty: 1, theme: "animals" as const, mode: "classic" as const };
const session = (seed = 2024, s: Record<string, unknown> = settings) => ({ id: SESSION_ID, seed, settings: s, startedAt });
const after = (ms: number) => new Date(startedAt.getTime() + ms);

/**
 * Plays like a player who knows the deck: `misses` wrong pairs first, optional hints, then every
 * pair in a row, one card per 400 ms. `giveUpAfter` abandons the game after that many pairs.
 */
export const playMemory = (
  seed = 2024, opts: { misses?: number; hints?: number; giveUpAfter?: number; s?: Omit<MemorySettings, "seed"> } = {},
) => {
  const g = new MemoryGame({ seed, ...(opts.s ?? settings) });
  let t = 1000;
  for (let i = 0; i < (opts.misses ?? 0); i++) {
    const a = g.cards[0]!;
    const b = g.cards.find((c) => c.pairId !== a.pairId)!;
    g.input("flip", a.id, (t += 400));
    g.input("flip", b.id, (t += 400));
    t += MEMORY_CONFIG.mismatchDelayMs;
  }
  for (let i = 0; i < (opts.hints ?? 0); i++) {
    g.input("hint", 0, (t += 400));
    t += MEMORY_CONFIG.hintDurationMs;
  }
  let found = 0;
  for (const card of g.cards) {
    if (card.state !== "down") continue;
    if (opts.giveUpAfter !== undefined && found >= opts.giveUpAfter) {
      g.input("giveUp", 0, (t += 400));
      break;
    }
    const twin = g.cards.find((c) => c.pairId === card.pairId && c.id !== card.id)!;
    g.input("flip", card.id, (t += 400));
    g.input("flip", twin.id, (t += 400));
    found++;
  }
  expect(g.over).toBe(true);
  return g;
};

const payloadOf = (g: MemoryGame) => {
  const s = g.stats();
  return {
    sessionId: SESSION_ID,
    events: memoryEventCodec.encode(g.events),
    claimed: {
      score: s.score, won: s.won, level: s.level, durationMs: s.durationMs, pairs: s.pairs,
      moves: s.moves, matches: s.matches, misses: s.misses, maxCombo: s.maxCombo, hintsUsed: s.hintsUsed,
    },
  };
};

describe("verifyMemoryResult", () => {
  it("accepts an honest win and stores the replayed details", () => {
    const g = playMemory(2024, { misses: 2, hints: 1 });
    const res = verifyMemoryResult(session(), payloadOf(g), after(g.stats().gameTimeMs + 1000));
    expect(res).toMatchObject({ score: g.stats().score, level: 1, difficulty: 1, linesCleared: 0 });
    expect(res.durationSeconds).toBe(Math.round(g.stats().durationMs / 1000));
    expect(res.details).toMatchObject({
      mode: "classic", theme: "animals", won: true, rows: 3, cols: 4, cards: 12, pairs: 6,
      moves: 8, matches: 6, misses: 2, maxCombo: 6, hintsUsed: 1,
    });
  });

  it("accepts and stores an abandoned game as a loss", () => {
    const g = playMemory(2024, { giveUpAfter: 2 });
    const res = verifyMemoryResult(session(), payloadOf(g), after(60_000));
    expect(res.details).toMatchObject({ won: false, matches: 2 });
    expect(res.score).toBe(225);
  });

  it.each(["score", "durationMs", "moves", "matches", "misses", "maxCombo", "hintsUsed", "pairs"])(
    "rejects a tampered %s", (field) => {
      const g = playMemory(2024, { misses: 1 });
      const p = payloadOf(g);
      const claimed = { ...p.claimed, [field]: (p.claimed as Record<string, number | boolean>)[field] as number + 1 };
      expect(() => verifyMemoryResult(session(), { ...p, claimed }, after(600_000))).toThrow(/does not match/);
    },
  );

  it("rejects a claimed win for a lost game and a wrong level", () => {
    const p = payloadOf(playMemory(2024, { giveUpAfter: 1 }));
    expect(() => verifyMemoryResult(session(), { ...p, claimed: { ...p.claimed, won: true } }, after(600_000))).toThrow(/does not match/);
    expect(() => verifyMemoryResult(session(), { ...p, claimed: { ...p.claimed, level: 2 } }, after(600_000))).toThrow(/does not match/);
  });

  it("rejects an unfinished game", () => {
    const g = new MemoryGame({ seed: 2024, ...settings });
    g.input("flip", 0, 100);
    expect(() => verifyMemoryResult(session(), payloadOf(g), after(60_000))).toThrow(/not finished/);
  });

  it("rejects logs that break the rules: a third card during the check, a third hint", () => {
    const g = new MemoryGame({ seed: 2024, ...settings });
    const a = g.cards[0]!;
    const b = g.cards.find((c) => c.pairId !== a.pairId)!;
    const third = g.cards.find((c) => c.id !== a.id && c.id !== b.id)!;
    const claimed = payloadOf(playMemory()).claimed;
    const events = memoryEventCodec.encode([
      { t: 100, action: "flip", cell: a.id }, { t: 200, action: "flip", cell: b.id }, { t: 300, action: "flip", cell: third.id },
    ]);
    expect(() => verifyMemoryResult(session(), { sessionId: SESSION_ID, events, claimed }, after(60_000))).toThrow(/breaks the game rules/);
    const hints = memoryEventCodec.encode([0, 1, 2].map((i) => ({ t: i * 3000, action: "hint" as const, cell: 0 })));
    expect(() => verifyMemoryResult(session(), { sessionId: SESSION_ID, events: hints, claimed }, after(60_000))).toThrow(/breaks the game rules/);
  });

  it("rejects a faster-than-possible game, a different seed and a different difficulty", () => {
    const g = playMemory(2024, { misses: 3 }); // ≈ 10 s of game time
    expect(() => verifyMemoryResult(session(), payloadOf(g), after(1000))).toThrow(/session/);
    expect(() => verifyMemoryResult(session(9), payloadOf(g), after(600_000))).toThrow();
    expect(() => verifyMemoryResult(session(2024, { ...settings, difficulty: 2 }), payloadOf(g), after(600_000))).toThrow();
  });

  it("the theme never changes the outcome", () => {
    const g = playMemory(2024);
    const res = verifyMemoryResult(session(2024, { ...settings, theme: "fruits" }), payloadOf(g), after(600_000));
    expect(res.score).toBe(g.stats().score);
    expect(res.details).toMatchObject({ theme: "fruits" });
  });
});

describe("memory sessions", () => {
  it("only Classic gets a server session — Practice can't be stored or ranked", () => {
    expect(memoryDefinition.parseSessionSettings({ difficulty: 3 })).toEqual({ difficulty: 3, theme: "emojis", mode: "classic" });
    expect(() => MemorySessionInput.parse({ difficulty: 1, mode: "practice" })).toThrow();
    expect(() => MemorySessionInput.parse({ difficulty: 1, mode: "timeAttack" })).toThrow();
    expect(() => MemorySessionInput.parse({ difficulty: 6 })).toThrow();
    expect(() => MemorySessionInput.parse({ difficulty: 1, theme: "cars" })).toThrow();
    expect(() => verifyMemoryResult(session(2024, { ...settings, mode: "practice" }), payloadOf(playMemory()), after(600_000))).toThrow();
  });

  it("ranks won games only, tie-broken by time then moves", () => {
    expect(memoryDefinition.rankFilter).toBeDefined();
    expect(memoryDefinition.rankTieBreakers).toEqual(["bestTime", "minMoves"]);
    expect(Object.keys(memoryDefinition.leaderboardExtras)).toEqual(expect.arrayContaining(memoryDefinition.rankTieBreakers!));
  });
});

describe("memory achievements via the service", () => {
  it("unlocks achievements from the verified result and the user comes from the token", async () => {
    const g = playMemory(2024);
    const unlockedAt = new Date("2026-11-01T10:05:00Z");
    const q = {
      findUserIdByEmail: vi.fn().mockResolvedValue(7),
      findSession: vi.fn().mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "memory", seed: 2024, settings, status: "started", startedAt }),
      bestScore: vi.fn().mockResolvedValue(0),
      finishSessionWithResult: vi.fn().mockImplementation(async (_id: string, row: Record<string, unknown>, _e: unknown, evaluate: (t: Record<string, number>) => string[]) => ({
        result: { id: 1, ...row, createdAt: unlockedAt },
        unlocked: evaluate({ wins: 1, pairsFound: 6, winsNoHints: 1, levelsWon: 1 }).map((achievementCode) => ({ achievementCode, unlockedAt })),
      })),
    };
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    const res = await svc.submitResult("me@x.co", "memory", { ...payloadOf(g), userId: 999 }, after(g.stats().gameTimeMs + 1000));
    expect(q.finishSessionWithResult.mock.calls[0]![1]).toMatchObject({ userId: 7, gameCode: "memory" });
    const codes = res.newAchievements.map((a) => a.code);
    expect(codes).toEqual(expect.arrayContaining([
      "first_pair", "first_victory", "sharp_memory", "quick_mind", "perfect_memory", "combo_master",
    ]));
    expect(codes).not.toContain("expert_player");
    expect(codes).not.toContain("memory_champion");
    expect(res.isPersonalBest).toBe(true);
  });

  it("refuses a second submit for the same session", async () => {
    const q = {
      findUserIdByEmail: vi.fn().mockResolvedValue(7),
      findSession: vi.fn().mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "memory", seed: 2024, settings, status: "finished", startedAt }),
    };
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    await expect(svc.submitResult("me@x.co", "memory", payloadOf(playMemory()), after(60_000))).rejects.toThrow(/already submitted/);
  });
});
