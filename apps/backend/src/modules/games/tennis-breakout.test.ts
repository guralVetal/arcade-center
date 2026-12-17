import { describe, it, expect, vi } from "vitest";
import {
  TB_WIDTH,
  TennisBreakoutGame,
  TennisBreakoutSessionInput,
  createRng,
  tbEventCodec,
  type TennisBreakoutSettings,
} from "@pkg/shared";
import { tennisBreakoutDefinition, verifyTennisBreakoutResult } from "./tennis-breakout.js";
import { gamesService } from "./service.js";
import type { GamesQueries } from "./queries.js";

const SESSION_ID = "66666666-6666-4666-8666-666666666666";
const startedAt = new Date("2026-11-01T10:00:00Z");
const settings = { difficulty: 3, mode: "classic" as const };
const session = (seed = 4242, s: Record<string, unknown> = settings) => ({ id: SESSION_ID, seed, settings: s, startedAt });
const after = (ms: number) => new Date(startedAt.getTime() + ms);

/** A player that follows the ball (with the odd lapse) until the game ends. */
export const playTennisBreakout = (seed = 4242, s: Omit<TennisBreakoutSettings, "seed"> = settings, maxMs = 40 * 60_000) => {
  const g = new TennisBreakoutGame({ seed, ...s });
  const rnd = createRng(seed);
  let offset = 0;
  for (let t = 0; !g.over && t < maxMs; t += 33) {
    if (g.phase === "ready" || g.phase === "levelComplete") g.input("launch", t + 200);
    const ball = g.balls.filter((b) => b.vy > 0).sort((a, b) => b.y - a.y)[0] ?? g.balls[0];
    if (!ball) continue;
    if (ball.vy < 0 || ball.y < 300) offset = Math.round((rnd() - 0.5) * 0.8 * g.racket.w);
    const lapse = rnd() < 0.04 ? 300 : 0;
    g.input("aim", t, Math.max(0, Math.min(TB_WIDTH, Math.round(ball.x - offset + lapse))));
  }
  g.advance(maxMs);
  expect(g.over).toBe(true);
  return g;
};

const payloadOf = (g: TennisBreakoutGame) => {
  const s = g.stats();
  return {
    sessionId: SESSION_ID,
    events: tbEventCodec.encode(g.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, victory: s.victory, bricksDestroyed: s.bricksDestroyed,
      levelsCompleted: s.levelsCompleted, perfectLevels: s.perfectLevels, livesLost: s.livesLost,
      livesRemaining: s.livesRemaining, bonusesCollected: s.bonusesCollected, maxCombo: s.maxCombo,
      fastestLevelMs: s.fastestLevelMs,
    },
  };
};

const game = playTennisBreakout();
const endedAfter = () => after(game.stats().durationMs + 1000);

describe("verifyTennisBreakoutResult", () => {
  it("accepts an honest game and stores the replayed details", () => {
    const s = game.stats();
    const res = verifyTennisBreakoutResult(session(), payloadOf(game), endedAfter());
    expect(res).toMatchObject({ score: s.score, level: s.level, difficulty: 3, linesCleared: 0 });
    expect(res.durationSeconds).toBe(Math.round(s.durationMs / 1000));
    expect(res.details).toMatchObject({
      mode: "classic", victory: false, livesRemaining: 0, livesLost: 2, levelReached: s.level,
      bricksDestroyed: s.bricksDestroyed, levelsCompleted: s.levelsCompleted, maxCombo: s.maxCombo,
      bonusesCollected: s.bonusesCollected, brickPoints: s.scoreBreakdown.brickPoints,
    });
    expect(s.bricksDestroyed).toBeGreaterThan(0);
  });

  it.each([
    "score", "level", "durationMs", "bricksDestroyed", "levelsCompleted", "perfectLevels", "livesLost",
    "livesRemaining", "bonusesCollected", "maxCombo", "fastestLevelMs", "victory",
  ])("rejects a tampered %s", (field) => {
    const p = payloadOf(game);
    const value = (p.claimed as Record<string, number | boolean>)[field]!;
    const claimed = { ...p.claimed, [field]: typeof value === "boolean" ? !value : value + 1 };
    expect(() => verifyTennisBreakoutResult(session(), { ...p, claimed }, after(3_600_000))).toThrow(/does not match|not finished|longer than the game/);
  });

  it("rejects a game that is still running at the claimed end", () => {
    const g = new TennisBreakoutGame({ seed: 4242, ...settings });
    g.input("launch", 100);
    g.advance(3_000);
    const p = payloadOf(g);
    expect(() => verifyTennisBreakoutResult(session(), { ...p, claimed: { ...p.claimed, durationMs: 3_000 } }, after(60_000))).toThrow(/not finished/);
  });

  it("rejects a faster-than-possible game, a different seed, difficulty or mode", () => {
    const p = payloadOf(game);
    expect(() => verifyTennisBreakoutResult(session(), p, after(1000))).toThrow(/session|not finished/);
    expect(() => verifyTennisBreakoutResult(session(9), p, endedAfter())).toThrow();
    expect(() => verifyTennisBreakoutResult(session(4242, { ...settings, difficulty: 2 }), p, endedAfter())).toThrow();
    expect(() => verifyTennisBreakoutResult(session(4242, { ...settings, mode: "endless" }), p, endedAfter())).toThrow();
  });

  it("rejects malformed logs and inhuman input rates", () => {
    const claimed = payloadOf(game).claimed;
    expect(() => verifyTennisBreakoutResult(session(), { sessionId: SESSION_ID, events: "q1.zz", claimed }, endedAfter())).toThrow();
    expect(() => verifyTennisBreakoutResult(session(), { sessionId: SESSION_ID, events: "m5:zzz", claimed }, endedAfter())).toThrow();
    const spam = tbEventCodec.encode(Array.from({ length: 3000 }, (_, i) => ({ t: i * 5, action: "aim" as const, x: i % 2 ? 100 : 700 })));
    expect(() => verifyTennisBreakoutResult(session(), { sessionId: SESSION_ID, events: spam, claimed }, endedAfter())).toThrow(/input rate/);
  });

  it("accepts only the three difficulties and both modes", () => {
    expect(tennisBreakoutDefinition.parseSessionSettings({ difficulty: 2 })).toEqual({ difficulty: 2, mode: "classic" });
    expect(TennisBreakoutSessionInput.parse({ difficulty: 1, mode: "endless" })).toEqual({ difficulty: 1, mode: "endless" });
    expect(() => TennisBreakoutSessionInput.parse({ difficulty: 4 })).toThrow();
    expect(() => TennisBreakoutSessionInput.parse({ difficulty: 2, mode: "survival" })).toThrow();
    const endless = playTennisBreakout(77, { difficulty: 3, mode: "endless" });
    const res = verifyTennisBreakoutResult(session(77, { difficulty: 3, mode: "endless" }), payloadOf(endless), after(endless.stats().durationMs + 1000));
    expect(res.details).toMatchObject({ mode: "endless", victory: false });
  });
});

describe("tennis breakout via the service", () => {
  it("stores the verified result for the token's user, unlocks achievements, refuses a second submit", async () => {
    const unlockedAt = new Date("2026-11-01T10:05:00Z");
    const q = {
      findUserIdByEmail: vi.fn().mockResolvedValue(7),
      findSession: vi.fn().mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "tennis-breakout", seed: 4242, settings, status: "started", startedAt }),
      bestScore: vi.fn().mockResolvedValue(0),
      finishSessionWithResult: vi.fn().mockImplementation(async (_id: string, row: Record<string, unknown>, _e: unknown, evaluate: (t: Record<string, number>) => string[]) => ({
        result: { id: 1, ...row, createdAt: unlockedAt },
        unlocked: evaluate({ bricksDestroyed: 120, maxLevelsCompleted: 1, bestEndlessScore: 0 })
          .map((achievementCode) => ({ achievementCode, unlockedAt })),
      })),
    };
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    const res = await svc.submitResult("me@x.co", "tennis-breakout", { ...payloadOf(game), userId: 999 }, endedAfter());
    expect(q.finishSessionWithResult.mock.calls[0]![1]).toMatchObject({ userId: 7, gameCode: "tennis-breakout", score: game.stats().score });
    const codes = res.newAchievements.map((a) => a.code);
    expect(codes).toEqual(expect.arrayContaining(["first_rally", "brick_breaker"]));
    expect(codes).not.toContain("brick_destroyer");
    expect(codes).not.toContain("tennis_champion");

    q.findSession.mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "tennis-breakout", seed: 4242, settings, status: "finished", startedAt });
    await expect(svc.submitResult("me@x.co", "tennis-breakout", payloadOf(game), endedAfter())).rejects.toThrow(/already submitted/);
  });
});
