import { describe, it, expect, vi } from "vitest";
import {
  PinballGame,
  PinballSessionInput,
  pbEventCodec,
  playPinball,
  type PinballSettings,
} from "@pkg/shared";
import { pinballDefinition, preparePinballSession, verifyPinballResult } from "./pinball.js";
import { gamesService } from "./service.js";
import type { GamesQueries } from "./queries.js";

const SESSION_ID = "77777777-7777-4777-8777-777777777777";
const startedAt = new Date("2026-11-01T10:00:00Z");
const settings = { table: 1, mode: "classic" as const };
const session = (seed = 5150, s: Record<string, unknown> = settings) => ({ id: SESSION_ID, seed, settings: s, startedAt });
const after = (ms: number) => new Date(startedAt.getTime() + ms);

const payloadOf = (g: PinballGame) => {
  const s = g.stats();
  return {
    sessionId: SESSION_ID,
    events: pbEventCodec.encode(g.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, victory: s.victory, ballsPlayed: s.ballsPlayed,
      ballsLost: s.ballsLost, bumpersHit: s.bumpersHit, targetsHit: s.targetsHit, rampsCompleted: s.rampsCompleted,
      missionsCompleted: s.missionsCompleted, maxCombo: s.maxCombo, maxComboChain: s.maxComboChain, extraBalls: s.extraBalls,
    },
  };
};

const play = (seed = 5150, s: Omit<PinballSettings, "seed"> = settings) => {
  const g = playPinball({ seed, ...s });
  expect(g.over).toBe(true);
  return g;
};

const game = play();
const endedAfter = () => after(game.stats().durationMs + 1000);

describe("verifyPinballResult", () => {
  it("accepts an honest game and stores the replayed details with the table as difficulty", () => {
    const s = game.stats();
    const res = verifyPinballResult(session(), payloadOf(game), endedAfter());
    expect(res).toMatchObject({ score: s.score, level: s.level, difficulty: 1, linesCleared: 0 });
    expect(res.durationSeconds).toBe(Math.round(s.durationMs / 1000));
    expect(res.details).toMatchObject({
      mode: "classic", table: 1, tableCode: "neon-city", endReason: "balls", victory: false, ballsLost: s.ballsLost,
      bumpersHit: s.bumpersHit, targetsHit: s.targetsHit, rampsCompleted: s.rampsCompleted, missionsCompleted: s.missionsCompleted,
      maxCombo: s.maxCombo, maxComboChain: s.maxComboChain, extraBalls: s.extraBalls, survivorScore: s.survivorScore,
    });
    expect(s.bumpersHit).toBeGreaterThan(0);
  });

  it.each([
    "score", "level", "durationMs", "ballsPlayed", "ballsLost", "bumpersHit", "targetsHit", "rampsCompleted",
    "missionsCompleted", "maxCombo", "maxComboChain", "extraBalls", "victory",
  ])("rejects a tampered %s", (field) => {
    const p = payloadOf(game);
    const value = (p.claimed as Record<string, number | boolean>)[field]!;
    const claimed = { ...p.claimed, [field]: typeof value === "boolean" ? !value : value + 1 };
    expect(() => verifyPinballResult(session(), { ...p, claimed }, after(3_600_000))).toThrow(/does not match|not finished|longer than the game/);
  });

  it("rejects an inflated score even with a consistent-looking log", () => {
    const p = payloadOf(game);
    expect(() => verifyPinballResult(session(), { ...p, claimed: { ...p.claimed, score: 9_999_999 } }, endedAfter())).toThrow(/does not match/);
  });

  it("rejects a game that is still running at the claimed end", () => {
    const g = new PinballGame({ seed: 5150, ...settings });
    g.input("plungerDown", 100);
    g.input("plungerUp", 1100);
    g.advance(4_000);
    const p = payloadOf(g);
    expect(() => verifyPinballResult(session(), { ...p, claimed: { ...p.claimed, durationMs: 4_000 } }, after(60_000))).toThrow(/not finished/);
  });

  it("rejects a faster-than-possible game, a different seed, table or mode", () => {
    const p = payloadOf(game);
    expect(() => verifyPinballResult(session(), p, after(1000))).toThrow(/session|not finished/);
    expect(() => verifyPinballResult(session(9), p, endedAfter())).toThrow();
    expect(() => verifyPinballResult(session(5150, { ...settings, table: 2 }), p, endedAfter())).toThrow();
  });

  it("takes the mode from the server session, never from the client", () => {
    // Before the first completed mission Classic and Mission Mode play identically, so the same
    // log may replay under either — but it is stored with the mode the server issued.
    const p = payloadOf(game);
    try {
      const res = verifyPinballResult(session(5150, { ...settings, mode: "mission" }), p, endedAfter());
      expect(res.details).toMatchObject({ mode: "mission" });
    } catch (e) {
      expect(String(e)).toMatch(/does not match/);
    }
    expect(() => verifyPinballResult(session(5150, { ...settings, mode: "timeAttack" }), p, endedAfter())).toThrow();
  });

  it("rejects malformed logs and inhuman input rates", () => {
    const claimed = payloadOf(game).claimed;
    expect(() => verifyPinballResult(session(), { sessionId: SESSION_ID, events: "q1.zz", claimed }, endedAfter())).toThrow();
    expect(() => verifyPinballResult(session(), { sessionId: SESSION_ID, events: "l5:3", claimed }, endedAfter())).toThrow();
    const spam = pbEventCodec.encode(Array.from({ length: 4000 }, (_, i) => ({ t: i * 10, action: i % 2 ? ("leftUp" as const) : ("leftDown" as const) })));
    expect(() => verifyPinballResult(session(), { sessionId: SESSION_ID, events: spam, claimed }, endedAfter())).toThrow(/input rate/);
  });

  it("verifies Time Attack and Mission Mode games on other tables", () => {
    const ta = play(31, { table: 3, mode: "timeAttack" });
    const res = verifyPinballResult(session(31, { table: 3, mode: "timeAttack" }), payloadOf(ta), after(ta.stats().durationMs + 1000));
    expect(res).toMatchObject({ difficulty: 3, details: { mode: "timeAttack", endReason: "time" } });
    const mission = play(32, { table: 5, mode: "mission" });
    const res2 = verifyPinballResult(session(32, { table: 5, mode: "mission" }), payloadOf(mission), after(mission.stats().durationMs + 1000));
    expect(res2).toMatchObject({ difficulty: 5, details: { mode: "mission", tableCode: "treasure-island" } });
  });

  it("accepts the five tables and three modes only", () => {
    expect(pinballDefinition.parseSessionSettings({ table: 2 })).toEqual({ table: 2, mode: "classic" });
    expect(PinballSessionInput.parse({ table: 5, mode: "timeAttack" })).toEqual({ table: 5, mode: "timeAttack" });
    expect(() => PinballSessionInput.parse({ table: 6 })).toThrow();
    expect(() => PinballSessionInput.parse({ table: 0 })).toThrow();
    expect(() => PinballSessionInput.parse({ table: 1, mode: "endless" })).toThrow();
  });
});

describe("table unlocking", () => {
  const ctx = (table: number, level: number) => ({
    userId: 7, seed: 99, settings: { table, mode: "classic" }, now: new Date(),
    q: { playerLevel: vi.fn().mockResolvedValue(level) } as unknown as GamesQueries,
  });

  it("lets a new player start Neon City and refuses locked tables", async () => {
    await expect(preparePinballSession(ctx(1, 1))).resolves.toEqual({ seed: 99, settings: { table: 1, mode: "classic" } });
    await expect(preparePinballSession(ctx(2, 2))).rejects.toThrow(/рівні 3/);
    await expect(preparePinballSession(ctx(2, 3))).resolves.toBeDefined();
    await expect(preparePinballSession(ctx(5, 11))).rejects.toThrow(/Treasure Island/);
    await expect(preparePinballSession(ctx(5, 12))).resolves.toBeDefined();
  });
});

describe("pinball via the service", () => {
  it("stores the verified result for the token's user, unlocks achievements, refuses a second submit", async () => {
    const unlockedAt = new Date("2026-11-01T10:05:00Z");
    const s = game.stats();
    const q = {
      findUserIdByEmail: vi.fn().mockResolvedValue(7),
      findSession: vi.fn().mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "pinball", seed: 5150, settings, status: "started", startedAt }),
      bestScore: vi.fn().mockResolvedValue(0),
      finishSessionWithResult: vi.fn().mockImplementation(async (_id: string, row: Record<string, unknown>, _e: unknown, evaluate: (t: Record<string, number>) => string[]) => ({
        result: { id: 1, ...row, createdAt: unlockedAt },
        unlocked: evaluate({ bumpersHit: s.bumpersHit, targetsHit: 10, rampsCompleted: 1, extraBalls: 0, missionsCompleted: s.missionsCompleted })
          .map((achievementCode) => ({ achievementCode, unlockedAt })),
      })),
    };
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    const res = await svc.submitResult("me@x.co", "pinball", { ...payloadOf(game), userId: 999 }, endedAfter());
    expect(q.finishSessionWithResult.mock.calls[0]![1]).toMatchObject({ userId: 7, gameCode: "pinball", score: s.score, difficulty: 1 });
    const codes = res.newAchievements.map((a) => a.code);
    expect(codes).toContain("first_ball");
    if (s.maxCombo >= 2) expect(codes).toContain("combo_starter");
    expect(codes).not.toContain("bumper_master");
    expect(codes).not.toContain("perfect_table");

    // The session is closed: the same payload can't be stored twice.
    q.findSession.mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "pinball", seed: 5150, settings, status: "finished", startedAt });
    await expect(svc.submitResult("me@x.co", "pinball", payloadOf(game), endedAfter())).rejects.toThrow();
    expect(q.finishSessionWithResult).toHaveBeenCalledTimes(1);
  });

  it("starts a session only on an unlocked table", async () => {
    const q = {
      findUserIdByEmail: vi.fn().mockResolvedValue(7),
      playerLevel: vi.fn().mockResolvedValue(1),
      insertSession: vi.fn().mockImplementation(async (row: Record<string, unknown>) => ({ id: SESSION_ID, ...row, startedAt })),
    };
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    await expect(svc.startSession("me@x.co", "pinball", { table: 1 })).resolves.toMatchObject({ gameCode: "pinball", settings: { table: 1, mode: "classic" } });
    await expect(svc.startSession("me@x.co", "pinball", { table: 4, mode: "classic" })).rejects.toThrow(/рівні 8/);
    expect(q.insertSession).toHaveBeenCalledTimes(1);
  });

  it("ranks by an allowed aggregate and refuses any other ranking", async () => {
    const q = {
      findUserIdByEmail: vi.fn().mockResolvedValue(7),
      leaderboard: vi.fn().mockResolvedValue([]),
    };
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    await svc.leaderboard("me@x.co", "pinball", 10, { difficulty: 1, mode: "classic", rankBy: "maxComboChain" });
    expect(q.leaderboard.mock.calls[0]![4]).toMatchObject({ orderBy: "maxComboChain" });
    await expect(svc.leaderboard("me@x.co", "pinball", 10, { rankBy: "score; drop table" })).rejects.toThrow(/can't be ranked/);
    await expect(svc.leaderboard("me@x.co", "cube-lines", 10, { rankBy: "maxComboChain" })).rejects.toThrow(/can't be ranked/);
  });
});
