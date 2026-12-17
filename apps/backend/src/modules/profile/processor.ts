import { and, eq, sql } from "drizzle-orm";
import { schema } from "@pkg/db";
import {
  ARCADE_SCOPE,
  achievementXp,
  levelForXp,
  levelProgress,
  type ArcadeTotals,
  type GameCode,
  type ProfileAchievement,
  type ResultProgression,
  type XpLine,
} from "@pkg/shared";
import type { StoredResult, Tx } from "../games/queries.js";
import { gameDefinitions } from "../games/registry.js";
import {
  highScoreSql,
  lostSql,
  perfectSql,
  recordDifficultySql,
  recordEligibleSql,
  recordModeSql,
  recordValueSql,
  wonSql,
} from "./progression-sql.js";
import {
  achievementKey,
  computeResultXp,
  describeAchievement,
  findAchievement,
  newlySatisfiedArcade,
  sumXp,
  type Outcome,
} from "./rewards.js";

const r = schema.gameResults;
const a = schema.gameAchievements;
const p = schema.playerProgress;
const x = schema.xpTransactions;

/** Rows per multi-row INSERT when converting a long history. */
const INSERT_CHUNK = 500;
/** Arcade achievements can unlock each other (XP → level, medal count); settle in a few rounds. */
const MAX_SETTLE_ROUNDS = 6;

type Executor = Pick<Tx, "select" | "insert" | "update" | "execute">;

interface XpEntry {
  userId: number;
  amount: number;
  sourceType: "game_result" | "achievement";
  sourceId: string;
  gameCode: string | null;
  description: string;
  resultId: number | null;
  createdAt?: Date;
}

const outcomeOf = (won: boolean, lost: boolean): Outcome => (won ? "win" : lost ? "loss" : null);

const describeLines = (lines: XpLine[]) => lines.map((l) => `${l.label} +${l.amount}`).join(", ");

/** Inserts XP entries; already rewarded events are skipped. Returns the entries really stored. */
async function grantXp(ex: Executor, entries: XpEntry[]): Promise<{ amount: number; sourceId: string }[]> {
  const stored: { amount: number; sourceId: string }[] = [];
  for (let i = 0; i < entries.length; i += INSERT_CHUNK) {
    const rows = await ex.insert(x).values(entries.slice(i, i + INSERT_CHUNK))
      .onConflictDoNothing({ target: [x.userId, x.sourceType, x.sourceId] })
      .returning({ amount: x.amount, sourceId: x.sourceId });
    stored.push(...rows);
  }
  return stored;
}

const achievementXpEntry = (
  userId: number, scope: string, code: string, resultId: number | null, at?: Date,
): XpEntry | null => {
  const entry = findAchievement(scope, code);
  if (!entry) return null;
  return {
    userId,
    amount: achievementXp(entry.def),
    sourceType: "achievement",
    sourceId: achievementKey(scope, code),
    gameCode: scope === ARCADE_SCOPE ? null : scope,
    description: `Досягнення «${entry.def.title}»`,
    resultId,
    createdAt: at,
  };
};

/** Lifetime totals across every game (one aggregate over the player's results). */
export async function arcadeTotals(ex: Executor, userId: number, excludeResultId: number | null = null): Promise<Omit<ArcadeTotals, "achievements" | "level"> & {
  losses: number; playTime: number;
}> {
  const res = await ex.execute<Record<string, number>>(sql`
    SELECT count(*)::int                                    AS "gamesPlayed",
           count(*) FILTER (WHERE ${wonSql()})::int         AS "wins",
           count(*) FILTER (WHERE ${lostSql()})::int        AS "losses",
           coalesce(sum(${r.durationSeconds}), 0)::int      AS "playTime",
           count(*) FILTER (WHERE ${r.isPersonalBest})::int AS "recordsSet",
           count(*) FILTER (WHERE ${perfectSql()})::int     AS "perfectGames",
           count(*) FILTER (WHERE ${highScoreSql()})::int   AS "highScoreGames",
           count(DISTINCT ${r.gameCode})::int               AS "distinctGames"
    FROM ${r} WHERE ${r.userId} = ${userId} ${excludeResultId !== null ? sql`AND ${r.id} <> ${excludeResultId}` : sql``}
  `);
  const row = res.rows[0] ?? {};
  const n = (k: string) => Number(row[k] ?? 0);
  return {
    gamesPlayed: n("gamesPlayed"), wins: n("wins"), losses: n("losses"), playTime: n("playTime"),
    recordsSet: n("recordsSet"), perfectGames: n("perfectGames"), highScoreGames: n("highScoreGames"),
    distinctGames: n("distinctGames"),
  };
}

const totalXpOf = async (ex: Executor, userId: number): Promise<number> => {
  const [row] = await ex.select({ xp: sql<number>`coalesce(sum(${x.amount}), 0)::int` }).from(x).where(eq(x.userId, userId));
  return Number(row?.xp ?? 0);
};

const unlockedAchievements = (ex: Executor, userId: number) =>
  ex.select({ gameCode: a.gameCode, achievementCode: a.achievementCode }).from(a).where(eq(a.userId, userId));

/**
 * Marks results that beat the previous record of their category (game + difficulty/mode per
 * the game's rule), in chronological order. Used once per player for pre-existing history.
 */
async function markHistoricRecords(ex: Executor, userId: number, excludeResultId: number | null) {
  await ex.execute(sql`
    UPDATE ${r} SET is_personal_best = true WHERE id IN (
      SELECT id FROM (
        SELECT id, eligible, val,
               max(val) FILTER (WHERE eligible) OVER (
                 PARTITION BY game_code, bucket_difficulty, bucket_mode
                 ORDER BY created_at, id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
               ) AS prev
        FROM (
          SELECT ${r.id} AS id, ${r.gameCode} AS game_code, ${r.createdAt} AS created_at,
                 ${recordEligibleSql()} AS eligible, ${recordValueSql()} AS val,
                 ${recordDifficultySql()} AS bucket_difficulty, ${recordModeSql()} AS bucket_mode
          FROM ${r}
          WHERE ${r.userId} = ${userId} ${excludeResultId !== null ? sql`AND ${r.id} <> ${excludeResultId}` : sql``}
        ) base
      ) w
      WHERE eligible AND prev IS NOT NULL AND val > prev
    )
  `);
}

/**
 * Converts a player's history from before the progression system existed into XP, with the
 * very same rules as live games (no invented values: only stored, verified results and
 * achievements count). Runs once per player, under the progress row lock.
 */
async function backfill(ex: Executor, userId: number, excludeResultId: number | null) {
  await markHistoricRecords(ex, userId, excludeResultId);

  const results = await ex.select({
    id: r.id, gameCode: r.gameCode, score: r.score, difficulty: r.difficulty,
    durationSeconds: r.durationSeconds, createdAt: r.createdAt, isPersonalBest: r.isPersonalBest,
    won: wonSql(), lost: lostSql(),
  }).from(r).where(and(eq(r.userId, userId), excludeResultId !== null ? sql`${r.id} <> ${excludeResultId}` : undefined));

  const entries: XpEntry[] = [];
  for (const row of results) {
    if (!(row.gameCode in gameDefinitions)) continue;
    const lines = computeResultXp({
      gameCode: row.gameCode as GameCode,
      score: row.score,
      difficulty: row.difficulty,
      durationSeconds: row.durationSeconds,
      outcome: outcomeOf(row.won, row.lost),
      newRecord: row.isPersonalBest,
    });
    if (lines.length === 0) continue;
    entries.push({
      userId, amount: sumXp(lines), sourceType: "game_result", sourceId: String(row.id),
      gameCode: row.gameCode, description: describeLines(lines), resultId: row.id, createdAt: row.createdAt,
    });
  }

  const achieved = await ex.select({ gameCode: a.gameCode, code: a.achievementCode, resultId: a.resultId, unlockedAt: a.unlockedAt })
    .from(a).where(eq(a.userId, userId));
  for (const ach of achieved) {
    // Achievements of the result being processed are rewarded by `applyResult` itself.
    if (excludeResultId !== null && ach.resultId === excludeResultId) continue;
    const entry = achievementXpEntry(userId, ach.gameCode, ach.code, ach.resultId, ach.unlockedAt);
    if (entry) entries.push(entry);
  }
  await grantXp(ex, entries);
  await ex.update(p).set({ backfilledAt: new Date() }).where(eq(p.userId, userId));
}

/** Creates (if needed) and locks the player's progress row; converts old history once. */
async function lockProgress(ex: Executor, userId: number, excludeResultId: number | null) {
  await ex.insert(p).values({ userId }).onConflictDoNothing({ target: p.userId });
  const res = await ex.execute<{ backfilled_at: Date | null; current_level: number }>(
    sql`SELECT backfilled_at, current_level FROM ${p} WHERE user_id = ${userId} FOR UPDATE`,
  );
  const row = res.rows[0];
  if (row?.backfilled_at) return { previousLevel: Number(row.current_level) };
  await backfill(ex, userId, excludeResultId);
  // Baseline from the history alone, so the game being processed gets its own level-up.
  const baseline = await settle(ex, userId, null, excludeResultId);
  return { previousLevel: baseline.level };
}

/**
 * Unlocks Arcade achievements until nothing more is satisfied (an unlock grants XP, which can
 * raise the level, which can unlock "Champion"…), then stores the recomputed aggregate.
 */
async function settle(ex: Executor, userId: number, resultId: number | null, excludeResultId: number | null = null) {
  const totals = await arcadeTotals(ex, userId, excludeResultId);
  const unlockedRows = await unlockedAchievements(ex, userId);
  const arcadeUnlocked = new Set(unlockedRows.filter((u) => u.gameCode === ARCADE_SCOPE).map((u) => u.achievementCode));
  let achievementCount = unlockedRows.length;
  let totalXp = await totalXpOf(ex, userId);
  const newlyUnlocked: { code: string; unlockedAt: Date }[] = [];

  for (let round = 0; round < MAX_SETTLE_ROUNDS; round += 1) {
    const codes = newlySatisfiedArcade({ ...totals, achievements: achievementCount, level: levelForXp(totalXp) }, arcadeUnlocked);
    if (codes.length === 0) break;
    const inserted = await ex.insert(a)
      .values(codes.map((achievementCode) => ({ userId, gameCode: ARCADE_SCOPE, achievementCode, resultId })))
      .onConflictDoNothing({ target: [a.userId, a.gameCode, a.achievementCode] })
      .returning({ code: a.achievementCode, unlockedAt: a.unlockedAt });
    codes.forEach((c) => arcadeUnlocked.add(c));
    if (inserted.length === 0) break;
    newlyUnlocked.push(...inserted);
    achievementCount += inserted.length;
    const granted = await grantXp(ex, inserted
      .map((i) => achievementXpEntry(userId, ARCADE_SCOPE, i.code, resultId))
      .filter((e): e is XpEntry => e !== null));
    totalXp += sumXp(granted);
  }

  const level = levelForXp(totalXp);
  await ex.update(p).set({
    totalXp,
    currentLevel: level,
    totalGames: totals.gamesPlayed,
    totalWins: totals.wins,
    totalLosses: totals.losses,
    totalPlayTime: totals.playTime,
    achievementsUnlocked: achievementCount,
    updatedAt: new Date(),
  }).where(eq(p.userId, userId));

  return { totalXp, level, newlyUnlocked, totals };
}

/**
 * The progression step of the central game-result pipeline. Called by the games module inside
 * the transaction that stored a verified result (and its game achievements):
 * record check → XP for the game → XP for achievements → Arcade achievements → level.
 * Every reward is keyed by its source in `xp_transactions`, so nothing is granted twice.
 */
export function progressionProcessor() {
  return {
    async applyResult(tx: Executor, userId: number, stored: StoredResult): Promise<ResultProgression> {
      const { result, unlocked } = stored;
      const gameCode = result.gameCode as GameCode;
      const { previousLevel } = await lockProgress(tx, userId, result.id);

      const factsRes = await tx.execute<{ won: boolean; lost: boolean; eligible: boolean; val: string; difficulty: number; mode: string }>(sql`
        SELECT ${wonSql()} AS won, ${lostSql()} AS lost, ${recordEligibleSql()} AS eligible,
               ${recordValueSql()} AS val, ${recordDifficultySql()} AS difficulty, ${recordModeSql()} AS mode
        FROM ${r} WHERE ${r.id} = ${result.id}
      `);
      const facts = factsRes.rows[0]!;
      let newRecord = false;
      if (facts.eligible) {
        const prevRes = await tx.execute<{ prev: string | null }>(sql`
          SELECT max(${recordValueSql()}) AS prev FROM ${r}
          WHERE ${r.userId} = ${userId} AND ${r.gameCode} = ${gameCode} AND ${r.id} <> ${result.id}
            AND ${recordDifficultySql()} = ${facts.difficulty} AND ${recordModeSql()} = ${facts.mode}
            AND ${recordEligibleSql()}
        `);
        const prev = prevRes.rows[0]?.prev;
        newRecord = prev !== null && prev !== undefined && Number(facts.val) > Number(prev);
        if (newRecord) await tx.update(r).set({ isPersonalBest: true }).where(eq(r.id, result.id));
      }

      const lines = computeResultXp({
        gameCode,
        score: result.score,
        difficulty: result.difficulty,
        durationSeconds: result.durationSeconds,
        outcome: outcomeOf(facts.won, facts.lost),
        newRecord,
      });
      const entries: XpEntry[] = [];
      if (lines.length > 0) {
        entries.push({
          userId, amount: sumXp(lines), sourceType: "game_result", sourceId: String(result.id),
          gameCode, description: describeLines(lines), resultId: result.id,
        });
      }
      for (const u of unlocked) {
        const e = achievementXpEntry(userId, gameCode, u.achievementCode, result.id);
        if (e) entries.push(e);
      }
      const granted = await grantXp(tx, entries);
      const gameXpGranted = granted.some((g) => g.sourceId === String(result.id));

      const settled = await settle(tx, userId, result.id);

      const breakdown: XpLine[] = gameXpGranted ? [...lines] : [];
      const newAchievements: ProfileAchievement[] = [];
      for (const u of unlocked) {
        const entry = findAchievement(gameCode, u.achievementCode);
        if (!entry) continue;
        newAchievements.push(describeAchievement(entry, u.unlockedAt));
        if (granted.some((g) => g.sourceId === achievementKey(gameCode, u.achievementCode))) {
          breakdown.push({ source: "achievement", label: entry.def.title, amount: achievementXp(entry.def) });
        }
      }
      for (const u of settled.newlyUnlocked) {
        const entry = findAchievement(ARCADE_SCOPE, u.code);
        if (!entry) continue;
        newAchievements.push(describeAchievement(entry, u.unlockedAt));
        breakdown.push({ source: "achievement", label: entry.def.title, amount: achievementXp(entry.def) });
      }

      return {
        xpEarned: sumXp(breakdown),
        breakdown,
        previousLevel,
        leveledUp: settled.level > previousLevel,
        progress: levelProgress(settled.totalXp),
        newRecord,
        newAchievements,
      };
    },

    /**
     * Makes sure the player's progress exists and is up to date (first profile visit converts
     * the existing history). Cheap no-op once done.
     */
    async ensure(db: { transaction: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T> } & Executor, userId: number): Promise<void> {
      const [row] = await db.select({ backfilledAt: p.backfilledAt }).from(p).where(eq(p.userId, userId)).limit(1);
      if (row?.backfilledAt) return;
      await db.transaction(async (tx) => { await lockProgress(tx, userId, null); });
    },
  };
}
export type ProgressionProcessor = ReturnType<typeof progressionProcessor>;
