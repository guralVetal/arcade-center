/**
 * Tennis Breakout statistics, leaderboard, achievements and profile outcome against a real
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

suite("tennis breakout (PostgreSQL)", () => {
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
    const session = await q.insertSession({ userId, gameCode: "tennis-breakout", seed: 1, settings: {} });
    const verified: VerifiedResult = { score: 0, level: 1, linesCleared: 0, difficulty: 2, durationSeconds: 60, ...v };
    const def = gameDefinitions["tennis-breakout"];
    return (await q.finishSessionWithResult(
      session.id,
      { ...verified, userId, sessionId: session.id, gameCode: "tennis-breakout" },
      def.extraStats,
      (totals) => satisfiedAchievements(getGameAchievements("tennis-breakout"), verified, totals),
      (tx, stored) => processor.applyResult(tx, userId, stored),
    ))!;
  };

  const details = (o: Record<string, unknown>) => ({
    mode: "classic", levelReached: 1, levelsCompleted: 0, victory: false, bricksDestroyed: 0, perfectLevels: 0,
    livesLost: 3, livesRemaining: 0, bonusesCollected: 0, maxCombo: 1, fastestLevelMs: 0, explosions: 0, ...o,
  });

  it("aggregates statistics, filters by mode and unlocks achievements once", async () => {
    const me = await createUser("ace@x.co", "Ace");
    const first = await play(me.id, { score: 9000, level: 4, details: details({ levelReached: 4, levelsCompleted: 3, bricksDestroyed: 80, perfectLevels: 1, maxCombo: 3, fastestLevelMs: 41_000 }) });
    const win = await play(me.id, {
      score: 70_000, level: 10, durationSeconds: 900,
      details: details({ levelReached: 10, levelsCompleted: 10, victory: true, livesLost: 0, livesRemaining: 3, bricksDestroyed: 520, maxCombo: 5, fastestLevelMs: 28_000 }),
    });
    const endless = await play(me.id, { score: 120_000, level: 14, difficulty: 3, details: details({ mode: "endless", levelReached: 14, levelsCompleted: 13, bricksDestroyed: 700, fastestLevelMs: 0 }) });

    const svc = gamesService(db);
    const all = await svc.myStatistics("ace@x.co", "tennis-breakout");
    expect(all).toMatchObject({ gamesPlayed: 3, bestScore: 120_000 });
    expect(all.extra).toMatchObject({
      bricksDestroyed: 1300, maxLevel: 14, victories: 1, maxLevelsCompleted: 13, maxCombo: 5,
      fastestLevelMs: 28_000, bestEndlessScore: 120_000, perfectLevels: 1,
    });
    const classic = await svc.myStatistics("ace@x.co", "tennis-breakout", { mode: "classic" });
    expect(classic).toMatchObject({ gamesPlayed: 2, bestScore: 70_000 });
    const hard = await svc.myStatistics("ace@x.co", "tennis-breakout", { difficulty: 3 });
    expect(hard).toMatchObject({ gamesPlayed: 1, bestScore: 120_000 });

    const codesOf = (r: typeof first) => r.unlocked.map((u) => u.achievementCode).sort();
    expect(codesOf(first)).toEqual(["first_rally", "perfect_level"]);
    expect(codesOf(win)).toEqual(["brick_breaker", "combo_master", "speed_player", "tennis_champion"]);
    expect(codesOf(endless)).toEqual(["brick_destroyer", "unstoppable"]);
    expect(win.progression?.xpEarned).toBeGreaterThan(0);

    // Profile outcome: the Classic win is a win, the lost Classic game a loss, Endless neither.
    const outcomes = (await db.execute(sql`
      SELECT ${schema.gameResults.score} AS score, ${wonSql()} AS won, ${lostSql()} AS lost
      FROM ${schema.gameResults} WHERE ${schema.gameResults.gameCode} = 'tennis-breakout' ORDER BY ${schema.gameResults.score}
    `)).rows;
    expect(outcomes).toEqual([
      { score: 9000, won: false, lost: true },
      { score: 70_000, won: true, lost: false },
      { score: 120_000, won: false, lost: false },
    ]);
  });

  it("ranks Classic and Endless separately with the game-specific columns", async () => {
    const a = await createUser("a@x.co", "Ann");
    const b = await createUser("b@x.co", "Bob");
    await play(a.id, { score: 30_000, details: details({ levelReached: 7, bricksDestroyed: 300, maxCombo: 4 }) });
    await play(b.id, { score: 90_000, details: details({ mode: "endless", levelReached: 12, bricksDestroyed: 600 }) });
    await play(b.id, { score: 10_000, details: details({ levelReached: 3, bricksDestroyed: 90 }) });

    const svc = gamesService(db);
    const classic = await svc.leaderboard("a@x.co", "tennis-breakout", 10, { mode: "classic" });
    expect(classic.entries.map((e) => [e.displayName, e.bestScore])).toEqual([["Ann", 30_000], ["Bob", 10_000]]);
    expect(classic.entries[0]!.extra).toMatchObject({ maxLevel: 7, bricksDestroyed: 300, maxCombo: 4, victories: 0 });
    const endless = await svc.leaderboard("a@x.co", "tennis-breakout", 10, { mode: "endless" });
    expect(endless.entries.map((e) => e.displayName)).toEqual(["Bob"]);
  });
});
