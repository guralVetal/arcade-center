import { describe, it, expect, vi } from "vitest";
import {
  SpaceShooterGame,
  SpaceShooterSessionInput,
  spaceEventCodec,
  spaceMoveFor,
  type SpaceShooterSettings,
} from "@pkg/shared";
import { spaceShooterDefinition, verifySpaceShooterResult } from "./space-shooter.js";
import { gamesService } from "./service.js";
import type { GamesQueries } from "./queries.js";

const SESSION_ID = "77777777-7777-4777-8777-777777777777";
const startedAt = new Date("2026-11-01T10:00:00Z");
const settings = { difficulty: 3, mode: "classic" as const, progression: "manual" as const };
const session = (seed = 4242, s: Record<string, unknown> = settings) => ({ id: SESSION_ID, seed, settings: s, startedAt });
const after = (ms: number) => new Date(startedAt.getTime() + ms);

/** A player that keeps shooting and sways left and right until the ship is lost. */
export const playSpaceShooter = (seed = 4242, s: Omit<SpaceShooterSettings, "seed"> = settings, maxMs = 30 * 60_000) => {
  const g = new SpaceShooterGame({ seed, ...s });
  g.input("fireOn", 0);
  for (let t = 500; !g.over && t < maxMs; t += 500) {
    const p = g.player;
    const target = g.boss ?? g.enemies[0];
    g.input(spaceMoveFor(target ? target.x - p.x : Math.floor(t / 2000) % 2 ? 1 : -1, 0), t);
  }
  g.advance(maxMs);
  expect(g.over).toBe(true);
  return g;
};

const payloadOf = (g: SpaceShooterGame) => {
  const s = g.stats();
  return {
    sessionId: SESSION_ID,
    events: spaceEventCodec.encode(g.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, maxWave: s.maxWave,
      asteroidsDestroyed: s.asteroidsDestroyed, enemiesDestroyed: s.enemiesDestroyed, bossesDefeated: s.bossesDefeated,
      bonusesCollected: s.bonusesCollected, damageTaken: s.damageTaken, maxCombo: s.maxCombo, livesLost: s.livesLost,
      weaponsMask: s.weaponsMask,
    },
  };
};

const game = playSpaceShooter();
const endedAfter = () => after(game.stats().durationMs + 1000);

describe("verifySpaceShooterResult", () => {
  it("accepts an honest game and stores the replayed details", () => {
    const s = game.stats();
    const res = verifySpaceShooterResult(session(), payloadOf(game), endedAfter());
    expect(res).toMatchObject({ score: s.score, level: 3, difficulty: 3, linesCleared: 0 });
    expect(res.durationSeconds).toBe(Math.round(s.durationMs / 1000));
    expect(res.details).toMatchObject({
      mode: "classic", progression: "manual", maxWave: s.maxWave, livesLost: 3,
      enemiesDestroyed: s.enemiesDestroyed, asteroidsDestroyed: s.asteroidsDestroyed, weapons: expect.arrayContaining(["laser"]),
    });
    expect(s.enemiesDestroyed + s.asteroidsDestroyed).toBeGreaterThan(0);
  });

  it.each([
    "score", "level", "durationMs", "maxWave", "asteroidsDestroyed", "enemiesDestroyed", "bossesDefeated",
    "bonusesCollected", "damageTaken", "maxCombo", "livesLost", "weaponsMask",
  ])("rejects a tampered %s", (field) => {
    const p = payloadOf(game);
    const value = (p.claimed as Record<string, number>)[field]!;
    const claimed = { ...p.claimed, [field]: field === "level" ? (value === 5 ? 4 : value + 1) : value + 1 };
    expect(() => verifySpaceShooterResult(session(), { ...p, claimed }, after(3_600_000))).toThrow(/does not match|not finished|longer than the game/);
  });

  it("rejects a game that is still running at the claimed end", () => {
    const g = new SpaceShooterGame({ seed: 4242, ...settings });
    g.input("fireOn", 100);
    g.advance(20_000);
    const p = payloadOf(g);
    expect(() => verifySpaceShooterResult(session(), { ...p, claimed: { ...p.claimed, durationMs: 20_000 } }, after(60_000))).toThrow(/not finished/);
  });

  it("rejects a faster-than-possible game, a different seed, difficulty or mode", () => {
    const p = payloadOf(game);
    expect(() => verifySpaceShooterResult(session(), p, after(1000))).toThrow(/session|not finished/);
    expect(() => verifySpaceShooterResult(session(9), p, endedAfter())).toThrow();
    expect(() => verifySpaceShooterResult(session(4242, { ...settings, difficulty: 2 }), p, endedAfter())).toThrow();
    expect(() => verifySpaceShooterResult(session(4242, { ...settings, mode: "survival" }), p, endedAfter())).toThrow();
  });

  it("rejects malformed logs and inhuman input rates", () => {
    const claimed = payloadOf(game).claimed;
    expect(() => verifySpaceShooterResult(session(), { sessionId: SESSION_ID, events: "zz.9", claimed }, endedAfter())).toThrow();
    const spam = spaceEventCodec.encode(Array.from({ length: 2000 }, (_, i) => ({ t: i * 5, action: i % 2 ? "left" as const : "right" as const })));
    expect(() => verifySpaceShooterResult(session(), { sessionId: SESSION_ID, events: spam, claimed }, endedAfter())).toThrow(/input rate/);
  });

  it("only playable modes get a session; Survival always progresses", () => {
    expect(spaceShooterDefinition.parseSessionSettings({ difficulty: 2 })).toEqual({ difficulty: 2, mode: "classic", progression: "manual" });
    expect(() => SpaceShooterSessionInput.parse({ difficulty: 1, mode: "bossRush" })).toThrow();
    expect(() => SpaceShooterSessionInput.parse({ difficulty: 6 })).toThrow();
    const survival = playSpaceShooter(77, { difficulty: 2, mode: "survival", progression: "manual" });
    const res = verifySpaceShooterResult(session(77, { difficulty: 2, mode: "survival", progression: "manual" }), payloadOf(survival), after(survival.stats().durationMs + 1000));
    expect(res.details).toMatchObject({ mode: "survival" });
  });
});

describe("space shooter via the service", () => {
  it("stores the verified result for the token's user, unlocks achievements, refuses a second submit", async () => {
    const unlockedAt = new Date("2026-11-01T10:05:00Z");
    const q = {
      findUserIdByEmail: vi.fn().mockResolvedValue(7),
      findSession: vi.fn().mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "space-shooter", seed: 4242, settings, status: "started", startedAt }),
      bestScore: vi.fn().mockResolvedValue(0),
      finishSessionWithResult: vi.fn().mockImplementation(async (_id: string, row: Record<string, unknown>, _e: unknown, evaluate: (t: Record<string, number>) => string[]) => ({
        result: { id: 1, ...row, createdAt: unlockedAt },
        unlocked: evaluate({ enemiesDestroyed: 1, asteroidsDestroyed: 120, aliensDestroyed: 3, bossesDefeated: 0, weaponsMask: 1 })
          .map((achievementCode) => ({ achievementCode, unlockedAt })),
      })),
    };
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    const res = await svc.submitResult("me@x.co", "space-shooter", { ...payloadOf(game), userId: 999 }, endedAfter());
    expect(q.finishSessionWithResult.mock.calls[0]![1]).toMatchObject({ userId: 7, gameCode: "space-shooter", score: game.stats().score });
    const codes = res.newAchievements.map((a) => a.code);
    expect(codes).toEqual(expect.arrayContaining(["first_kill", "asteroid_hunter"]));
    expect(codes).not.toContain("boss_destroyer");

    q.findSession.mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "space-shooter", seed: 4242, settings, status: "finished", startedAt });
    await expect(svc.submitResult("me@x.co", "space-shooter", payloadOf(game), endedAfter())).rejects.toThrow(/already submitted/);
  });
});
