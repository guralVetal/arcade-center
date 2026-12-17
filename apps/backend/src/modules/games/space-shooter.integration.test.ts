/**
 * Space Shooter statistics, leaderboard and achievements against a real PostgreSQL (the
 * aggregates — `bit_or`, `mode() within group`, the `details.mode` filter — are SQL).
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

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("space shooter (PostgreSQL)", () => {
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
    const session = await q.insertSession({ userId, gameCode: "space-shooter", seed: 1, settings: {} });
    const verified: VerifiedResult = { score: 0, level: 1, linesCleared: 0, difficulty: 1, durationSeconds: 60, ...v };
    const def = gameDefinitions["space-shooter"];
    return (await q.finishSessionWithResult(
      session.id,
      { ...verified, userId, sessionId: session.id, gameCode: "space-shooter" },
      def.extraStats,
      (totals) => satisfiedAchievements(getGameAchievements("space-shooter"), verified, totals),
      (tx, stored) => processor.applyResult(tx, userId, stored),
    ))!;
  };

  const details = (o: Record<string, unknown>) => ({
    mode: "classic", maxWave: 1, asteroidsDestroyed: 0, enemiesDestroyed: 0, aliensDestroyed: 0, bossesDefeated: 0,
    maxCombo: 1, perfectWaves: 0, bonusesCollected: 0, damageTaken: 0, livesLost: 3, weaponsMask: 1, favoriteWeapon: 0, ...o,
  });

  it("aggregates statistics (weapons union, favourite weapon, boss games) and filters by mode", async () => {
    const me = await createUser("pilot@x.co", "Pilot");
    const first = await play(me.id, { score: 5000, difficulty: 2, durationSeconds: 300, details: details({ maxWave: 6, enemiesDestroyed: 40, asteroidsDestroyed: 70, bossesDefeated: 1, weaponsMask: 0b0000101, favoriteWeapon: 2 }) });
    const second = await play(me.id, { score: 3000, difficulty: 2, durationSeconds: 200, details: details({ maxWave: 4, enemiesDestroyed: 20, asteroidsDestroyed: 40, weaponsMask: 0b1110001, favoriteWeapon: 2 }) });
    const surv = await play(me.id, { score: 9000, difficulty: 3, durationSeconds: 600, details: details({ mode: "survival", maxWave: 11, enemiesDestroyed: 70, aliensDestroyed: 100, asteroidsDestroyed: 10, maxCombo: 5, favoriteWeapon: 6 }) });

    const svc = gamesService(db);
    const all = await svc.myStatistics("pilot@x.co", "space-shooter");
    expect(all).toMatchObject({ gamesPlayed: 3, bestScore: 9000 });
    expect(all.extra).toMatchObject({
      maxWave: 11, enemiesDestroyed: 130, asteroidsDestroyed: 120, aliensDestroyed: 100, bossesDefeated: 1, bossGames: 1,
      weaponsMask: 0b1110101, favoriteWeapon: 2, longestSeconds: 600, maxCombo: 5,
    });
    const classic = await svc.myStatistics("pilot@x.co", "space-shooter", { mode: "classic" });
    expect(classic).toMatchObject({ gamesPlayed: 2, bestScore: 5000 });
    expect(classic.byDifficulty.map((d) => d.difficulty)).toEqual([2]);
    const history = await svc.myResults("pilot@x.co", "space-shooter", 1, 10, { mode: "survival" });
    expect(history.rows.map((r) => r.score)).toEqual([9000]);

    // Achievements unlock once, from each stored result + the lifetime totals at that point.
    const codesOf = (r: typeof first) => r.unlocked.map((u) => u.achievementCode).sort();
    expect(codesOf(first)).toEqual(["boss_slayer", "first_kill"]);
    expect(codesOf(second)).toEqual(["asteroid_hunter"]); // 70 + 40 asteroids
    expect(codesOf(surv)).toEqual(["alien_hunter", "combo_master", "survival_expert"]);
    expect(surv.progression?.xpEarned).toBeGreaterThan(0);
  });

  it("ranks each mode separately with the game-specific columns", async () => {
    const a = await createUser("a@x.co", "Ann");
    const b = await createUser("b@x.co", "Bob");
    await play(a.id, { score: 8000, details: details({ maxWave: 7, enemiesDestroyed: 50, bossesDefeated: 1 }) });
    await play(b.id, { score: 12000, details: details({ mode: "survival", maxWave: 9, enemiesDestroyed: 80 }) });
    await play(b.id, { score: 4000, details: details({ maxWave: 3, enemiesDestroyed: 10 }) });

    const svc = gamesService(db);
    const classic = await svc.leaderboard("a@x.co", "space-shooter", 10, { mode: "classic" });
    expect(classic.entries.map((e) => [e.displayName, e.bestScore])).toEqual([["Ann", 8000], ["Bob", 4000]]);
    expect(classic.entries[0]!.extra).toMatchObject({ maxWave: 7, enemiesDestroyed: 50, bossesDefeated: 1, longestSeconds: 60 });
    const survival = await svc.leaderboard("a@x.co", "space-shooter", 10, { mode: "survival" });
    expect(survival.entries.map((e) => e.displayName)).toEqual(["Bob"]);
    const me = await svc.leaderboardMe("b@x.co", "space-shooter", { mode: "classic" });
    expect(me).toMatchObject({ totalPlayers: 2, entry: { rank: 2, bestScore: 4000 } });
  });
});
