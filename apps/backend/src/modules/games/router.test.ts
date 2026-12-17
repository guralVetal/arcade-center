import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { gamesRouter } from "./router.js";
import type { GamesService } from "./service.js";
import { errorMiddleware } from "../../middleware/error.js";

const buildApp = (svc: GamesService, user: object | null = { email: "me@x.co", role: "user" }) => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { if (user) (req as unknown as { user: object }).user = user; next(); });
  app.use("/api/games", gamesRouter(svc));
  app.use(errorMiddleware(false));
  return app;
};

describe("games router", () => {
  let svc: { [K in keyof GamesService]: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    svc = {
      startSession: vi.fn().mockResolvedValue({ sessionId: "s" }),
      submitResult: vi.fn().mockResolvedValue({ result: { id: 1 } }),
      myResults: vi.fn().mockResolvedValue({ rows: [], total: 0 }),
      myStatistics: vi.fn().mockResolvedValue({ gamesPlayed: 0 }),
      leaderboard: vi.fn().mockResolvedValue({ entries: [] }),
      leaderboardMe: vi.fn().mockResolvedValue({ entry: null }),
      myAchievements: vi.fn().mockResolvedValue({ achievements: [] }),
    };
  });

  it("starts a session for the token user", async () => {
    const res = await request(buildApp(svc as unknown as GamesService))
      .post("/api/games/cube-lines/sessions").send({ startLevel: 2, autoLevel: true });
    expect(res.status).toBe(201);
    expect(svc.startSession).toHaveBeenCalledWith("me@x.co", "cube-lines", { startLevel: 2, autoLevel: true });
  });

  it("submits results with the email from the token, not from the body", async () => {
    const res = await request(buildApp(svc as unknown as GamesService))
      .post("/api/games/cube-lines/results").send({ sessionId: "x", email: "victim@x.co", user_id: 1 });
    expect(res.status).toBe(201);
    expect(svc.submitResult.mock.calls[0]![0]).toBe("me@x.co");
  });

  it("404s on unknown games", async () => {
    const res = await request(buildApp(svc as unknown as GamesService)).get("/api/games/pong/statistics/me");
    expect(res.status).toBe(404);
    expect(svc.myStatistics).not.toHaveBeenCalled();
  });

  it("401s without an e-mail on the token", async () => {
    const res = await request(buildApp(svc as unknown as GamesService, {})).get("/api/games/cube-lines/statistics/me");
    expect(res.status).toBe(401);
  });

  it("validates leaderboard query", async () => {
    const app = buildApp(svc as unknown as GamesService);
    expect((await request(app).get("/api/games/cube-lines/leaderboard").query({ limit: 50 })).status).toBe(400);
    expect((await request(app).get("/api/games/cube-lines/leaderboard").query({ period: "week" })).status).toBe(400);
    const ok = await request(app).get("/api/games/cube-lines/leaderboard").query({ period: "30d", limit: 100 });
    expect(ok.status).toBe(200);
    expect(svc.leaderboard).toHaveBeenCalledWith("me@x.co", "cube-lines", 100, { period: "30d", difficulty: undefined });
  });

  it("paginates history with defaults", async () => {
    await request(buildApp(svc as unknown as GamesService)).get("/api/games/cube-lines/results/me");
    expect(svc.myResults).toHaveBeenCalledWith("me@x.co", "cube-lines", 1, 10, { period: "all", difficulty: undefined });
  });

  it("returns the caller's leaderboard position", async () => {
    const res = await request(buildApp(svc as unknown as GamesService)).get("/api/games/cube-lines/leaderboard/me?period=month");
    expect(res.status).toBe(200);
    expect(svc.leaderboardMe).toHaveBeenCalledWith("me@x.co", "cube-lines", { period: "month", difficulty: undefined });
  });
});

describe("games router — snake & shared endpoints", () => {
  const svc = {
    startSession: vi.fn().mockResolvedValue({ sessionId: "s" }),
    submitResult: vi.fn(),
    myResults: vi.fn().mockResolvedValue({ rows: [], total: 0 }),
    myStatistics: vi.fn().mockResolvedValue({ gamesPlayed: 0 }),
    leaderboard: vi.fn(),
    leaderboardMe: vi.fn(),
    myAchievements: vi.fn().mockResolvedValue({ achievements: [] }),
  };
  const app = () => buildApp(svc as unknown as GamesService);

  it("routes snake through the same endpoints", async () => {
    expect((await request(app()).post("/api/games/snake/sessions").send({ startLevel: 1, autoLevel: true })).status).toBe(201);
    expect(svc.startSession).toHaveBeenCalledWith("me@x.co", "snake", expect.anything());
  });

  it("filters statistics and history by period", async () => {
    await request(app()).get("/api/games/snake/statistics/me?period=30d");
    expect(svc.myStatistics).toHaveBeenCalledWith("me@x.co", "snake", { period: "30d", difficulty: undefined });
    await request(app()).get("/api/games/snake/results/me?period=month&page=2");
    expect(svc.myResults).toHaveBeenCalledWith("me@x.co", "snake", 2, 10, { period: "month", difficulty: undefined });
    expect((await request(app()).get("/api/games/snake/statistics/me?period=year")).status).toBe(400);
  });

  it("serves achievements", async () => {
    const res = await request(app()).get("/api/games/snake/achievements/me");
    expect(res.status).toBe(200);
    expect(svc.myAchievements).toHaveBeenCalledWith("me@x.co", "snake");
  });
});

describe("games router — minesweeper & difficulty filter", () => {
  const svc = {
    startSession: vi.fn().mockResolvedValue({ sessionId: "s" }),
    submitResult: vi.fn(),
    myResults: vi.fn().mockResolvedValue({ rows: [], total: 0 }),
    myStatistics: vi.fn().mockResolvedValue({}),
    leaderboard: vi.fn().mockResolvedValue({ entries: [] }),
    leaderboardMe: vi.fn().mockResolvedValue({ entry: null }),
    myAchievements: vi.fn(),
  };
  const app = () => buildApp(svc as unknown as GamesService);

  it("passes the difficulty filter through", async () => {
    await request(app()).get("/api/games/minesweeper/statistics/me?period=all&difficulty=3");
    expect(svc.myStatistics).toHaveBeenCalledWith("me@x.co", "minesweeper", { period: "all", difficulty: 3 });
    await request(app()).get("/api/games/minesweeper/leaderboard?difficulty=5&limit=100");
    expect(svc.leaderboard).toHaveBeenCalledWith("me@x.co", "minesweeper", 100, { period: "all", difficulty: 5 });
    await request(app()).get("/api/games/minesweeper/leaderboard/me?difficulty=1");
    expect(svc.leaderboardMe).toHaveBeenCalledWith("me@x.co", "minesweeper", { period: "all", difficulty: 1 });
  });

  it("rejects out-of-range difficulty", async () => {
    expect((await request(app()).get("/api/games/minesweeper/leaderboard?difficulty=6")).status).toBe(400);
    expect((await request(app()).get("/api/games/minesweeper/results/me?difficulty=0")).status).toBe(400);
  });
});

describe("games router — resumable session endpoints", () => {
  const svc = {
    getActiveSession: vi.fn().mockResolvedValue(null),
    saveProgress: vi.fn().mockResolvedValue({ savedAt: "x", summary: {} }),
    abandonActiveSession: vi.fn().mockResolvedValue({ abandoned: 1 }),
  };
  const app = () => buildApp(svc as unknown as GamesService);

  it("GET/POST/DELETE /:game/session go to the service with the token's email", async () => {
    const get = await request(app()).get("/api/games/2048/session");
    expect(get.status).toBe(200);
    expect(get.body).toEqual({ session: null });
    expect(svc.getActiveSession).toHaveBeenCalledWith("me@x.co", "2048", expect.any(Date), undefined);
    expect((await request(app()).post("/api/games/2048/session").send({ sessionId: "s" })).status).toBe(200);
    expect(svc.saveProgress).toHaveBeenCalledWith("me@x.co", "2048", { sessionId: "s" });
    expect((await request(app()).delete("/api/games/2048/session")).body).toEqual({ abandoned: 1 });
    expect(svc.abandonActiveSession).toHaveBeenCalledWith("me@x.co", "2048", undefined);
  });

  it("passes a valid ?slot= (resumable games with several active slots) and drops junk", async () => {
    await request(app()).get("/api/games/sudoku/session?slot=daily");
    expect(svc.getActiveSession).toHaveBeenLastCalledWith("me@x.co", "sudoku", expect.any(Date), "daily");
    await request(app()).delete("/api/games/sudoku/session?slot=da'ily");
    expect(svc.abandonActiveSession).toHaveBeenLastCalledWith("me@x.co", "sudoku", undefined);
  });
});

describe("games router — space shooter & mode filter", () => {
  const svc = {
    startSession: vi.fn().mockResolvedValue({ sessionId: "s" }),
    submitResult: vi.fn(),
    myResults: vi.fn().mockResolvedValue({ rows: [], total: 0 }),
    myStatistics: vi.fn().mockResolvedValue({}),
    leaderboard: vi.fn().mockResolvedValue({ entries: [] }),
    leaderboardMe: vi.fn().mockResolvedValue({ entry: null }),
    myAchievements: vi.fn(),
  };
  const app = () => buildApp(svc as unknown as GamesService);

  it("passes the mode filter through to statistics, history and leaderboards", async () => {
    await request(app()).get("/api/games/space-shooter/statistics/me?mode=survival&difficulty=2");
    expect(svc.myStatistics).toHaveBeenCalledWith("me@x.co", "space-shooter", { period: "all", difficulty: 2, mode: "survival" });
    await request(app()).get("/api/games/space-shooter/results/me?mode=classic");
    expect(svc.myResults).toHaveBeenCalledWith("me@x.co", "space-shooter", 1, 10, { period: "all", mode: "classic" });
    await request(app()).get("/api/games/space-shooter/leaderboard?mode=classic&period=30d");
    expect(svc.leaderboard).toHaveBeenCalledWith("me@x.co", "space-shooter", 10, { period: "30d", mode: "classic" });
    await request(app()).get("/api/games/space-shooter/leaderboard/me?mode=survival&period=month");
    expect(svc.leaderboardMe).toHaveBeenCalledWith("me@x.co", "space-shooter", { period: "month", mode: "survival" });
  });

  it("rejects a malformed mode", async () => {
    expect((await request(app()).get("/api/games/space-shooter/leaderboard?mode=a%27b")).status).toBe(400);
  });
});
