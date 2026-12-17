/**
 * Pinball statistics, leaderboards (per table, per mode, by combo / missions), achievements and
 * profile outcome against a real PostgreSQL (the aggregates and filters are SQL).
 * Runs only when TEST_DATABASE_URL points at a disposable, migrated database, e.g.
 *   TEST_DATABASE_URL=postgres://postgres:pw@localhost:5435/mma_profile_test pnpm --filter @app/backend test
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createDb, schema, type Db } from "@pkg/db";
import { gamesQueries } from "./queries.js";
import { gameDefinitions, getGameAchievements, type VerifiedResult } from "./registry.js";
import { gamesService, satisfiedAchievements } from "./service.js";
import { progressionProcessor } from "../profile/processor.js";
import { lostSql, wonSql } from "../profile/progression-sql.js";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("pinball (PostgreSQL)", () => {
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
    const session = await q.insertSession({ userId, gameCode: "pinball", seed: 1, settings: {} });
    const verified: VerifiedResult = { score: 0, level: 1, linesCleared: 0, difficulty: 1, durationSeconds: 120, ...v };
    const def = gameDefinitions.pinball;
    return (await q.finishSessionWithResult(
      session.id,
      { ...verified, userId, sessionId: session.id, gameCode: "pinball" },
      def.extraStats,
      (totals) => satisfiedAchievements(getGameAchievements("pinball"), verified, totals),
      (tx, stored) => processor.applyResult(tx, userId, stored),
    ))!;
  };

  const details = (o: Record<string, unknown>) => ({
    mode: "classic", table: 1, victory: false, ballsPlayed: 3, ballsLost: 3, bumpersHit: 0, targetsHit: 0, rampsCompleted: 0,
    missionsCompleted: 0, maxCombo: 1, maxComboChain: 0, extraBalls: 0, survivorScore: 0, perfectTable: false, explosions: 0,
    durationMs: 120_000, ...o,
  });

  it("aggregates statistics per table and mode and unlocks achievements once", async () => {
    const me = await createUser("flip@x.co", "Flip");
    const first = await play(me.id, {
      score: 42_000, details: details({ bumpersHit: 60, targetsHit: 20, rampsCompleted: 4, missionsCompleted: 1, maxCombo: 3, maxComboChain: 6, survivorScore: 30_000 }),
    });
    const second = await play(me.id, {
      score: 260_000, level: 2, details: details({
        bumpersHit: 70, targetsHit: 35, rampsCompleted: 7, missionsCompleted: 6, maxCombo: 5, maxComboChain: 22, extraBalls: 2,
        survivorScore: 120_000, perfectTable: true,
      }),
    });
    const mission = await play(me.id, {
      score: 90_000, difficulty: 2, details: details({ mode: "mission", table: 2, victory: true, ballsLost: 1, missionsCompleted: 6, extraBalls: 3 }),
    });

    const svc = gamesService(db);
    const all = await svc.myStatistics("flip@x.co", "pinball");
    expect(all).toMatchObject({ gamesPlayed: 3, bestScore: 260_000 });
    expect(all.extra).toMatchObject({
      bumpersHit: 130, targetsHit: 55, rampsCompleted: 11, missionsCompleted: 13, maxCombo: 5, maxComboChain: 22,
      extraBalls: 5, maxSurvivorScore: 120_000, victories: 1, perfectTables: 1, bestClassicScore: 260_000, bestMissionScore: 90_000,
    });
    // Best result per table.
    expect(all.byDifficulty.map((d) => [d.difficulty, d.bestScore])).toEqual([[1, 260_000], [2, 90_000]]);
    const classic = await svc.myStatistics("flip@x.co", "pinball", { mode: "classic" });
    expect(classic).toMatchObject({ gamesPlayed: 2 });

    const codesOf = (r: typeof first) => r.unlocked.map((u) => u.achievementCode).sort();
    expect(codesOf(first)).toEqual(["combo_starter", "first_ball", "mission_complete"]);
    expect(codesOf(second)).toEqual([
      "bumper_beginner", "combo_master", "perfect_table", "pinball_champion", "pinball_survivor", "ramp_rider", "target_hunter",
    ]);
    expect(codesOf(mission)).toEqual(["extra_ball_master"]);

    // Only Mission Mode has an outcome.
    const outcomes = (await db.execute(sql`
      SELECT ${schema.gameResults.score} AS score, ${wonSql()} AS won, ${lostSql()} AS lost
      FROM ${schema.gameResults} WHERE ${schema.gameResults.gameCode} = 'pinball' ORDER BY ${schema.gameResults.score}
    `)).rows;
    expect(outcomes).toEqual([
      { score: 42_000, won: false, lost: false },
      { score: 90_000, won: true, lost: false },
      { score: 260_000, won: false, lost: false },
    ]);
  });

  it("ranks per table and mode, and by best combo or missions on request", async () => {
    const a = await createUser("a@x.co", "Ann");
    const b = await createUser("b@x.co", "Bob");
    await play(a.id, { score: 150_000, details: details({ maxComboChain: 9, missionsCompleted: 2 }) });
    await play(b.id, { score: 80_000, details: details({ maxComboChain: 31, missionsCompleted: 5 }) });
    await play(b.id, { score: 500_000, difficulty: 3, details: details({ table: 3, maxComboChain: 40 }) });
    await play(a.id, { score: 70_000, details: details({ mode: "timeAttack", maxComboChain: 12 }) });

    const svc = gamesService(db);
    const byScore = await svc.leaderboard("a@x.co", "pinball", 10, { difficulty: 1, mode: "classic" });
    expect(byScore.entries.map((e) => [e.displayName, e.bestScore])).toEqual([["Ann", 150_000], ["Bob", 80_000]]);
    const byCombo = await svc.leaderboard("a@x.co", "pinball", 10, { difficulty: 1, mode: "classic", rankBy: "maxComboChain" });
    expect(byCombo.entries.map((e) => [e.displayName, e.extra.maxComboChain])).toEqual([["Bob", 31], ["Ann", 9]]);
    const byMissions = await svc.leaderboard("a@x.co", "pinball", 10, { difficulty: 1, mode: "classic", rankBy: "missionsCompleted" });
    expect(byMissions.entries[0]).toMatchObject({ displayName: "Bob", rank: 1 });
    const me = await svc.leaderboardMe("a@x.co", "pinball", { difficulty: 1, mode: "classic", rankBy: "maxComboChain" });
    expect(me.entry).toMatchObject({ rank: 2 });
    const timeAttack = await svc.leaderboard("a@x.co", "pinball", 10, { difficulty: 1, mode: "timeAttack" });
    expect(timeAttack.entries.map((e) => e.displayName)).toEqual(["Ann"]);
    const wildWest = await svc.leaderboard("a@x.co", "pinball", 10, { difficulty: 3, mode: "classic" });
    expect(wildWest.entries.map((e) => e.displayName)).toEqual(["Bob"]);
  });

  it("reads the player's level for table unlocking", async () => {
    const u = await createUser("lvl@x.co", "Lvl");
    const q = gamesQueries(db);
    expect(await q.playerLevel(u.id)).toBe(1);
    await play(u.id, { score: 100_000, details: details({ bumpersHit: 200 }) });
    expect(await q.playerLevel(u.id)).toBeGreaterThanOrEqual(1);
  });
});
