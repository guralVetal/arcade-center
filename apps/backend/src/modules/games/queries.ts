import { and, asc, count, desc, eq, gte, inArray, sql, type SQL } from "drizzle-orm";
import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";

const r = schema.gameResults;
const s = schema.gameSessions;
const a = schema.gameAchievements;

export type GameResultInsert = Omit<typeof r.$inferInsert, "id" | "createdAt">;
type Executor = Pick<Db, "select" | "insert" | "update">;
/** A drizzle transaction (what `db.transaction` hands to its callback). */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Optional result filters shared by history, statistics and leaderboards. */
export interface ResultFilter {
  /** Only results created at or after this moment. */
  since?: Date | null;
  /** Only results of this difficulty (the level chosen before the game). */
  difficulty?: number;
  /** Only results whose `details.theme` equals this (games with card themes). */
  theme?: string;
  /** Only results whose `details.mode` equals this (games with several modes). */
  mode?: string;
}

/** Restricts active-session lookups to one slot of a resumable game (`settings->>key = value`). */
export interface SessionSlot {
  key: string;
  value: string;
}
const slotWhere = (slot?: SessionSlot) => (slot ? sql`${s.settings}->>${slot.key} = ${slot.value}` : undefined);

/** How a game's leaderboard is ranked (see `GameDefinition`). */
export interface RankOptions {
  rankFilter?: SQL<boolean>;
  tieBreakers?: string[];
  /** Rank by this `extra` aggregate (larger is better) instead of the best score. */
  orderBy?: string;
}

const resultColumns = {
  id: r.id,
  gameCode: r.gameCode,
  score: r.score,
  level: r.level,
  linesCleared: r.linesCleared,
  difficulty: r.difficulty,
  durationSeconds: r.durationSeconds,
  details: r.details,
  createdAt: r.createdAt,
};

/** A freshly stored result and the game achievements it unlocked. */
export interface StoredResult {
  result: {
    id: number; gameCode: string; score: number; level: number; linesCleared: number;
    difficulty: number; durationSeconds: number; details: unknown; createdAt: Date;
  };
  unlocked: { achievementCode: string; unlockedAt: Date }[];
}

export interface LeaderboardRow {
  rank: number;
  user_id: number;
  best_score: number;
  games_played: number;
  max_level: number;
  total_players: number;
  extra: Record<string, number> | null;
  firstname: string | null;
  lastname: string | null;
  email: string | null;
  avatar: string | null;
}

const filterConditions = (f: ResultFilter = {}) => [
  f.since ? gte(r.createdAt, f.since) : undefined,
  f.difficulty !== undefined ? eq(r.difficulty, f.difficulty) : undefined,
  f.theme !== undefined ? sql`${r.details}->>'theme' = ${f.theme}` : undefined,
  f.mode !== undefined ? sql`${r.details}->>'mode' = ${f.mode}` : undefined,
];

const userGameWhere = (userId: number, gameCode: string, f?: ResultFilter) =>
  and(eq(r.userId, userId), eq(r.gameCode, gameCode), ...filterConditions(f));

export const aggregateFields = (extra: Record<string, SQL<number>>) => ({
  gamesPlayed: sql<number>`count(*)::int`,
  bestScore: sql<number>`coalesce(max(${r.score}), 0)::int`,
  averageScore: sql<number>`coalesce(round(avg(${r.score})), 0)::int`,
  totalLines: sql<number>`coalesce(sum(${r.linesCleared}), 0)::int`,
  maxLevel: sql<number>`coalesce(max(${r.level}), 0)::int`,
  totalDurationSeconds: sql<number>`coalesce(sum(${r.durationSeconds}), 0)::int`,
  averageDurationSeconds: sql<number>`coalesce(round(avg(${r.durationSeconds})), 0)::int`,
  ...extra,
});

/** Per-user aggregates over `game_results` (used for statistics and achievement totals). */
const aggregateWith = async (
  ex: Executor, userId: number, gameCode: string, f: ResultFilter, extra: Record<string, SQL<number>>,
) => {
  const [row] = await ex.select(aggregateFields(extra)).from(r).where(userGameWhere(userId, gameCode, f));
  return (row ?? {}) as Record<string, number>;
};

export function gamesQueries(db: Db) {
  /**
   * Per-user aggregate + competition rank ("1, 2, 2, 4") over the filtered results. Only rows
   * matching `rankFilter` count toward the best score and rank (players without any are left
   * out); games played still counts every result.
   */
  const rankedLeaderboard = (
    gameCode: string, f: ResultFilter, extras: Record<string, SQL<number>>, rank: RankOptions = {},
  ) => {
    const rankFilter = rank.rankFilter ?? sql<boolean>`true`;
    // Equal best scores are ordered by the tie-breakers (smaller is better), e.g. time, moves.
    const tieBreaks = (rank.tieBreakers ?? []).map((k) => sql`, (agg.extra->>${k})::int ASC`);
    // Ranking by a game-specific aggregate: that value first, the best score breaks ties.
    const order = rank.orderBy
      ? sql`(agg.extra->>${rank.orderBy})::int DESC, agg.best_score DESC`
      : sql`agg.best_score DESC${sql.join(tieBreaks, sql``)}`;
    const extraPairs = Object.entries(extras).map(([k, v]) => sql`${k}::text, ${v}`);
    return sql`
    WITH agg AS (
      SELECT ${r.userId} AS user_id,
             MAX(${r.score}) FILTER (WHERE ${rankFilter})::int AS best_score,
             COUNT(*)::int         AS games_played,
             MAX(${r.level})::int  AS max_level,
             jsonb_build_object(${sql.join(extraPairs, sql`, `)}) AS extra
      FROM ${r}
      WHERE ${r.gameCode} = ${gameCode}
        ${f.since ? sql`AND ${r.createdAt} >= ${f.since.toISOString()}` : sql``}
        ${f.difficulty !== undefined ? sql`AND ${r.difficulty} = ${f.difficulty}` : sql``}
        ${f.mode !== undefined ? sql`AND ${r.details}->>'mode' = ${f.mode}` : sql``}
      GROUP BY ${r.userId}
      HAVING COUNT(*) FILTER (WHERE ${rankFilter}) > 0
    )
    SELECT RANK() OVER (ORDER BY ${order})::int AS rank,
           COUNT(*) OVER ()::int AS total_players,
           agg.user_id, agg.best_score, agg.games_played, agg.max_level, agg.extra,
           u.firstname, u.lastname, u.email, u.avatar
    FROM agg
    JOIN ${schema.users} u ON u.id = agg.user_id
  `;
  };

  return {
    findUserIdByEmail: async (email: string): Promise<number | null> => {
      const [row] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
      return row?.id ?? null;
    },

    insertSession: async (row: typeof s.$inferInsert) => {
      const [created] = await db.insert(s).values(row).returning();
      return created!;
    },

    /** Only the owner's session is visible — someone else's id behaves like a missing one. */
    findSession: async (id: string, userId: number, gameCode: string) => {
      const [row] = await db.select().from(s)
        .where(and(eq(s.id, id), eq(s.userId, userId), eq(s.gameCode, gameCode)))
        .limit(1);
      return row ?? null;
    },

    /** The player's most recent unfinished game of this kind started after `since`. */
    findActiveSession: async (userId: number, gameCode: string, since: Date, slot?: SessionSlot) => {
      const [row] = await db.select().from(s)
        .where(and(eq(s.userId, userId), eq(s.gameCode, gameCode), eq(s.status, "started"), gte(s.startedAt, since), slotWhere(slot)))
        .orderBy(desc(s.startedAt))
        .limit(1);
      return row ?? null;
    },

    /** Marks every unfinished game of this kind as abandoned (one active game per player). */
    abandonActiveSessions: async (userId: number, gameCode: string, slot?: SessionSlot) => {
      const rows = await db.update(s)
        .set({ status: "abandoned", finishedAt: new Date() })
        .where(and(eq(s.userId, userId), eq(s.gameCode, gameCode), eq(s.status, "started"), slotWhere(slot)))
        .returning({ id: s.id });
      return rows.length;
    },

    /** Sessions of this player whose stored settings have `key = value` (e.g. a daily date). */
    findSessionsBySetting: (userId: number, gameCode: string, key: string, value: string) =>
      db.select({ id: s.id, status: s.status, startedAt: s.startedAt, progress: s.progress }).from(s)
        .where(and(eq(s.userId, userId), eq(s.gameCode, gameCode), sql`${s.settings}->>${key} = ${value}`))
        .orderBy(desc(s.startedAt)),

    /** Stores in-progress state; only for the owner's still-active session. */
    saveProgress: async (sessionId: string, userId: number, gameCode: string, progress: Record<string, unknown>) => {
      const rows = await db.update(s)
        .set({ progress, progressUpdatedAt: new Date() })
        .where(and(eq(s.id, sessionId), eq(s.userId, userId), eq(s.gameCode, gameCode), eq(s.status, "started")))
        .returning({ id: s.id, progressUpdatedAt: s.progressUpdatedAt });
      return rows[0] ?? null;
    },

    bestScore: async (userId: number, gameCode: string): Promise<number> => {
      const [row] = await db.select({ best: sql<number>`coalesce(max(${r.score}), 0)::int` })
        .from(r).where(and(eq(r.userId, userId), eq(r.gameCode, gameCode)));
      return row?.best ?? 0;
    },

    /**
     * Atomically closes the session, stores its result and unlocks achievements. `evaluate`
     * receives the player's lifetime totals (including this result) and returns the achievement
     * codes that are now satisfied. `afterStore` runs in the same transaction (the profile
     * progression: XP, records, Arcade achievements), so either everything is stored or nothing.
     * Returns null when the session was already finished by a concurrent request (double submit).
     */
    finishSessionWithResult: <P = undefined>(
      sessionId: string,
      result: GameResultInsert,
      extraStats: Record<string, SQL<number>>,
      evaluate: (totals: Record<string, number>) => string[],
      afterStore?: (tx: Tx, stored: StoredResult) => Promise<P>,
    ) =>
      db.transaction(async (tx) => {
        // "abandoned" too: a finished game whose submit was delayed past the start of a new one
        // (resumable games) must not lose its verified result.
        const closed = await tx.update(s)
          .set({ status: "finished", finishedAt: new Date(), progress: null })
          .where(and(eq(s.id, sessionId), inArray(s.status, ["started", "abandoned"])))
          .returning({ id: s.id });
        if (closed.length === 0) return null;
        const [inserted] = await tx.insert(r).values(result).returning(resultColumns);

        const totals = await aggregateWith(tx, result.userId, result.gameCode, {}, extraStats);
        const codes = evaluate(totals);
        const unlocked = codes.length === 0 ? [] : await tx.insert(a)
          .values(codes.map((achievementCode) => ({
            userId: result.userId, gameCode: result.gameCode, achievementCode, resultId: inserted!.id,
          })))
          .onConflictDoNothing({ target: [a.userId, a.gameCode, a.achievementCode] })
          .returning({ achievementCode: a.achievementCode, unlockedAt: a.unlockedAt });
        const stored: StoredResult = { result: inserted!, unlocked };
        const progression = afterStore ? await afterStore(tx, stored) : undefined;
        return { ...stored, progression };
      }),

    listResults: async (userId: number, gameCode: string, page: number, limit: number, f: ResultFilter = {}) => {
      const where = userGameWhere(userId, gameCode, f);
      const [rows, totals] = await Promise.all([
        db.select(resultColumns).from(r).where(where)
          .orderBy(desc(r.createdAt), desc(r.id))
          .limit(limit).offset((page - 1) * limit),
        db.select({ n: count() }).from(r).where(where),
      ]);
      return { rows, total: Number(totals[0]?.n ?? 0) };
    },

    aggregate: (userId: number, gameCode: string, extra: Record<string, SQL<number>>, f: ResultFilter = {}) =>
      aggregateWith(db, userId, gameCode, f, extra),

    /** The same aggregates grouped by difficulty (ignores `f.difficulty`). */
    aggregateByDifficulty: async (
      userId: number, gameCode: string, extra: Record<string, SQL<number>>, f: ResultFilter = {},
    ) => {
      const rows = await db.select({ difficulty: r.difficulty, ...aggregateFields(extra) })
        .from(r)
        .where(userGameWhere(userId, gameCode, { since: f.since, theme: f.theme, mode: f.mode }))
        .groupBy(r.difficulty)
        .orderBy(asc(r.difficulty));
      return rows as (Record<string, number> & { difficulty: number })[];
    },

    listAchievements: (userId: number, gameCode: string) =>
      db.select({ achievementCode: a.achievementCode, unlockedAt: a.unlockedAt })
        .from(a).where(and(eq(a.userId, userId), eq(a.gameCode, gameCode))),

    leaderboard: async (
      gameCode: string, f: ResultFilter, limit: number, extras: Record<string, SQL<number>>, rank?: RankOptions,
    ) => {
      const res = await db.execute<LeaderboardRow & Record<string, unknown>>(sql`
        SELECT * FROM (${rankedLeaderboard(gameCode, f, extras, rank)}) ranked
        ORDER BY ranked.rank ASC, ranked.games_played ASC, ranked.user_id ASC
        LIMIT ${limit}
      `);
      return res.rows;
    },

    leaderboardEntry: async (
      gameCode: string, f: ResultFilter, userId: number, extras: Record<string, SQL<number>>, rank?: RankOptions,
    ) => {
      const res = await db.execute<LeaderboardRow & Record<string, unknown>>(sql`
        SELECT * FROM (${rankedLeaderboard(gameCode, f, extras, rank)}) ranked
        WHERE ranked.user_id = ${userId}
      `);
      return res.rows[0] ?? null;
    },

    /** The player's Arcade level (1 for a player without progress yet). */
    playerLevel: async (userId: number): Promise<number> => {
      const [row] = await db.select({ level: schema.playerProgress.currentLevel })
        .from(schema.playerProgress).where(eq(schema.playerProgress.userId, userId)).limit(1);
      return row?.level ?? 1;
    },

    /** Players that appear in the leaderboard for these filters. */
    countPlayers: async (gameCode: string, f: ResultFilter, rankFilter: SQL<boolean> = sql<boolean>`true`) => {
      const res = await db.execute<{ n: number }>(sql`
        SELECT COUNT(DISTINCT ${r.userId})::int AS n FROM ${r}
        WHERE ${r.gameCode} = ${gameCode}
          ${f.since ? sql`AND ${r.createdAt} >= ${f.since.toISOString()}` : sql``}
          ${f.difficulty !== undefined ? sql`AND ${r.difficulty} = ${f.difficulty}` : sql``}
          ${f.mode !== undefined ? sql`AND ${r.details}->>'mode' = ${f.mode}` : sql``}
          AND ${rankFilter}
      `);
      return res.rows[0]?.n ?? 0;
    },
  };
}
export type GamesQueries = ReturnType<typeof gamesQueries>;
