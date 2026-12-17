import { sql } from "drizzle-orm";
import { pgTable, serial, text, timestamp, integer, bigint, jsonb, uuid, boolean, index, uniqueIndex } from "drizzle-orm/pg-core";
import { users } from "./users.js";

/**
 * A game started by a user. The server picks the seed, so a result can only be submitted
 * for a session it issued, and only once (status flips to "finished" atomically).
 */
export const gameSessions = pgTable("game_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  gameCode: text("game_code").notNull(),
  seed: bigint("seed", { mode: "number" }).notNull(),
  settings: jsonb("settings").notNull(),
  /** "started" → "finished" (result stored) or "abandoned" (replaced by a new resumable game). */
  status: text("status").notNull().default("started"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  /** In-progress state of resumable games (replay log so far + game time); separate from results. */
  progress: jsonb("progress"),
  progressUpdatedAt: timestamp("progress_updated_at", { withTimezone: true }),
}, (t) => ({
  userGameStatusIdx: index("game_sessions_user_game_status_idx").on(t.userId, t.gameCode, t.status),
  /** Daily Sudoku: one attempt per player and UTC day (race-proof on top of the service check). */
  sudokuDailyUnique: uniqueIndex("game_sessions_sudoku_daily_unique")
    .on(t.userId, sql`(${t.settings}->>'dailyDate')`)
    .where(sql`${t.gameCode} = 'sudoku' AND (${t.settings} ? 'dailyDate')`),
}));

/** Verified results of finished games — one table shared by every game via `game_code`. */
export const gameResults = pgTable("game_results", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sessionId: uuid("session_id").notNull().references(() => gameSessions.id, { onDelete: "cascade" }),
  gameCode: text("game_code").notNull(),
  score: integer("score").notNull(),
  level: integer("level").notNull(),
  linesCleared: integer("lines_cleared").notNull().default(0),
  difficulty: integer("difficulty").notNull(),
  durationSeconds: integer("duration_seconds").notNull(),
  /** Game-specific extras (e.g. quads, pieces placed, auto-level flag). */
  details: jsonb("details"),
  /** Beat the player's previous record in this game's record category (set by the profile progression). */
  isPersonalBest: boolean("is_personal_best").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  sessionUnique: uniqueIndex("game_results_session_unique").on(t.sessionId),
  leaderboardIdx: index("game_results_game_score_idx").on(t.gameCode, t.score),
  periodIdx: index("game_results_game_created_idx").on(t.gameCode, t.createdAt),
  userHistoryIdx: index("game_results_user_game_created_idx").on(t.userId, t.gameCode, t.createdAt),
  /** Cross-game history of one player (profile activity feed, charts). */
  userCreatedIdx: index("game_results_user_created_idx").on(t.userId, t.createdAt),
}));

/** Achievements unlocked by players — shared by every game; each one can be unlocked once. */
export const gameAchievements = pgTable("game_achievements", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  gameCode: text("game_code").notNull(),
  achievementCode: text("achievement_code").notNull(),
  /** The result that unlocked it. */
  resultId: integer("result_id").references(() => gameResults.id, { onDelete: "set null" }),
  unlockedAt: timestamp("unlocked_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userAchievementUnique: uniqueIndex("game_achievements_user_game_code_unique").on(t.userId, t.gameCode, t.achievementCode),
  userUnlockedIdx: index("game_achievements_user_unlocked_idx").on(t.userId, t.unlockedAt),
}));
