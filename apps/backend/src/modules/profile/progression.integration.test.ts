/**
 * End-to-end progression tests against a real PostgreSQL (the SQL is the logic here).
 * Runs only when TEST_DATABASE_URL points at a disposable, migrated database, e.g.
 *   TEST_DATABASE_URL=postgres://postgres:pw@localhost:5435/mma_profile_test pnpm --filter @app/backend test
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createDb, schema, type Db } from "@pkg/db";
import { CubeLinesGame, encodeEvents, type GameCode } from "@pkg/shared";
import { gamesQueries } from "../games/queries.js";
import { gameDefinitions, getGameAchievements, type VerifiedResult } from "../games/registry.js";
import { gamesService, satisfiedAchievements } from "../games/service.js";
import { progressionProcessor } from "./processor.js";
import { profileService } from "./service.js";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("player progression (PostgreSQL)", () => {
  let db: Db;
  let end: () => Promise<void>;
  const processor = progressionProcessor();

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

  const createUser = async (email: string) => {
    const [row] = await db.insert(schema.users).values({ email, firstname: "Test", registeredat: new Date("2026-01-01T00:00:00Z") }).returning();
    return row!;
  };

  /** Stores a result through the real games transaction + progression step (verification skipped). */
  const play = async (userId: number, gameCode: GameCode, v: Partial<VerifiedResult> & { details?: Record<string, unknown> }) => {
    const q = gamesQueries(db);
    const session = await q.insertSession({ userId, gameCode, seed: 1, settings: {} });
    const verified: VerifiedResult = {
      score: 0, level: 1, linesCleared: 0, difficulty: 1, durationSeconds: 60, details: {}, ...v,
    };
    const def = gameDefinitions[gameCode];
    const saved = await q.finishSessionWithResult(
      session.id,
      { ...verified, userId, sessionId: session.id, gameCode },
      def.extraStats,
      (totals) => satisfiedAchievements(getGameAchievements(gameCode), verified, totals),
      (tx, stored) => processor.applyResult(tx, userId, stored),
    );
    return saved!;
  };

  const xpRows = (userId: number) =>
    db.select().from(schema.xpTransactions).where(sql`${schema.xpTransactions.userId} = ${userId}`);

  it("grants XP for a game, recomputes the level and unlocks Arcade achievements once", async () => {
    const user = await createUser("a@x.co");
    const first = await play(user.id, "snake", { score: 150, durationSeconds: 90, details: { foodEaten: 15, maxLength: 18 } });
    const p1 = first.progression!;
    // 10 completion + 10 performance (150/15) = 20 game XP; First Apple (common 25); First Steps (common 25).
    expect(p1.breakdown.filter((l) => l.source !== "achievement").reduce((s, l) => s + l.amount, 0)).toBe(20);
    expect(p1.newAchievements.map((a) => a.key).sort()).toEqual(["arcade:first_steps", "snake:first_apple"]);
    expect(p1.xpEarned).toBe(70);
    expect(p1.progress.totalXp).toBe(70);
    expect(p1.progress.level).toBe(1);

    const second = await play(user.id, "snake", { score: 600, durationSeconds: 120, details: { foodEaten: 55, maxLength: 30 } });
    const p2 = second.progression!;
    expect(p2.newRecord).toBe(true);
    expect(p2.breakdown.find((l) => l.source === "record")?.amount).toBe(25);
    // High Score (snake ≥ 500) + New Record Arcade medals; Hungry Snake + Long Snake game medals.
    expect(p2.newAchievements.map((a) => a.key)).toEqual(expect.arrayContaining([
      "arcade:high_score", "arcade:new_record", "snake:hungry_snake", "snake:long_snake",
    ]));
    expect(p2.previousLevel).toBe(1);
    expect(p2.progress.level).toBeGreaterThanOrEqual(3);
    expect(p2.leveledUp).toBe(true);

    const [progress] = await db.select().from(schema.playerProgress).where(sql`user_id = ${user.id}`);
    expect(progress).toMatchObject({ totalGames: 2, totalWins: 0, totalLosses: 0, totalPlayTime: 210, currentLevel: p2.progress.level });
    expect(progress!.totalXp).toBe(p1.xpEarned + p2.xpEarned);

    const arcade = await db.select().from(schema.gameAchievements).where(sql`user_id = ${user.id} AND game_code = 'arcade' AND achievement_code = 'first_steps'`);
    expect(arcade).toHaveLength(1);
  });

  it("never rewards the same result or achievement twice", async () => {
    const user = await createUser("b@x.co");
    const saved = await play(user.id, "cube-lines", { score: 3000, linesCleared: 12, durationSeconds: 200 });
    const before = await xpRows(user.id);

    // Re-running the progression step for the same stored result (e.g. a retried job).
    const again = await db.transaction((tx) => processor.applyResult(tx, user.id, { result: saved.result, unlocked: saved.unlocked }));
    expect(again.xpEarned).toBe(0);
    expect(await xpRows(user.id)).toHaveLength(before.length);
    const [progress] = await db.select().from(schema.playerProgress).where(sql`user_id = ${user.id}`);
    expect(progress!.totalXp).toBe(saved.progression!.xpEarned);
  });

  it("serialises concurrent results of one player (no lost XP updates)", async () => {
    const user = await createUser("h@x.co");
    const results = await Promise.all(
      [100, 200, 300, 400].map((score) => play(user.id, "snake", { score, durationSeconds: 60 })),
    );
    const earned = results.reduce((s, r) => s + r.progression!.xpEarned, 0);
    const [progress] = await db.select().from(schema.playerProgress).where(sql`user_id = ${user.id}`);
    expect(progress).toMatchObject({ totalGames: 4, totalXp: earned });
    const ledger = await xpRows(user.id);
    expect(ledger.reduce((s, r) => s + r.amount, 0)).toBe(earned);
  });

  it("rejects a double submit of a real game without granting XP twice", async () => {
    const user = await createUser("c@x.co");
    const svc = gamesService(db);
    const session = await svc.startSession("c@x.co", "cube-lines", { startLevel: 1, autoLevel: true });
    const game = new CubeLinesGame({ seed: session.seed, startLevel: 1, autoLevel: true });
    let t = 0;
    while (!game.over) { t += 250; game.input("hard", t); }
    const s = game.stats();
    const body = {
      sessionId: session.sessionId, events: encodeEvents(game.events),
      claimed: { score: s.score, lines: s.lines, level: s.level, durationMs: s.durationMs },
    };
    const now = new Date(Date.now() + t + 1000);
    const saved = await svc.submitResult("c@x.co", "cube-lines", body, now);
    expect(saved.progression?.xpEarned).toBeGreaterThan(0);
    await expect(svc.submitResult("c@x.co", "cube-lines", body, now)).rejects.toMatchObject({ status: 409 });
    const [progress] = await db.select().from(schema.playerProgress).where(sql`user_id = ${user.id}`);
    expect(progress!.totalXp).toBe(saved.progression!.xpEarned);
  });

  it("keeps Minesweeper records per difficulty, by best time among wins", async () => {
    const user = await createUser("d@x.co");
    const win = (difficulty: number, ms: number) => ({ won: true, durationMs: ms, difficulty, mode: "classic", flagMistakes: 1 });
    expect((await play(user.id, "minesweeper", { score: 500, difficulty: 1, durationSeconds: 80, details: win(1, 80_000) })).progression!.newRecord).toBe(false);
    expect((await play(user.id, "minesweeper", { score: 100, difficulty: 1, durationSeconds: 30, details: { won: false, durationMs: 30_000, mode: "classic" } })).progression!.newRecord).toBe(false);
    expect((await play(user.id, "minesweeper", { score: 600, difficulty: 1, durationSeconds: 60, details: win(1, 60_000) })).progression!.newRecord).toBe(true);
    expect((await play(user.id, "minesweeper", { score: 900, difficulty: 1, durationSeconds: 70, details: win(1, 70_000) })).progression!.newRecord).toBe(false);
    // A different difficulty is a different record category.
    expect((await play(user.id, "minesweeper", { score: 900, difficulty: 3, durationSeconds: 200, details: win(3, 200_000) })).progression!.newRecord).toBe(false);

    const overview = await profileService(db).overview("d@x.co", "Europe/Kyiv");
    const records = overview.records.filter((r) => r.gameCode === "minesweeper");
    expect(records.map((r) => [r.difficulty, r.durationSeconds, r.attempts])).toEqual([[1, 60, 3], [3, 200, 1]]);
    expect(overview.stats).toMatchObject({ totalGames: 5, totalWins: 4, totalLosses: 1, winRate: 80, recordsSet: 1 });
    const ms = overview.games.find((g) => g.gameCode === "minesweeper")!;
    expect(ms).toMatchObject({ gamesPlayed: 5, wins: 4, losses: 1, recordsSet: 1 });
    expect(ms.extra.bestWinSeconds).toBe(60);
  });

  it("converts existing history into XP on the first profile visit (same rules, once)", async () => {
    const user = await createUser("e@x.co");
    // History stored before the progression system existed: plain rows, no XP.
    const insertOld = async (score: number, at: string) => {
      const [session] = await db.insert(schema.gameSessions).values({ userId: user.id, gameCode: "2048", seed: 1, settings: {}, status: "finished" }).returning();
      await db.insert(schema.gameResults).values({
        userId: user.id, sessionId: session!.id, gameCode: "2048", score, level: 3, difficulty: 3, durationSeconds: 300,
        details: { won: score > 2000, maxTile: score > 2000 ? 2048 : 256, mode: "classic" }, createdAt: new Date(at),
      });
    };
    await insertOld(1500, "2026-10-01T10:00:00Z");
    await insertOld(2500, "2026-10-02T10:00:00Z");
    await insertOld(1000, "2026-10-03T10:00:00Z");

    const svc = profileService(db);
    const overview = await svc.overview("e@x.co", "UTC");
    expect(overview.stats.totalGames).toBe(3);
    expect(overview.stats.recordsSet).toBe(1);
    expect(overview.progress.totalXp).toBeGreaterThan(0);
    expect(overview.xpTimeline[0]!.date).toBe("2026-10-01");
    expect(overview.records.find((r) => r.gameCode === "2048")).toMatchObject({ score: 2500, difficulty: 3, attempts: 2 });
    expect(overview.recentAchievements.map((a) => a.key)).toContain("arcade:first_victory");

    const xpBefore = (await xpRows(user.id)).length;
    await svc.overview("e@x.co", "UTC");
    await svc.achievements("e@x.co");
    expect(await xpRows(user.id)).toHaveLength(xpBefore);
  });

  it("shows an empty profile for a player without games and never mixes other players' data", async () => {
    const lonely = await createUser("f@x.co");
    const other = await createUser("g@x.co");
    await play(other.id, "memory", { score: 2000, difficulty: 1, details: { won: true, misses: 0, durationMs: 50_000, mode: "classic", matches: 6 } });

    const svc = profileService(db);
    const overview = await svc.overview("f@x.co", "UTC");
    expect(overview.player.userId).toBe(lonely.id);
    expect(overview.progress).toMatchObject({ level: 1, totalXp: 0, nextLevelXp: 100 });
    expect(overview.stats).toMatchObject({ totalGames: 0, winRate: null, achievementsUnlocked: 0 });
    expect(overview.games).toHaveLength(Object.keys(gameDefinitions).length);
    expect(overview.games.every((g) => g.gamesPlayed === 0)).toBe(true);
    expect(overview.records).toEqual([]);
    expect(overview.activity).toHaveLength(30);
    expect((await svc.activity("f@x.co", 1, 10)).total).toBe(0);

    const otherActivity = await svc.activity("g@x.co", 1, 10);
    expect(otherActivity.rows[0]).toMatchObject({ gameCode: "memory", outcome: "win", isRecord: false });
    expect(otherActivity.rows[0]!.xpEarned).toBeGreaterThan(0);
    const achievements = await svc.achievements("g@x.co");
    expect(achievements.achievements.find((a) => a.key === "arcade:perfect_game")?.status).toBe("unlocked");
    expect(achievements.achievements.find((a) => a.key === "arcade:regular_player")).toMatchObject({
      status: "in_progress", progress: { current: 1, target: 50 },
    });
  });
});
