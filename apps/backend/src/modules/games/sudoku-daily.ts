import { Router, type Request } from "express";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";
import {
  SudokuCalendarQuery,
  SudokuDailyQuery,
  isDateKey,
  sudokuDailyDifficulty,
  utcDateKey,
  type SudokuCalendar,
  type SudokuDailyInfo,
  type SudokuDailyResult,
  type SudokuDailyStatus,
} from "@pkg/shared";
import { BadRequestError, ForbiddenError, UnauthorizedError } from "../../lib/http-errors.js";
import { gamesQueries } from "./queries.js";
import { toLeaderboardEntry } from "./service.js";
import type { LeaderboardRow } from "./queries.js";

const s = schema.gameSessions;
const r = schema.gameResults;
const DAILY_LEADERBOARD_SIZE = 10;
const dailyDate = sql<string>`${s.settings}->>'dailyDate'`;

interface DailyRow {
  date: string;
  status: string;
  score: number | null;
  details: Record<string, unknown> | null;
}

const toResult = (row: DailyRow): SudokuDailyResult | null => {
  if (row.score === null || !row.details) return null;
  const d = row.details;
  return {
    score: row.score,
    won: d.won === true,
    durationMs: Number(d.durationMs ?? 0),
    mistakes: Number(d.mistakes ?? 0),
    hintsUsed: Number(d.hintsUsed ?? 0),
  };
};

const statusOf = (row: DailyRow | undefined, isToday: boolean): SudokuDailyStatus => {
  if (!row) return isToday ? "available" : "missed";
  if (row.status === "started") return "in_progress";
  if (row.status === "finished") return row.details?.won === true ? "completed" : "failed";
  return "used";
};

/**
 * Daily Sudoku: one puzzle per UTC day for everybody. The day always comes from the server clock;
 * past days can be viewed (results, leaderboard) but never started — so no result can be created
 * after the fact.
 */
export function sudokuDailyService(db: Db) {
  const q = gamesQueries(db);
  const requireUserId = async (email: string) => {
    const id = await q.findUserIdByEmail(email);
    if (id === null) throw new ForbiddenError("FORBIDDEN", "User profile not found");
    return id;
  };

  /** The player's daily sessions (with results) between two dates. */
  const playerDays = async (userId: number, from: string, to: string): Promise<Map<string, DailyRow>> => {
    const rows = await db
      .select({ date: dailyDate, status: s.status, score: r.score, details: r.details, startedAt: s.startedAt })
      .from(s)
      .leftJoin(r, eq(r.sessionId, s.id))
      .where(and(eq(s.userId, userId), eq(s.gameCode, "sudoku"), gte(dailyDate, from), lte(dailyDate, to)));
    const map = new Map<string, DailyRow>();
    for (const row of rows) {
      map.set(row.date, { date: row.date, status: row.status, score: row.score, details: row.details as Record<string, unknown> | null });
    }
    return map;
  };

  /** Solvers of a day, fastest first (then fewer mistakes, fewer hints). */
  const ranked = (date: string) => sql`
    SELECT RANK() OVER (ORDER BY (${r.details}->>'durationMs')::int ASC,
                                 (${r.details}->>'mistakes')::int ASC,
                                 (${r.details}->>'hintsUsed')::int ASC)::int AS rank,
           COUNT(*) OVER ()::int AS total_players,
           ${r.userId} AS user_id, ${r.score} AS best_score, 1 AS games_played, ${r.difficulty} AS max_level,
           jsonb_build_object('durationMs', (${r.details}->>'durationMs')::int,
                              'mistakes', (${r.details}->>'mistakes')::int,
                              'hintsUsed', (${r.details}->>'hintsUsed')::int) AS extra,
           u.firstname, u.lastname, u.email, u.avatar, ${r.createdAt} AS created_at
    FROM ${r}
    JOIN ${schema.users} u ON u.id = ${r.userId}
    WHERE ${r.gameCode} = 'sudoku'
      AND ${r.details}->>'mode' = 'daily'
      AND ${r.details}->>'dailyDate' = ${date}
      AND coalesce((${r.details}->>'won')::boolean, false)
  `;

  return {
    async daily(email: string, dateParam: string | undefined, now = new Date()): Promise<SudokuDailyInfo> {
      const userId = await requireUserId(email);
      const today = utcDateKey(now);
      const date = dateParam ?? today;
      if (!isDateKey(date)) throw new BadRequestError("BAD_REQUEST", "Invalid date");
      if (date > today) throw new BadRequestError("BAD_REQUEST", "This daily puzzle is not available yet");

      const [mine, top, me] = await Promise.all([
        playerDays(userId, date, date),
        db.execute<LeaderboardRow & Record<string, unknown>>(sql`
          SELECT * FROM (${ranked(date)}) d ORDER BY d.rank ASC, d.created_at ASC LIMIT ${DAILY_LEADERBOARD_SIZE}`),
        db.execute<LeaderboardRow & Record<string, unknown>>(sql`
          SELECT * FROM (${ranked(date)}) d WHERE d.user_id = ${userId}`),
      ]);
      const row = mine.get(date);
      const totalPlayers = Number(top.rows[0]?.total_players ?? 0);
      return {
        date,
        today: date === today,
        difficulty: sudokuDailyDifficulty(date),
        status: statusOf(row, date === today),
        result: row ? toResult(row) : null,
        rank: me.rows[0] ? Number(me.rows[0].rank) : null,
        totalPlayers,
        leaderboard: top.rows.map((x) => toLeaderboardEntry(x, userId)),
      };
    },

    async calendar(email: string, monthParam: string | undefined, now = new Date()): Promise<SudokuCalendar> {
      const userId = await requireUserId(email);
      const today = utcDateKey(now);
      const month = monthParam ?? today.slice(0, 7);
      const first = `${month}-01`;
      if (!isDateKey(first)) throw new BadRequestError("BAD_REQUEST", "Invalid month");
      const [y, m] = month.split("-").map(Number) as [number, number];
      const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const last = `${month}-${String(daysInMonth).padStart(2, "0")}`;
      const mine = first > today ? new Map<string, DailyRow>() : await playerDays(userId, first, last);
      const days: SudokuCalendar["days"] = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const date = `${month}-${String(d).padStart(2, "0")}`;
        if (date > today) break;
        const row = mine.get(date);
        days.push({ date, difficulty: sudokuDailyDifficulty(date), status: statusOf(row, date === today), result: row ? toResult(row) : null });
      }
      return { month, today, days };
    },
  };
}
export type SudokuDailyService = ReturnType<typeof sudokuDailyService>;

const emailOf = (req: Request): string => {
  const email = req.user?.email;
  if (!email) throw new UnauthorizedError("INVALID_TOKEN", "No email in token");
  return email;
};

/** Mounted at /api/games/sudoku (behind auth). */
export function sudokuRouter(svc: SudokuDailyService): Router {
  const router = Router();
  router.get("/daily", async (req, res, next) => {
    try {
      const q = SudokuDailyQuery.parse(req.query);
      res.json(await svc.daily(emailOf(req), q.date));
    } catch (e) { next(e); }
  });
  router.get("/daily/calendar", async (req, res, next) => {
    try {
      const q = SudokuCalendarQuery.parse(req.query);
      res.json(await svc.calendar(emailOf(req), q.month));
    } catch (e) { next(e); }
  });
  return router;
}
