/**
 * Simon Says statistics, leaderboards, achievements and profile outcome against a real
 * PostgreSQL (the aggregates and the `details.mode` / difficulty filters are SQL).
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

suite("simon says (PostgreSQL)", () => {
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
    const session = await q.insertSession({ userId, gameCode: "simon-says", seed: 1, settings: {} });
    const verified: VerifiedResult = { score: 0, level: 1, linesCleared: 0, difficulty: 1, durationSeconds: 60, ...v };
    const def = gameDefinitions["simon-says"];
    return (await q.finishSessionWithResult(
      session.id,
      { ...verified, userId, sessionId: session.id, gameCode: "simon-says" },
      def.extraStats,
      (totals) => satisfiedAchievements(getGameAchievements("simon-says"), verified, totals),
      (tx, stored) => processor.applyResult(tx, userId, stored),
    ))!;
  };

  const details = (o: Record<string, unknown>) => ({
    mode: "classic", buttons: 4, victory: false, roundsCompleted: 0, maxSequence: 0, mistakes: 1, maxCombo: 0,
    correctPresses: 0, avgReactionMs: 0, fastestReactionMs: 0, ...o,
  });

  it("aggregates statistics, filters by mode and difficulty, and unlocks each medal once", async () => {
    const me = await createUser("sim@x.co", "Sim");
    const first = await play(me.id, {
      score: 700, level: 6,
      details: details({ roundsCompleted: 5, maxSequence: 5, maxCombo: 5, correctPresses: 15, avgReactionMs: 600, fastestReactionMs: 320 }),
    });
    const win = await play(me.id, {
      score: 26_000, level: 13, difficulty: 3, durationSeconds: 180,
      details: details({ victory: true, roundsCompleted: 12, maxSequence: 12, maxCombo: 12, correctPresses: 78, avgReactionMs: 400, fastestReactionMs: 210 }),
    });
    const attack = await play(me.id, {
      score: 8_500, level: 9, difficulty: 5,
      details: details({ mode: "timeAttack", buttons: 6, roundsCompleted: 8, maxSequence: 8, maxCombo: 4, mistakes: 3, correctPresses: 40, avgReactionMs: 500, fastestReactionMs: 250 }),
    });
    const blank = await play(me.id, { score: 0, level: 1, durationSeconds: 4, details: details({}) });

    const svc = gamesService(db);
    const all = await svc.myStatistics("sim@x.co", "simon-says");
    expect(all).toMatchObject({ gamesPlayed: 4, bestScore: 26_000, maxLevel: 13 });
    expect(all.extra).toMatchObject({
      roundsCompleted: 25, maxRounds: 12, maxSequence: 12, maxCombo: 12, correctPresses: 133, mistakes: 6,
      avgReactionMs: 500, fastestReactionMs: 210, victories: 1, bestClassicScore: 26_000, bestTimeAttackScore: 8_500,
    });
    expect(all.byDifficulty.map((d) => [d.difficulty, d.bestScore])).toEqual([[1, 700], [3, 26_000], [5, 8_500]]);
    expect(await svc.myStatistics("sim@x.co", "simon-says", { mode: "timeAttack" })).toMatchObject({ gamesPlayed: 1, bestScore: 8_500 });
    expect(await svc.myStatistics("sim@x.co", "simon-says", { mode: "classic", difficulty: 3 })).toMatchObject({ gamesPlayed: 1, bestScore: 26_000 });

    const codesOf = (r: typeof first) => r.unlocked.map((u) => u.achievementCode).sort();
    expect(codesOf(first)).toEqual(["first_sequence", "memory_starter"]);
    expect(codesOf(win)).toEqual(["memory_master", "perfect_memory", "simon_champion", "speed_demon"]);
    expect(codesOf(attack)).toEqual(["six_colors", "time_attack_hero"]);
    // Nothing is granted twice, and an empty game unlocks nothing new.
    expect(codesOf(blank)).toEqual([]);
    expect(win.progression?.xpEarned).toBeGreaterThan(first.progression?.xpEarned ?? 0);
    expect(blank.progression?.xpEarned ?? 0).toBe(0);

    const list = await svc.myAchievements("sim@x.co", "simon-says");
    expect(list).toMatchObject({ total: 11, unlockedCount: 8 });

    // Profile outcome: ten completed rounds are a win, everything else a loss.
    const outcomes = (await db.execute(sql`
      SELECT ${schema.gameResults.score} AS score, ${wonSql()} AS won, ${lostSql()} AS lost
      FROM ${schema.gameResults} WHERE ${schema.gameResults.gameCode} = 'simon-says' ORDER BY ${schema.gameResults.score}
    `)).rows;
    expect(outcomes).toEqual([
      { score: 0, won: false, lost: true },
      { score: 700, won: false, lost: true },
      { score: 8_500, won: false, lost: true },
      { score: 26_000, won: true, lost: false },
    ]);
  });

  it("ranks every mode and difficulty separately, with the sequence-length column", async () => {
    const a = await createUser("a@x.co", "Ann");
    const b = await createUser("b@x.co", "Bob");
    await play(a.id, { score: 3_000, level: 9, difficulty: 3, details: details({ roundsCompleted: 8, maxSequence: 8, maxCombo: 8, fastestReactionMs: 300 }) });
    await play(a.id, { score: 900, level: 5, difficulty: 1, details: details({ roundsCompleted: 4, maxSequence: 4, maxCombo: 4, fastestReactionMs: 280 }) });
    await play(b.id, { score: 5_000, level: 8, difficulty: 3, details: details({ mode: "timeAttack", roundsCompleted: 7, maxSequence: 7, maxCombo: 3 }) });
    await play(b.id, { score: 1_200, level: 6, difficulty: 3, details: details({ roundsCompleted: 5, maxSequence: 5, maxCombo: 5, fastestReactionMs: 350 }) });

    const svc = gamesService(db);
    const classic = await svc.leaderboard("a@x.co", "simon-says", 10, { mode: "classic" });
    expect(classic.entries.map((e) => [e.displayName, e.bestScore, e.isMe])).toEqual([["Ann", 3_000, true], ["Bob", 1_200, false]]);
    expect(classic.entries[0]!.extra).toEqual({ maxSequence: 8, maxRounds: 8, maxCombo: 8, fastestReactionMs: 280 });
    const attack = await svc.leaderboard("a@x.co", "simon-says", 10, { mode: "timeAttack" });
    expect(attack.entries.map((e) => [e.displayName, e.bestScore])).toEqual([["Bob", 5_000]]);
    const beginner = await svc.leaderboard("a@x.co", "simon-says", 10, { mode: "classic", difficulty: 1 });
    expect(beginner.entries.map((e) => [e.displayName, e.bestScore])).toEqual([["Ann", 900]]);
    const me = await svc.leaderboardMe("b@x.co", "simon-says", { mode: "classic", difficulty: 3 });
    expect(me).toMatchObject({ totalPlayers: 2, entry: { rank: 2, bestScore: 1_200 } });
  });
});
