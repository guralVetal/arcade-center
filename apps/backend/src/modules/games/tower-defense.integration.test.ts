/**
 * Tower Defense statistics, leaderboards (per mode / difficulty, Endless by highest wave),
 * achievements, XP and the profile outcome against a real PostgreSQL (the aggregates are SQL).
 * Runs only when TEST_DATABASE_URL points at a disposable, migrated database, e.g.
 *   TEST_DATABASE_URL=postgres://postgres:pw@localhost:5435/mma_profile_test pnpm --filter @app/backend test
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createDb, schema, type Db } from "@pkg/db";
import { playTowerDefense, tdEventCodec } from "@pkg/shared";
import { gamesQueries } from "./queries.js";
import { gameDefinitions, getGameAchievements, type VerifiedResult } from "./registry.js";
import { gamesService, satisfiedAchievements } from "./service.js";
import { progressionProcessor } from "../profile/processor.js";
import { lostSql, wonSql } from "../profile/progression-sql.js";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("tower defense (PostgreSQL)", () => {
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

  const createUser = async (email: string, firstname: string) => {
    const [row] = await db.insert(schema.users).values({ email, firstname, registeredat: new Date("2026-01-01T00:00:00Z") }).returning();
    return row!;
  };

  /** Stores a result through the real transaction (replay verification is covered elsewhere). */
  const play = async (userId: number, v: Partial<VerifiedResult> & { details: Record<string, unknown> }) => {
    const q = gamesQueries(db);
    const session = await q.insertSession({ userId, gameCode: "tower-defense", seed: 1, settings: {} });
    const verified: VerifiedResult = { score: 0, level: 1, linesCleared: 0, difficulty: 2, durationSeconds: 600, ...v };
    const def = gameDefinitions["tower-defense"];
    return (await q.finishSessionWithResult(
      session.id,
      { ...verified, userId, sessionId: session.id, gameCode: "tower-defense" },
      def.extraStats,
      (totals) => satisfiedAchievements(getGameAchievements("tower-defense"), verified, totals),
      (tx, stored) => processor.applyResult(tx, userId, stored),
    ))!;
  };

  const details = (o: Record<string, unknown>) => ({
    mode: "classic", difficultyCode: "normal", mapId: "green-valley", challengeId: null, victory: false, endReason: "lives",
    wavesCompleted: 5, maxWave: 6, enemiesKilled: 60, bossesKilled: 0, enemiesEscaped: 20, towersBuilt: 4, towersUpgraded: 2,
    towersSold: 0, goldEarned: 900, goldSpent: 800, maxPerfectStreak: 3, challengeCompleted: false, abilitiesUsed: 0, ...o,
  });

  it("aggregates statistics, grants XP and achievements once, and records the outcome", async () => {
    const me = await createUser("td@x.co", "Tess");
    const first = await play(me.id, { score: 8_000, level: 5, details: details({}) });
    const second = await play(me.id, {
      score: 72_000, level: 30, details: details({
        victory: true, endReason: "victory", wavesCompleted: 30, maxWave: 30, enemiesKilled: 900, bossesKilled: 5,
        enemiesEscaped: 3, towersBuilt: 20, towersUpgraded: 30, maxPerfectStreak: 12,
      }),
    });
    const endless = await play(me.id, {
      score: 40_000, level: 18, difficulty: 1, details: details({ mode: "endless", difficultyCode: "easy", wavesCompleted: 18, enemiesKilled: 400, bossesKilled: 3 }),
    });

    const svc = gamesService(db);
    const all = await svc.myStatistics("td@x.co", "tower-defense");
    expect(all).toMatchObject({ gamesPlayed: 3, bestScore: 72_000 });
    expect(all.extra).toMatchObject({
      wavesCompleted: 53, maxWave: 30, enemiesKilled: 1360, bossesKilled: 8, towersBuilt: 28, towersUpgraded: 34,
      victories: 1, maxPerfectStreak: 12, bestClassicScore: 72_000, bestEndlessScore: 40_000, maxEndlessWave: 18, averageWaves: 18,
    });
    expect(all.byDifficulty.map((d) => [d.difficulty, d.bestScore])).toEqual([[1, 40_000], [2, 72_000]]);

    const codesOf = (r: typeof first) => r.unlocked.map((u) => u.achievementCode).sort();
    expect(codesOf(first)).toEqual(["first_defense"]);
    expect(codesOf(second)).toEqual(["boss_hunter", "defender", "engineer", "first_blood", "perfect_defense", "survivor", "tower_builder"]);
    expect(codesOf(endless)).toEqual([]); // nothing is awarded twice; 18 endless waves < 50

    // XP went through the shared progression (with a win bonus for the Classic victory).
    expect(second.progression?.xpEarned).toBeGreaterThan(first.progression!.xpEarned);
    const xpRows = await db.execute(sql`SELECT count(*)::int AS n FROM xp_transactions`);
    expect(Number(xpRows.rows[0]!.n)).toBeGreaterThan(3);

    // Endless has no win/loss outcome; Classic does.
    const outcomes = (await db.execute(sql`
      SELECT ${schema.gameResults.score} AS score, ${wonSql()} AS won, ${lostSql()} AS lost
      FROM ${schema.gameResults} WHERE ${schema.gameResults.gameCode} = 'tower-defense' ORDER BY ${schema.gameResults.score}
    `)).rows;
    expect(outcomes).toEqual([
      { score: 8_000, won: false, lost: true },
      { score: 40_000, won: false, lost: false },
      { score: 72_000, won: true, lost: false },
    ]);
  });

  it("ranks Classic by score (ties: fewer escaped), Endless by highest wave, and per difficulty", async () => {
    const a = await createUser("a@x.co", "Ann");
    const b = await createUser("b@x.co", "Bob");
    const c = await createUser("c@x.co", "Cid");
    await play(a.id, { score: 50_000, details: details({ enemiesEscaped: 4 }) });
    await play(b.id, { score: 50_000, details: details({ enemiesEscaped: 1 }) });
    await play(c.id, { score: 20_000, difficulty: 3, details: details({ difficultyCode: "hard" }) });
    await play(a.id, { score: 30_000, details: details({ mode: "endless", wavesCompleted: 41 }) });
    await play(b.id, { score: 90_000, details: details({ mode: "endless", wavesCompleted: 35 }) });

    const svc = gamesService(db);
    const classic = await svc.leaderboard("a@x.co", "tower-defense", 10, { mode: "classic" });
    expect(classic.entries.map((e) => [e.displayName, e.rank])).toEqual([["Bob", 1], ["Ann", 2], ["Cid", 3]]);
    const hard = await svc.leaderboard("a@x.co", "tower-defense", 10, { mode: "classic", difficulty: 3 });
    expect(hard.entries.map((e) => e.displayName)).toEqual(["Cid"]);
    const byWave = await svc.leaderboard("a@x.co", "tower-defense", 10, { mode: "endless", rankBy: "maxWave" });
    expect(byWave.entries.map((e) => [e.displayName, e.extra.maxWave])).toEqual([["Ann", 41], ["Bob", 35]]);
    const byScore = await svc.leaderboard("a@x.co", "tower-defense", 10, { mode: "endless" });
    expect(byScore.entries[0]).toMatchObject({ displayName: "Bob" });
    const me = await svc.leaderboardMe("a@x.co", "tower-defense", { mode: "endless", rankBy: "maxWave" });
    expect(me.entry).toMatchObject({ rank: 1 });
  });

  it("verifies, stores and refuses to store the same real game twice", async () => {
    await createUser("real@x.co", "Real");
    const svc = gamesService(db);
    const session = await svc.startSession("real@x.co", "tower-defense", { difficulty: "easy" });
    const game = playTowerDefense({ seed: session.seed, mode: "classic", difficulty: "easy", mapId: "green-valley" }, { speed: 3, maxWaves: 3 });
    const s = game.stats();
    const payload = {
      sessionId: session.sessionId,
      events: tdEventCodec.encode(game.events),
      claimed: {
        score: s.score, level: s.level, durationMs: s.durationMs, victory: s.victory, wavesCompleted: s.wavesCompleted, maxWave: s.maxWave,
        enemiesKilled: s.enemiesKilled, bossesKilled: s.bossesKilled, enemiesEscaped: s.enemiesEscaped, towersBuilt: s.towersBuilt,
        towersUpgraded: s.towersUpgraded, towersSold: s.towersSold, goldEarned: s.goldEarned, goldSpent: s.goldSpent,
        baseHealthRemaining: s.baseHealthRemaining,
      },
    };
    const endedAt = new Date(new Date(session.startedAt).getTime() + s.durationMs + 2000);
    const saved = await svc.submitResult("real@x.co", "tower-defense", payload, endedAt);
    expect(saved.result).toMatchObject({ score: s.score, difficulty: 1 });
    expect(saved.newAchievements.map((a) => a.code)).toContain("first_defense");
    await expect(svc.submitResult("real@x.co", "tower-defense", payload, endedAt)).rejects.toThrow(/already submitted/);
    const results = await db.execute(sql`SELECT count(*)::int AS n FROM game_results WHERE game_code = 'tower-defense'`);
    expect(Number(results.rows[0]!.n)).toBe(1);
  });
});
