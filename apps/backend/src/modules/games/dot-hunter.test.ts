import { describe, it, expect, vi } from "vitest";
import {
  DotHunterGame,
  DotHunterSessionInput,
  dhEventCodec,
  dhPlayWithAutopilot,
  type DotHunterSettings,
} from "@pkg/shared";
import { dotHunterDefinition, verifyDotHunterResult } from "./dot-hunter.js";
import { gamesService } from "./service.js";
import type { GamesQueries } from "./queries.js";

const SESSION_ID = "77777777-7777-4777-8777-777777777777";
const startedAt = new Date("2026-11-01T10:00:00Z");
const settings = { difficulty: 2, mode: "classic" as const };
const session = (seed = 4242, s: Record<string, unknown> = settings) => ({ id: SESSION_ID, seed, settings: s, startedAt });
const after = (ms: number) => new Date(startedAt.getTime() + ms);

/** A whole game played by the shared autopilot until the last life is lost. */
export const playDotHunter = (seed = 4242, s: Omit<DotHunterSettings, "seed"> = settings) => {
  const g = dhPlayWithAutopilot(new DotHunterGame({ seed, ...s }));
  expect(g.over).toBe(true);
  return g;
};

const payloadOf = (g: DotHunterGame) => {
  const s = g.stats();
  return {
    sessionId: SESSION_ID,
    events: dhEventCodec.encode(g.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, victory: s.victory, levelsCompleted: s.levelsCompleted,
      livesLost: s.livesLost, livesRemaining: s.livesRemaining, dotsCollected: s.dotsCollected,
      powerPelletsCollected: s.powerPelletsCollected, ghostsEaten: s.ghostsEaten, bonusesCollected: s.bonusesCollected,
      maxGhostCombo: s.maxGhostCombo, perfectLevels: s.perfectLevels, perfectCollections: s.perfectCollections,
    },
  };
};

const game = playDotHunter();
const endedAfter = () => after(game.stats().durationMs + 1000);

describe("verifyDotHunterResult", () => {
  it("accepts an honest game and stores the replayed details", () => {
    const s = game.stats();
    const res = verifyDotHunterResult(session(), payloadOf(game), endedAfter());
    expect(res).toMatchObject({ score: s.score, level: s.level, difficulty: 2, linesCleared: 0 });
    expect(res.durationSeconds).toBe(Math.round(s.durationMs / 1000));
    expect(res.details).toMatchObject({
      mode: "classic", victory: false, livesRemaining: 0, levelReached: s.level, levelsCompleted: s.levelsCompleted,
      dotsCollected: s.dotsCollected, powerPelletsCollected: s.powerPelletsCollected, ghostsEaten: s.ghostsEaten,
      bonusesCollected: s.bonusesCollected, maxGhostCombo: s.maxGhostCombo, dotPoints: s.scoreBreakdown.dotPoints,
    });
    expect(s.dotsCollected).toBeGreaterThan(100);
  });

  it.each([
    "score", "level", "durationMs", "victory", "levelsCompleted", "livesLost", "livesRemaining", "dotsCollected",
    "powerPelletsCollected", "ghostsEaten", "bonusesCollected", "maxGhostCombo", "perfectLevels", "perfectCollections",
  ])("rejects a tampered %s", (field) => {
    const p = payloadOf(game);
    const value = (p.claimed as Record<string, number | boolean>)[field]!;
    const claimed = { ...p.claimed, [field]: typeof value === "boolean" ? !value : value + 1 };
    expect(() => verifyDotHunterResult(session(), { ...p, claimed }, after(3_600_000))).toThrow(/does not match|not finished|longer than the game/);
  });

  it("accepts a game ended from the pause menu (quit between two ticks)", () => {
    const g = new DotHunterGame({ seed: 4242, ...settings });
    g.input("start", 500);
    g.input("up", 2_345);
    g.input("quit", 12_345); // not on a tick boundary
    const s = g.stats();
    expect(s.durationMs).toBe(12_345);
    const res = verifyDotHunterResult(session(), payloadOf(g), after(20_000));
    expect(res.score).toBe(s.score);
  });

  it("rejects a game that is still running at the claimed end", () => {
    const g = new DotHunterGame({ seed: 4242, ...settings });
    g.input("start", 100);
    g.advance(3_000);
    const p = payloadOf(g);
    expect(() => verifyDotHunterResult(session(), { ...p, claimed: { ...p.claimed, durationMs: 3_000 } }, after(60_000))).toThrow(/not finished/);
  });

  it("rejects a faster-than-possible game, a different seed or difficulty", () => {
    const p = payloadOf(game);
    expect(() => verifyDotHunterResult(session(), p, after(1000))).toThrow(/session|not finished/);
    expect(() => verifyDotHunterResult(session(9), p, endedAfter())).toThrow();
    expect(() => verifyDotHunterResult(session(4242, { ...settings, difficulty: 3 }), p, endedAfter())).toThrow();
  });

  it("rejects malformed logs and inhuman input rates", () => {
    const claimed = payloadOf(game).claimed;
    expect(() => verifyDotHunterResult(session(), { sessionId: SESSION_ID, events: "x1.zz", claimed }, endedAfter())).toThrow();
    const spam = dhEventCodec.encode(Array.from({ length: 3000 }, (_, i) => ({ t: i * 10, action: i % 2 ? "left" as const : "right" as const })));
    expect(() => verifyDotHunterResult(session(), { sessionId: SESSION_ID, events: spam, claimed }, endedAfter())).toThrow(/input rate/);
  });

  it("accepts only the three difficulties", () => {
    expect(dotHunterDefinition.parseSessionSettings({ difficulty: 1 })).toEqual({ difficulty: 1, mode: "classic" });
    expect(() => DotHunterSessionInput.parse({ difficulty: 4 })).toThrow();
    expect(() => DotHunterSessionInput.parse({ difficulty: 2, mode: "endless" })).toThrow();
  });
});

describe("dot-hunter via the service", () => {
  it("stores the verified result for the token's user, unlocks achievements, refuses a second submit", async () => {
    const unlockedAt = new Date("2026-11-01T10:05:00Z");
    const q = {
      findUserIdByEmail: vi.fn().mockResolvedValue(7),
      findSession: vi.fn().mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "dot-hunter", seed: 4242, settings, status: "started", startedAt }),
      bestScore: vi.fn().mockResolvedValue(0),
      finishSessionWithResult: vi.fn().mockImplementation(async (_id: string, row: Record<string, unknown>, _e: unknown, evaluate: (t: Record<string, number>) => string[]) => ({
        result: { id: 1, ...row, createdAt: unlockedAt },
        unlocked: evaluate({ dotsCollected: 600, ghostsEaten: 4, maxLevelsCompleted: 2 })
          .map((achievementCode) => ({ achievementCode, unlockedAt })),
      })),
    };
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    const res = await svc.submitResult("me@x.co", "dot-hunter", { ...payloadOf(game), userId: 999 }, endedAfter());
    expect(q.finishSessionWithResult.mock.calls[0]![1]).toMatchObject({ userId: 7, gameCode: "dot-hunter", score: game.stats().score });
    const codes = res.newAchievements.map((a) => a.code);
    expect(codes).toEqual(expect.arrayContaining(["first_bite", "dot_collector"]));
    expect(codes).not.toContain("dot_master");
    expect(codes).not.toContain("ghost_hunter");
    expect(codes).not.toContain("maze_champion");

    q.findSession.mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "dot-hunter", seed: 4242, settings, status: "finished", startedAt });
    await expect(svc.submitResult("me@x.co", "dot-hunter", payloadOf(game), endedAfter())).rejects.toThrow(/already submitted/);
  });
});
