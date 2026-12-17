import { describe, it, expect, vi, beforeEach } from "vitest";
import { CubeLinesGame, encodeEvents } from "@pkg/shared";
import { gamesService, periodStart } from "./service.js";
import type { GamesQueries } from "./queries.js";

const SESSION_ID = "22222222-2222-4222-8222-222222222222";
const startedAt = new Date("2026-11-01T10:00:00Z");
const settings = { startLevel: 1, autoLevel: true };

const finishedGamePayload = () => {
  const game = new CubeLinesGame({ seed: 77, ...settings });
  let t = 0;
  while (!game.over) { t += 250; game.input("hard", t); }
  const s = game.stats();
  return {
    game,
    body: {
      sessionId: SESSION_ID,
      events: encodeEvents(game.events),
      claimed: { score: s.score, lines: s.lines, level: s.level, durationMs: s.durationMs },
      // Attempted spoofing — must be ignored.
      userId: 999,
      user_id: 999,
    },
  };
};

const makeQueries = () => {
  const q = {
    findUserIdByEmail: vi.fn().mockResolvedValue(7),
    insertSession: vi.fn(),
    findSession: vi.fn().mockResolvedValue({
      id: SESSION_ID, userId: 7, gameCode: "cube-lines", seed: 77, settings, status: "started", startedAt, finishedAt: null,
    }),
    bestScore: vi.fn().mockResolvedValue(10),
    /** Lifetime totals the fake DB reports to the achievement evaluator. */
    totals: {} as Record<string, number>,
    finishSessionWithResult: vi.fn(),
    listAchievements: vi.fn().mockResolvedValue([]),
    listResults: vi.fn(),
    aggregate: vi.fn(),
    aggregateByDifficulty: vi.fn(),
    leaderboard: vi.fn(),
    leaderboardEntry: vi.fn(),
    countPlayers: vi.fn(),
  };
  q.finishSessionWithResult.mockImplementation(
    async (_id: string, row: Record<string, unknown>, _extra: unknown, evaluate: (t: Record<string, number>) => string[]) => ({
      result: { id: 1, ...row, details: row.details, createdAt: new Date("2026-11-01T10:05:00Z") },
      unlocked: evaluate(q.totals).map((achievementCode) => ({ achievementCode, unlockedAt: new Date("2026-11-01T10:05:00Z") })),
    }),
  );
  return q;
};

describe("gamesService.submitResult", () => {
  let q: ReturnType<typeof makeQueries>;
  const svc = () => gamesService({} as never, q as unknown as GamesQueries);
  const now = new Date(startedAt.getTime() + 30 * 60_000);

  beforeEach(() => { q = makeQueries(); });

  it("stores the replay-verified result for the token's user, ignoring user ids in the body", async () => {
    const { game, body } = finishedGamePayload();
    const res = await svc().submitResult("me@x.co", "cube-lines", body, now);
    expect(q.findUserIdByEmail).toHaveBeenCalledWith("me@x.co");
    expect(q.findSession).toHaveBeenCalledWith(SESSION_ID, 7, "cube-lines");
    expect(q.finishSessionWithResult).toHaveBeenCalledWith(
      SESSION_ID,
      expect.objectContaining({ userId: 7, sessionId: SESSION_ID, gameCode: "cube-lines", score: game.score, difficulty: 1 }),
      expect.objectContaining({ quads: expect.anything() }),
      expect.any(Function),
      // The profile progression step runs inside the same transaction.
      expect.any(Function),
    );
    expect(res.newAchievements).toEqual([]); // hard drops only: no line, no CubeLines achievement
    expect(res.result.score).toBe(game.score);
    expect(res.isPersonalBest).toBe(game.score > 10);
    expect(res.previousBest).toBe(10);
  });

  it("returns 404 for a session that belongs to someone else (lookup is scoped by user)", async () => {
    q.findSession.mockResolvedValue(null);
    const { body } = finishedGamePayload();
    await expect(svc().submitResult("me@x.co", "cube-lines", body, now)).rejects.toMatchObject({ status: 404 });
    expect(q.finishSessionWithResult).not.toHaveBeenCalled();
  });

  it("returns 409 when the session was already submitted", async () => {
    q.findSession.mockResolvedValue({ ...(await q.findSession()), status: "finished" });
    const { body } = finishedGamePayload();
    await expect(svc().submitResult("me@x.co", "cube-lines", body, now)).rejects.toMatchObject({ status: 409 });
  });

  it("returns 409 when a concurrent submit wins the race", async () => {
    q.finishSessionWithResult.mockResolvedValue(null);
    const { body } = finishedGamePayload();
    await expect(svc().submitResult("me@x.co", "cube-lines", body, now)).rejects.toMatchObject({ status: 409 });
  });

  it("maps a unique-index violation to 409", async () => {
    q.finishSessionWithResult.mockRejectedValue(Object.assign(new Error("dup"), { code: "23505" }));
    const { body } = finishedGamePayload();
    await expect(svc().submitResult("me@x.co", "cube-lines", body, now)).rejects.toMatchObject({ status: 409 });
  });

  it("rejects expired sessions", async () => {
    const { body } = finishedGamePayload();
    const late = new Date(startedAt.getTime() + 25 * 60 * 60_000);
    await expect(svc().submitResult("me@x.co", "cube-lines", body, late)).rejects.toMatchObject({ status: 400 });
  });

  it("rejects users without a profile row", async () => {
    q.findUserIdByEmail.mockResolvedValue(null);
    const { body } = finishedGamePayload();
    await expect(svc().submitResult("ghost@x.co", "cube-lines", body, now)).rejects.toMatchObject({ status: 403 });
  });
});

describe("gamesService.startSession", () => {
  it("validates settings and stores a server-generated seed", async () => {
    const q = makeQueries();
    q.insertSession.mockImplementation(async (row: Record<string, unknown>) => ({ id: SESSION_ID, ...row, startedAt }));
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    const res = await svc.startSession("me@x.co", "cube-lines", { startLevel: 3, autoLevel: false, seed: 1 });
    expect(q.insertSession).toHaveBeenCalledWith(expect.objectContaining({ userId: 7, gameCode: "cube-lines", settings: { startLevel: 3, autoLevel: false } }));
    expect(res.seed).not.toBe(1);
    expect(res.seed).toBeGreaterThanOrEqual(0);
    await expect(svc.startSession("me@x.co", "cube-lines", { startLevel: 6, autoLevel: true })).rejects.toThrow();
  });
});

describe("leaderboard", () => {
  it("computes period boundaries", () => {
    const now = new Date("2026-11-13T15:00:00Z");
    expect(periodStart("all", now)).toBeNull();
    expect(periodStart("month", now)?.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(periodStart("30d", now)?.toISOString()).toBe("2026-10-14T15:00:00.000Z");
  });

  it("marks the caller, masks e-mails and falls back to names", async () => {
    const q = makeQueries();
    q.leaderboard.mockResolvedValue([
      { rank: 1, user_id: 3, best_score: 900, games_played: 2, max_level: 3, total_players: 2, firstname: "Ann", lastname: null, email: "ann@x.co", avatar: null },
      { rank: 2, user_id: 7, best_score: 100, games_played: 5, max_level: 1, total_players: 2, firstname: null, lastname: null, email: "secret.person@x.co", avatar: "/uploads/a.png" },
    ]);
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    const res = await svc.leaderboard("me@x.co", "cube-lines", 10, { period: "all" });
    expect(res.totalPlayers).toBe(2);
    expect(res.entries[0]).toMatchObject({ displayName: "Ann", isMe: false, rank: 1 });
    expect(res.entries[1]).toMatchObject({ displayName: "se***", isMe: true, avatar: "/uploads/a.png" });
  });
});

describe("achievements (snake)", () => {
  it("unlocks achievements from the verified result and lifetime totals", async () => {
    const { playSnake } = await import("./snake.test.js");
    const g = playSnake(4242);
    const s = g.stats();
    const q = makeQueries();
    q.findSession.mockResolvedValue({
      id: SESSION_ID, userId: 7, gameCode: "snake", seed: 4242,
      settings: { startLevel: 1, autoLevel: true, mode: "classic" }, status: "started", startedAt, finishedAt: null,
    });
    q.totals = { bonusEaten: 12 }; // lifetime total → Golden Hunter
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    const res = await svc.submitResult("me@x.co", "snake", {
      sessionId: SESSION_ID,
      events: (await import("@pkg/shared")).snakeEventCodec.encode(g.events),
      claimed: { score: s.score, level: s.level, durationMs: s.durationMs, foodEaten: s.foodEaten, bonusEaten: s.bonusEaten, maxLength: s.maxLength },
    }, new Date(startedAt.getTime() + 30 * 60_000));
    const codes = res.newAchievements.map((a) => a.code);
    expect(codes).toContain("first_apple");
    expect(codes).toContain("golden_hunter");
    expect(codes).not.toContain("giant_snake");
    expect(res.newAchievements[0]).toMatchObject({ unlocked: true, title: "First Apple" });
  });

  it("lists every achievement with its unlock state", async () => {
    const q = makeQueries();
    q.listAchievements.mockResolvedValue([{ achievementCode: "first_apple", unlockedAt: new Date("2026-11-02T00:00:00Z") }]);
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    const res = await svc.myAchievements("me@x.co", "snake");
    expect(res.total).toBe(7);
    expect(res.unlockedCount).toBe(1);
    expect(res.achievements.find((a) => a.code === "first_apple")).toMatchObject({ unlocked: true, unlockedAt: "2026-11-02T00:00:00.000Z" });
    expect(res.achievements.find((a) => a.code === "snake_master")).toMatchObject({ unlocked: false, unlockedAt: null });
  });
});
