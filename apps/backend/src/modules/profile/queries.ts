import { and, count, desc, eq, sql, type SQL } from "drizzle-orm";
import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";
import type { GameCode } from "@pkg/shared";
import { aggregateFields } from "../games/queries.js";
import { gameDefinitions, type GameDefinition } from "../games/registry.js";
import {
  lostSql,
  recordDifficultySql,
  recordEligibleSql,
  recordModeSql,
  recordValueSql,
  wonSql,
} from "./progression-sql.js";

const r = schema.gameResults;
const a = schema.gameAchievements;
const p = schema.playerProgress;
const x = schema.xpTransactions;
const u = schema.users;

const definitions = () => Object.values(gameDefinitions) as GameDefinition[];

export interface GameStatsRow {
  game_code: GameCode;
  stats: Record<string, number>;
  wins: number;
  losses: number;
  records_set: number;
  last_played_at: Date | string | null;
}

export interface RecordRow {
  game_code: GameCode;
  result_id: number;
  difficulty: number;
  bucket_difficulty: number;
  mode: string;
  score: number;
  duration_seconds: number;
  details: Record<string, unknown> | null;
  created_at: Date | string;
  attempts: number;
}

/** `jsonb_build_object('k', expr, …)` of the shared + game-specific aggregates. */
const statsObject = (extra: Record<string, SQL<number>>) => {
  const pairs = Object.entries(aggregateFields(extra)).map(([k, v]) => sql`${k}::text, ${v}`);
  return sql`jsonb_build_object(${sql.join(pairs, sql`, `)})`;
};

export function profileQueries(db: Db) {
  return {
    findUser: async (email: string) => {
      const [row] = await db.select({
        id: u.id, firstname: u.firstname, lastname: u.lastname, email: u.email, avatar: u.avatar, registeredAt: u.registeredat,
      }).from(u).where(eq(u.email, email)).limit(1);
      return row ?? null;
    },

    progress: async (userId: number) => {
      const [row] = await db.select().from(p).where(eq(p.userId, userId)).limit(1);
      return row ?? null;
    },

    /**
     * Statistics of every game in ONE statement (a UNION ALL of per-game aggregates, since each
     * game has its own game-specific aggregates). Uses the same SQL as the per-game statistics
     * endpoint, so the numbers always match.
     */
    gameStats: async (userId: number): Promise<GameStatsRow[]> => {
      const parts = definitions().map((d) => sql`
        SELECT ${d.code}::text AS game_code,
               ${statsObject(d.extraStats)} AS stats,
               count(*) FILTER (WHERE ${wonSql()})::int AS wins,
               count(*) FILTER (WHERE ${lostSql()})::int AS losses,
               count(*) FILTER (WHERE ${r.isPersonalBest})::int AS records_set,
               max(${r.createdAt}) AS last_played_at
        FROM ${r} WHERE ${r.userId} = ${userId} AND ${r.gameCode} = ${d.code}
      `);
      const res = await db.execute<GameStatsRow & Record<string, unknown>>(sql.join(parts, sql` UNION ALL `));
      return res.rows;
    },

    /**
     * Best result per record category (game + difficulty and mode where the game separates
     * them), with the number of games played in that category up to the record.
     */
    records: async (userId: number): Promise<RecordRow[]> => {
      const res = await db.execute<RecordRow & Record<string, unknown>>(sql`
        SELECT DISTINCT ON (game_code, bucket_difficulty, mode) *
        FROM (
          SELECT ${r.gameCode} AS game_code, ${r.id} AS result_id, ${r.difficulty} AS difficulty,
                 ${recordDifficultySql()} AS bucket_difficulty, ${recordModeSql()} AS mode,
                 ${r.score} AS score, ${r.durationSeconds} AS duration_seconds, ${r.details} AS details,
                 ${r.createdAt} AS created_at, ${recordEligibleSql()} AS eligible, ${recordValueSql()} AS val,
                 count(*) OVER (
                   PARTITION BY ${r.gameCode}, ${recordDifficultySql()}, ${recordModeSql()}
                   ORDER BY ${r.createdAt}, ${r.id}
                 )::int AS attempts
          FROM ${r} WHERE ${r.userId} = ${userId}
        ) ranked
        WHERE eligible
        ORDER BY game_code, bucket_difficulty, mode, val DESC, created_at ASC
      `);
      return res.rows;
    },

    achievements: (userId: number) =>
      db.select({ gameCode: a.gameCode, achievementCode: a.achievementCode, unlockedAt: a.unlockedAt })
        .from(a).where(eq(a.userId, userId)).orderBy(desc(a.unlockedAt), desc(a.id)),

    /** XP gained per day (in the viewer's time zone), oldest first. */
    xpByDay: async (userId: number, tz: string) => {
      const res = await db.execute<{ day: string; xp: number }>(sql`
        SELECT to_char((${x.createdAt} AT TIME ZONE ${tz})::date, 'YYYY-MM-DD') AS day, sum(${x.amount})::int AS xp
        FROM ${x} WHERE ${x.userId} = ${userId}
        GROUP BY 1 ORDER BY 1
      `);
      return res.rows;
    },

    /** Games per day for the last `days` days (zero-filled) + all-time active days. */
    activity: async (userId: number, tz: string, days: number) => {
      const [series, active] = await Promise.all([
        db.execute<{ day: string; games: number }>(sql`
          WITH per_day AS (
            SELECT (${r.createdAt} AT TIME ZONE ${tz})::date AS day, count(*)::int AS games
            FROM ${r}
            WHERE ${r.userId} = ${userId} AND ${r.createdAt} >= now() - make_interval(days => ${days + 1})
            GROUP BY 1
          )
          SELECT to_char(d::date, 'YYYY-MM-DD') AS day, coalesce(per_day.games, 0)::int AS games
          FROM generate_series((now() AT TIME ZONE ${tz})::date - ${days - 1}::int, (now() AT TIME ZONE ${tz})::date, interval '1 day') d
          LEFT JOIN per_day ON per_day.day = d::date
          ORDER BY d
        `),
        db.execute<{ n: number }>(sql`
          SELECT count(DISTINCT (${r.createdAt} AT TIME ZONE ${tz})::date)::int AS n FROM ${r} WHERE ${r.userId} = ${userId}
        `),
      ]);
      return { series: series.rows, activeDays: Number(active.rows[0]?.n ?? 0) };
    },

    /** One page of the cross-game history with XP earned and record flag. */
    history: async (userId: number, page: number, limit: number, gameCode?: GameCode) => {
      const where = and(eq(r.userId, userId), gameCode ? eq(r.gameCode, gameCode) : undefined);
      const [rows, totals] = await Promise.all([
        db.select({
          id: r.id, gameCode: r.gameCode, score: r.score, level: r.level, difficulty: r.difficulty,
          durationSeconds: r.durationSeconds, details: r.details, createdAt: r.createdAt,
          isPersonalBest: r.isPersonalBest, won: wonSql(), lost: lostSql(),
          xp: sql<number>`(SELECT coalesce(sum(${x.amount}), 0)::int FROM ${x} WHERE ${x.resultId} = ${r.id} AND ${x.userId} = ${r.userId})`,
        }).from(r).where(where).orderBy(desc(r.createdAt), desc(r.id)).limit(limit).offset((page - 1) * limit),
        db.select({ n: count() }).from(r).where(where),
      ]);
      return { rows, total: Number(totals[0]?.n ?? 0) };
    },

    setAvatar: async (userId: number, avatar: string) => {
      const [row] = await db.update(u).set({ avatar }).where(eq(u.id, userId)).returning({ avatar: u.avatar });
      return row ?? null;
    },
  };
}
export type ProfileQueries = ReturnType<typeof profileQueries>;
