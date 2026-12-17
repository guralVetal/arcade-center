/**
 * DotHunter (dot-hunter) statistics, leaderboard, achievements and profile outcome against a real
 * PostgreSQL (the aggregates and the `details.mode` filter are SQL).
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

suite("dot-hunter (PostgreSQL)", () => {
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
    const session = await q.insertSession({ userId, gameCode: "dot-hunter", seed: 1, settings: {} });
    const verified: VerifiedResult = { score: 0, level: 1, linesCleared: 0, difficulty: 2, durationSeconds: 60, ...v };
    const def = gameDefinitions["dot-hunter"];
    return (await q.finishSessionWithResult(
      session.id,
      { ...verified, userId, sessionId: session.id, gameCode: "dot-hunter" },
      def.extraStats,
      (totals) => satisfiedAchievements(getGameAchievements("dot-hunter"), verified, totals),
      (tx, stored) => processor.applyResult(tx, userId, stored),
    ))!;
  };

  const details = (o: Record<string, unknown>) => ({
    mode: "classic", levelReached: 1, levelsCompleted: 0, victory: false, livesLost: 3, livesRemaining: 0,
    dotsCollected: 0, powerPelletsCollected: 0, ghostsEaten: 0, bonusesCollected: 0, maxGhostCombo: 0,
    perfectLevels: 0, perfectCollections: 0, ...o,
  });

  it("aggregates statistics per difficulty and unlocks achievements once", async () => {
    const me = await createUser("runner@x.co", "Runner");
    const first = await play(me.id, { score: 4200, level: 2, details: details({ levelReached: 2, levelsCompleted: 1, dotsCollected: 260, ghostsEaten: 3, maxGhostCombo: 2, perfectLevels: 1 }) });
    const win = await play(me.id, {
      score: 160_000, level: 11, durationSeconds: 1500,
      details: details({ levelReached: 11, levelsCompleted: 10, victory: true, livesLost: 0, livesRemaining: 3, dotsCollected: 2600, ghostsEaten: 40, maxGhostCombo: 4, perfectLevels: 10, perfectCollections: 2 }),
    });
    const hard = await play(me.id, { score: 9000, level: 3, difficulty: 3, details: details({ levelReached: 3, levelsCompleted: 2, dotsCollected: 500, ghostsEaten: 60 }) });

    const svc = gamesService(db);
    const all = await svc.myStatistics("runner@x.co", "dot-hunter");
    expect(all).toMatchObject({ gamesPlayed: 3, bestScore: 160_000 });
    expect(all.extra).toMatchObject({
      dotsCollected: 3360, ghostsEaten: 103, maxLevel: 11, maxLevelsCompleted: 10, maxGhostCombo: 4, victories: 1,
      perfectLevels: 11, perfectCollections: 2,
    });
    const hardOnly = await svc.myStatistics("runner@x.co", "dot-hunter", { difficulty: 3 });
    expect(hardOnly).toMatchObject({ gamesPlayed: 1, bestScore: 9000 });

    const codesOf = (r: typeof first) => r.unlocked.map((u) => u.achievementCode).sort();
    expect(codesOf(first)).toEqual(["dot_collector", "first_bite", "survivor"]);
    expect(codesOf(win)).toEqual(["combo_master", "dot_master", "ghost_hunter", "maze_champion", "maze_runner", "perfect_collector"]);
    expect(codesOf(hard)).toEqual(["ghost_destroyer"]);
    expect(win.progression?.xpEarned).toBeGreaterThan(0);

    // Profile outcome: ten cleared levels are a win, anything less a loss.
    const outcomes = (await db.execute(sql`
      SELECT ${schema.gameResults.score} AS score, ${wonSql()} AS won, ${lostSql()} AS lost
      FROM ${schema.gameResults} WHERE ${schema.gameResults.gameCode} = 'dot-hunter' ORDER BY ${schema.gameResults.score}
    `)).rows;
    expect(outcomes).toEqual([
      { score: 4200, won: false, lost: true },
      { score: 9000, won: false, lost: true },
      { score: 160_000, won: true, lost: false },
    ]);
  });

  it("ranks per difficulty with levels and ghosts as extra columns", async () => {
    const a = await createUser("a@x.co", "Ann");
    const b = await createUser("b@x.co", "Bob");
    await play(a.id, { score: 30_000, details: details({ levelReached: 5, levelsCompleted: 4, ghostsEaten: 12, maxGhostCombo: 3 }) });
    await play(b.id, { score: 50_000, difficulty: 3, details: details({ levelReached: 7, levelsCompleted: 6, ghostsEaten: 20 }) });
    await play(b.id, { score: 10_000, details: details({ levelReached: 2, levelsCompleted: 1 }) });

    const svc = gamesService(db);
    const normal = await svc.leaderboard("a@x.co", "dot-hunter", 10, { difficulty: 2 });
    expect(normal.entries.map((e) => [e.displayName, e.bestScore])).toEqual([["Ann", 30_000], ["Bob", 10_000]]);
    expect(normal.entries[0]!.extra).toMatchObject({ maxLevel: 5, maxLevelsCompleted: 4, ghostsEaten: 12, maxGhostCombo: 3 });
    const overall = await svc.leaderboard("a@x.co", "dot-hunter", 10, {});
    expect(overall.entries.map((e) => e.displayName)).toEqual(["Bob", "Ann"]);
  });
});
