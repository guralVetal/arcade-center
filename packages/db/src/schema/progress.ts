import { pgTable, serial, text, timestamp, integer, index, uniqueIndex } from "drizzle-orm/pg-core";
import { users } from "./users.js";

/**
 * Stored per-player progression aggregate (Arcade Center profile): XP, level and lifetime
 * totals across every game. Recomputed inside the transaction that stores a game result, so the
 * profile never has to aggregate the whole history on page load.
 */
export const playerProgress = pgTable("player_progress", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  totalXp: integer("total_xp").notNull().default(0),
  currentLevel: integer("current_level").notNull().default(1),
  totalGames: integer("total_games").notNull().default(0),
  totalWins: integer("total_wins").notNull().default(0),
  totalLosses: integer("total_losses").notNull().default(0),
  totalPlayTime: integer("total_play_time").notNull().default(0),
  achievementsUnlocked: integer("achievements_unlocked").notNull().default(0),
  /** When the player's pre-existing history was converted to XP (null = not yet). */
  backfilledAt: timestamp("backfilled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Ledger of every XP change. `(user_id, source_type, source_id)` is unique, so the same event
 * (a game result, an achievement) can never be rewarded twice.
 */
export const xpTransactions = pgTable("xp_transactions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  /** "game_result" | "achievement" (future: "event", "admin_adjustment", …). */
  sourceType: text("source_type").notNull(),
  /** Result id for "game_result"; "<scope>:<code>" for "achievement". */
  sourceId: text("source_id").notNull(),
  gameCode: text("game_code"),
  description: text("description"),
  /** Game result that caused it (also for achievements it unlocked) — used by the activity feed. */
  resultId: integer("result_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  sourceUnique: uniqueIndex("xp_transactions_user_source_unique").on(t.userId, t.sourceType, t.sourceId),
  userCreatedIdx: index("xp_transactions_user_created_idx").on(t.userId, t.createdAt),
  resultIdx: index("xp_transactions_result_idx").on(t.resultId),
}));
