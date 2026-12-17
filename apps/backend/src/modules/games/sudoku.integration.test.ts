/**
 * Sudoku statistics, streaks, leaderboard, Daily Sudoku and profile progression against a real
 * PostgreSQL (aggregates, the daily unique index and the daily leaderboard are SQL).
 * Runs only when TEST_DATABASE_URL points at a disposable, migrated database, e.g.
 *   TEST_DATABASE_URL=postgres://postgres:pw@localhost:5435/mma_profile_test pnpm --filter @app/backend test
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createDb, schema, type Db } from "@pkg/db";
import { gamesQueries } from "./queries.js";
import { gameDefinitions, getGameAchievements, type VerifiedResult } from "./registry.js";
import { gamesService, satisfiedAchievements } from "./service.js";
import { sudokuDailyService } from "./sudoku-daily.js";
import { progressionProcessor } from "../profile/processor.js";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("sudoku (PostgreSQL)", () => {
  let db: Db;
  let end: () => Promise<void>;
  const processor = progressionProcessor();
  const today = new Date("2026-11-16T12:00:00Z");

  beforeAll(() => {
    const u = new URL(url!);
    const created = createDb({
      host: u.hostname, port: Number(u.port || 5432), user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password), database: u.pathname.slice(1),
    });
    db = created.db;
    end = () => created.pool.end();
  });
  afterAll(async () => { await end?.(); });

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE xp_transactions, player_progress, game_achievements, game_results, game_sessions, users RESTART IDENTITY CASCADE`);
  });

  const createUser = async (email: string, firstname: string) => {
    const [row] = await db.insert(schema.users).values({ email, firstname, registeredat: new Date("2026-01-01T00:00:00Z") }).returning();
    return row!;
  };

  /** Stores a result through the real transaction (replay verification is covered in unit tests). */
  const play = async (
    userId: number,
    d: { won: boolean; difficulty?: number; mistakes?: number; hintsUsed?: number; durationMs?: number; mode?: string; dailyDate?: string; score?: number },
  ) => {
    const q = gamesQueries(db);
    const settings = d.dailyDate ? { mode: "daily", dailyDate: d.dailyDate } : { mode: d.mode ?? "classic" };
    const session = await q.insertSession({ userId, gameCode: "sudoku", seed: 1, settings });
    const durationMs = d.durationMs ?? 300_000;
    const verified: VerifiedResult = {
      score: d.score ?? (d.won ? 300 : 0), level: d.difficulty ?? 3, linesCleared: 0, difficulty: d.difficulty ?? 3,
      durationSeconds: Math.round(durationMs / 1000),
      details: {
        mode: d.dailyDate ? "daily" : d.mode ?? "classic", ...(d.dailyDate ? { dailyDate: d.dailyDate } : {}),
        won: d.won, mistakes: d.mistakes ?? 0, hintsUsed: d.hintsUsed ?? 0, moves: 50, durationMs, difficulty: d.difficulty ?? 3,
      },
    };
    const def = gameDefinitions.sudoku;
    return (await q.finishSessionWithResult(
      session.id,
      { ...verified, userId, sessionId: session.id, gameCode: "sudoku" },
      def.extraStats,
      (totals) => satisfiedAchievements(getGameAchievements("sudoku"), verified, totals),
      (tx, stored) => processor.applyResult(tx, userId, stored),
    ))!;
  };

  it("statistics: wins, perfect games, daily wins and the current streak", async () => {
    const u = await createUser("a@x.co", "Ann");
    await play(u.id, { won: true, difficulty: 5 });
    await play(u.id, { won: false });
    await play(u.id, { won: true, mistakes: 2, hintsUsed: 1, durationMs: 200_000 });
    const last = await play(u.id, { won: true, dailyDate: "2026-11-15" });
    const stats = await gamesService(db).myStatistics("a@x.co", "sudoku");
    expect(stats.extra).toMatchObject({
      wins: 3, losses: 1, perfectWins: 2, noHintWins: 2, expertWins: 1, dailyPlayed: 1, dailyWins: 1,
      bestWinSeconds: 200, totalHints: 1, totalMistakes: 2, currentStreak: 2,
    });
    expect(last.unlocked.map((x) => x.achievementCode)).not.toContain("first_puzzle"); // only once
    const ach = await gamesService(db).myAchievements("a@x.co", "sudoku");
    expect(ach.achievements.find((a) => a.code === "first_puzzle")?.unlocked).toBe(true);
    expect(ach.achievements.find((a) => a.code === "sudoku_grandmaster")?.unlocked).toBe(true);
  });

  it("progression: a win earns XP and the fastest solve per difficulty is the record", async () => {
    const u = await createUser("b@x.co", "Bob");
    const first = await play(u.id, { won: true, durationMs: 400_000 });
    expect(first.progression.xpEarned).toBeGreaterThan(0);
    expect(first.progression.breakdown.map((l) => l.source)).toContain("win");
    const slower = await play(u.id, { won: true, durationMs: 500_000 });
    expect(slower.progression.newRecord).toBe(false);
    const faster = await play(u.id, { won: true, durationMs: 300_000 });
    expect(faster.progression.newRecord).toBe(true);
    const lost = await play(u.id, { won: false, durationMs: 30_000 });
    expect(lost.progression.breakdown.map((l) => l.source)).not.toContain("win");
  });

  it("leaderboard ranks solved puzzles by score, ties by best time", async () => {
    const a = await createUser("a@x.co", "Ann");
    const b = await createUser("b@x.co", "Bob");
    const c = await createUser("c@x.co", "Cid");
    await play(a.id, { won: true, score: 500, durationMs: 400_000 });
    await play(b.id, { won: true, score: 500, durationMs: 300_000 });
    await play(c.id, { won: false });
    const lb = await gamesService(db).leaderboard("a@x.co", "sudoku", 10, { mode: "classic" });
    expect(lb.entries.map((e) => e.displayName)).toEqual(["Bob", "Ann"]);
  });

  it("one daily session per player and day is enforced by the database", async () => {
    const u = await createUser("a@x.co", "Ann");
    const q = gamesQueries(db);
    await q.insertSession({ userId: u.id, gameCode: "sudoku", seed: 1, settings: { mode: "daily", dailyDate: "2026-11-16" } });
    await expect(q.insertSession({ userId: u.id, gameCode: "sudoku", seed: 1, settings: { mode: "daily", dailyDate: "2026-11-16" } }))
      .rejects.toMatchObject({ code: "23505" });
    // Other days and classic games are unaffected.
    await q.insertSession({ userId: u.id, gameCode: "sudoku", seed: 1, settings: { mode: "daily", dailyDate: "2026-11-15" } });
    await q.insertSession({ userId: u.id, gameCode: "sudoku", seed: 1, settings: { mode: "classic" } });
    await q.insertSession({ userId: u.id, gameCode: "sudoku", seed: 1, settings: { mode: "classic" } });
  });

  it("daily: status, rank by time, leaderboard and calendar", async () => {
    const a = await createUser("a@x.co", "Ann");
    const b = await createUser("b@x.co", "Bob");
    await play(a.id, { won: true, dailyDate: "2026-11-16", durationMs: 500_000 });
    await play(b.id, { won: true, dailyDate: "2026-11-16", durationMs: 400_000 });
    await play(a.id, { won: false, dailyDate: "2026-11-14" });
    const svc = sudokuDailyService(db);

    const mine = await svc.daily("a@x.co", undefined, today);
    expect(mine).toMatchObject({ date: "2026-11-16", today: true, difficulty: 2, status: "completed", rank: 2, totalPlayers: 2 });
    expect(mine.result).toMatchObject({ won: true, durationMs: 500_000 });
    expect(mine.leaderboard.map((e) => [e.displayName, e.isMe])).toEqual([["Bob", false], ["Ann", true]]);

    expect((await svc.daily("b@x.co", "2026-11-14", today)).status).toBe("missed");
    expect((await svc.daily("a@x.co", "2026-11-14", today)).status).toBe("failed");
    await expect(svc.daily("a@x.co", "2026-11-17", today)).rejects.toMatchObject({ status: 400 });

    const cal = await svc.calendar("a@x.co", "2026-11", today);
    expect(cal.days).toHaveLength(16);
    expect(cal.days.find((d) => d.date === "2026-11-16")?.status).toBe("completed");
    expect(cal.days.find((d) => d.date === "2026-11-14")?.status).toBe("failed");
    expect(cal.days.find((d) => d.date === "2026-11-01")?.status).toBe("missed");
  });

  it("daily: starting twice on the same day is refused; a classic game doesn't touch it", async () => {
    await createUser("a@x.co", "Ann");
    const svc = gamesService(db);
    const daily = await svc.startSession("a@x.co", "sudoku", { mode: "daily" }, today);
    expect(daily.settings).toMatchObject({ mode: "daily", dailyDate: "2026-11-16" });
    await svc.startSession("a@x.co", "sudoku", { mode: "classic", difficulty: 1 }, today);
    const active = await svc.getActiveSession("a@x.co", "sudoku", today, "daily");
    expect(active?.sessionId).toBe(daily.sessionId);
    await expect(svc.startSession("a@x.co", "sudoku", { mode: "daily" }, today)).rejects.toMatchObject({ status: 409 });
    expect((await sudokuDailyService(db).daily("a@x.co", undefined, today)).status).toBe("in_progress");
  }, 60_000);
});
