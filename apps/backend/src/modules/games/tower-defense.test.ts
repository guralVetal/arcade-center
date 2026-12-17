import { describe, it, expect, vi } from "vitest";
import {
  TowerDefenseGame,
  TowerDefenseSessionInput,
  playTowerDefense,
  tdEventCodec,
  type TowerDefenseSettings,
} from "@pkg/shared";
import { restoreTowerDefenseProgress, towerDefenseDefinition, verifyTowerDefenseResult } from "./tower-defense.js";
import { gamesService } from "./service.js";
import type { GamesQueries } from "./queries.js";
import { computeResultXp } from "../profile/rewards.js";

const SESSION_ID = "88888888-8888-4888-8888-888888888888";
const startedAt = new Date("2026-11-01T10:00:00Z");
const settings = { mode: "classic" as const, difficulty: "normal" as const, mapId: "green-valley" };
const session = (seed = 2024, s: Record<string, unknown> = settings) => ({ id: SESSION_ID, seed, settings: s, startedAt });
const after = (ms: number) => new Date(startedAt.getTime() + ms);

const payloadOf = (g: TowerDefenseGame) => {
  const s = g.stats();
  return {
    sessionId: SESSION_ID,
    events: tdEventCodec.encode(g.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, victory: s.victory, wavesCompleted: s.wavesCompleted,
      maxWave: s.maxWave, enemiesKilled: s.enemiesKilled, bossesKilled: s.bossesKilled, enemiesEscaped: s.enemiesEscaped,
      towersBuilt: s.towersBuilt, towersUpgraded: s.towersUpgraded, towersSold: s.towersSold, goldEarned: s.goldEarned,
      goldSpent: s.goldSpent, baseHealthRemaining: s.baseHealthRemaining,
    },
  };
};

const play = (seed = 2024, s: Omit<TowerDefenseSettings, "seed"> = settings, maxWaves = 12) => {
  const g = playTowerDefense({ seed, ...s }, { speed: 3, maxWaves });
  expect(g.over).toBe(true);
  return g;
};

const game = play();
const endedAfter = (g = game) => after(g.stats().durationMs + 1000);

describe("verifyTowerDefenseResult", () => {
  it("accepts an honest game and stores the replayed details", () => {
    const s = game.stats();
    const res = verifyTowerDefenseResult(session(), payloadOf(game), endedAfter());
    expect(res).toMatchObject({ score: s.score, level: s.level, difficulty: 2, linesCleared: 0 });
    expect(res.durationSeconds).toBe(Math.round(s.durationMs / 1000));
    expect(res.details).toMatchObject({
      mode: "classic", difficultyCode: "normal", mapId: "green-valley", wavesCompleted: 12, endReason: "quit",
      enemiesKilled: s.enemiesKilled, bossesKilled: 1, towersBuilt: s.towersBuilt, goldEarned: s.goldEarned,
    });
    expect(s.enemiesKilled).toBeGreaterThan(100);
  });

  it.each([
    "score", "level", "durationMs", "victory", "wavesCompleted", "maxWave", "enemiesKilled", "bossesKilled", "enemiesEscaped",
    "towersBuilt", "towersUpgraded", "towersSold", "goldEarned", "goldSpent", "baseHealthRemaining",
  ])("rejects a tampered %s", (field) => {
    const p = payloadOf(game);
    const value = (p.claimed as Record<string, number | boolean>)[field]!;
    const claimed = { ...p.claimed, [field]: typeof value === "boolean" ? !value : value + 1 };
    expect(() => verifyTowerDefenseResult(session(), { ...p, claimed }, after(3_600_000))).toThrow(/does not match|not finished|longer than the game/);
  });

  it("rejects an arbitrary score", () => {
    const p = payloadOf(game);
    expect(() => verifyTowerDefenseResult(session(), { ...p, claimed: { ...p.claimed, score: 9_999_999 } }, endedAfter())).toThrow(/does not match/);
  });

  it("rejects a forged log (extra gold-free tower, removed defeat)", () => {
    const p = payloadOf(game);
    const events = tdEventCodec.decode(p.events);
    // Build 30 extra archers at t = 0: the replay rejects them (no gold), so claims no longer match.
    const forged = [...Array.from({ length: 30 }, (_, i) => ({ t: 0, action: "build" as const, a: 0, b: 21 + i })), ...events];
    expect(() => verifyTowerDefenseResult(session(), { ...p, events: tdEventCodec.encode(forged) }, endedAfter())).toThrow(/does not match/);
  });

  it("rejects a game that is still running at the claimed end", () => {
    const g = new TowerDefenseGame({ seed: 2024, ...settings });
    g.input("build", 0, 0, 22);
    g.input("wave", 500);
    g.advance(20_000);
    const p = payloadOf(g);
    expect(() => verifyTowerDefenseResult(session(), p, after(60_000))).toThrow(/not finished/);
  });

  it("rejects a game longer than the session or played with other settings", () => {
    const p = payloadOf(game);
    expect(() => verifyTowerDefenseResult(session(), p, after(1000))).toThrow(/session|not finished/);
    // The seed only shapes generated (endless) waves: a long endless game under another seed fails.
    const long = play(11, { ...settings, mode: "endless", difficulty: "easy" }, 33);
    const longSession = (seed: number) => session(seed, { ...settings, mode: "endless", difficulty: "easy" });
    expect(() => verifyTowerDefenseResult(longSession(11), payloadOf(long), endedAfter(long))).not.toThrow();
    expect(() => verifyTowerDefenseResult(longSession(12), payloadOf(long), endedAfter(long))).toThrow();
    expect(() => verifyTowerDefenseResult(session(2024, { ...settings, difficulty: "hard" }), p, endedAfter())).toThrow();
    expect(() => verifyTowerDefenseResult(session(2024, { ...settings, mode: "endless" }), p, endedAfter())).not.toThrow();
  });

  it("rejects malformed logs and inhuman input rates", () => {
    const claimed = payloadOf(game).claimed;
    expect(() => verifyTowerDefenseResult(session(), { sessionId: SESSION_ID, events: "w1.zz", claimed }, endedAfter())).toThrow();
    expect(() => verifyTowerDefenseResult(session(), { sessionId: SESSION_ID, events: "b1:5", claimed }, endedAfter())).toThrow();
    const spam = tdEventCodec.encode(Array.from({ length: 3000 }, (_, i) => ({ t: i * 20, action: "target" as const, a: 22, b: i % 4 })));
    expect(() => verifyTowerDefenseResult(session(), { sessionId: SESSION_ID, events: spam, claimed }, endedAfter())).toThrow(/input rate/);
  });

  it("verifies Endless and Challenge games", () => {
    const endless = play(5, { ...settings, mode: "endless", difficulty: "easy" }, 6);
    const res = verifyTowerDefenseResult(session(5, { ...settings, mode: "endless", difficulty: "easy" }), payloadOf(endless), endedAfter(endless));
    expect(res).toMatchObject({ difficulty: 1, details: { mode: "endless", wavesCompleted: 6 } });
    const ch = { ...settings, mode: "challenge" as const, difficulty: "easy" as const, challengeId: "frugal" };
    const won = play(6, ch, 99);
    const res2 = verifyTowerDefenseResult(session(6, ch), payloadOf(won), endedAfter(won));
    expect(res2.details).toMatchObject({ victory: true, challengeCompleted: true, challengeId: "frugal" });
  });

  it("accepts only known modes, difficulties, maps and challenges", () => {
    expect(towerDefenseDefinition.parseSessionSettings({})).toEqual({ mode: "classic", difficulty: "normal", mapId: "green-valley" });
    expect(TowerDefenseSessionInput.parse({ mode: "challenge", challengeId: "trio" })).toMatchObject({ challengeId: "trio" });
    expect(() => TowerDefenseSessionInput.parse({ mode: "challenge" })).toThrow();
    expect(() => TowerDefenseSessionInput.parse({ mode: "classic", challengeId: "trio" })).toThrow();
    expect(() => TowerDefenseSessionInput.parse({ difficulty: "insane" })).toThrow();
    expect(() => TowerDefenseSessionInput.parse({ mapId: "lava-world" })).toThrow(); // announced, not playable yet
  });
});

describe("save & resume", () => {
  it("accepts an unfinished log and summarises it; refuses finished or implausible ones", () => {
    const g = new TowerDefenseGame({ seed: 2024, ...settings });
    g.input("build", 0, 3, 22);
    g.input("wave", 1000);
    g.advance(15_000);
    const encoded = tdEventCodec.encode(g.events);
    const summary = restoreTowerDefenseProgress(session(), encoded, 15_000, after(20_000));
    expect(summary).toMatchObject({ wave: 1, gold: g.gold, lives: g.lives, towers: 1, score: g.score });
    expect(() => restoreTowerDefenseProgress(session(), encoded, 500, after(20_000))).toThrow(/elapsed/);
    expect(() => restoreTowerDefenseProgress(session(), encoded, 60_000, after(20_000))).toThrow(/elapsed/);
    expect(() => restoreTowerDefenseProgress(session(), tdEventCodec.encode(game.events), game.t, endedAfter())).toThrow(/finished/);
  });
});

describe("tower defense via the service", () => {
  it("stores the verified result for the token's user, unlocks achievements once and refuses a second submit", async () => {
    const unlockedAt = new Date("2026-11-01T10:30:00Z");
    const s = game.stats();
    const q = {
      findUserIdByEmail: vi.fn().mockResolvedValue(7),
      findSession: vi.fn().mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "tower-defense", seed: 2024, settings, status: "started", startedAt }),
      bestScore: vi.fn().mockResolvedValue(0),
      finishSessionWithResult: vi.fn().mockImplementation(async (_id: string, row: Record<string, unknown>, _e: unknown, evaluate: (t: Record<string, number>) => string[]) => ({
        result: { id: 1, ...row, createdAt: unlockedAt },
        unlocked: evaluate({ enemiesKilled: s.enemiesKilled, towersBuilt: s.towersBuilt, towersUpgraded: s.towersUpgraded, bossesKilled: s.bossesKilled })
          .map((achievementCode) => ({ achievementCode, unlockedAt })),
      })),
    };
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    const res = await svc.submitResult("me@x.co", "tower-defense", { ...payloadOf(game), userId: 999 }, endedAfter());
    expect(q.finishSessionWithResult.mock.calls[0]![1]).toMatchObject({ userId: 7, gameCode: "tower-defense", score: s.score, difficulty: 2 });
    const codes = res.newAchievements.map((a) => a.code);
    expect(codes).toEqual(expect.arrayContaining(["first_defense", "first_blood", "tower_builder", "boss_hunter"]));
    expect(codes).not.toContain("defender");
    expect(codes).not.toContain("master_strategist");

    q.findSession.mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "tower-defense", seed: 2024, settings, status: "finished", startedAt });
    await expect(svc.submitResult("me@x.co", "tower-defense", payloadOf(game), endedAfter())).rejects.toThrow(/already submitted/);
    expect(q.finishSessionWithResult).toHaveBeenCalledTimes(1);
  });

  it("starts resumable sessions (abandoning the previous unfinished game)", async () => {
    const q = {
      findUserIdByEmail: vi.fn().mockResolvedValue(7),
      abandonActiveSessions: vi.fn().mockResolvedValue(1),
      insertSession: vi.fn().mockImplementation(async (row: Record<string, unknown>) => ({ id: SESSION_ID, ...row, startedAt })),
    };
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    await expect(svc.startSession("me@x.co", "tower-defense", { difficulty: "hard" }))
      .resolves.toMatchObject({ gameCode: "tower-defense", settings: { mode: "classic", difficulty: "hard", mapId: "green-valley" } });
    expect(q.abandonActiveSessions).toHaveBeenCalledWith(7, "tower-defense");
  });

  it("ranks Endless by the highest wave and refuses any other ranking", async () => {
    const q = { findUserIdByEmail: vi.fn().mockResolvedValue(7), leaderboard: vi.fn().mockResolvedValue([]) };
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    await svc.leaderboard("me@x.co", "tower-defense", 10, { mode: "endless", rankBy: "maxWave" });
    expect(q.leaderboard.mock.calls[0]![4]).toMatchObject({ orderBy: "maxWave", tieBreakers: ["minEscaped"] });
    await expect(svc.leaderboard("me@x.co", "tower-defense", 10, { rankBy: "goldEarned" })).rejects.toThrow(/can't be ranked/);
  });

  it("feeds the shared XP formula: more for harder and better games", () => {
    const xp = (score: number, difficulty: number, outcome: "win" | "loss" | null) =>
      computeResultXp({ gameCode: "tower-defense", score, difficulty, durationSeconds: 900, outcome, newRecord: false }).reduce((s, l) => s + l.amount, 0);
    expect(xp(60_000, 2, "win")).toBeGreaterThan(xp(60_000, 2, "loss"));
    expect(xp(60_000, 3, "win")).toBeGreaterThan(xp(60_000, 1, "win"));
    expect(xp(10_000, 2, "loss")).toBeLessThan(xp(60_000, 2, "loss"));
  });
});
