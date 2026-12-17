import { z } from "zod";
import { ACHIEVEMENT_RARITIES } from "../games/achievements.js";
import { AVATAR_PRESET_CODES } from "../progression/avatars.js";
import { GameCode } from "./game-code.js";

/**
 * Player profile API — one aggregated overview plus separately paged lists (achievements,
 * activity). Every endpoint works on the caller (from the auth token) only.
 */

export const AchievementRaritySchema = z.enum(ACHIEVEMENT_RARITIES);

export const LevelProgressSchema = z.object({
  level: z.number().int(),
  totalXp: z.number().int(),
  currentLevelXp: z.number().int(),
  nextLevelXp: z.number().int(),
  xpIntoLevel: z.number().int(),
  xpForNextLevel: z.number().int(),
  xpRemaining: z.number().int(),
  percent: z.number(),
});

export const AchievementStatus = z.enum(["locked", "in_progress", "unlocked"]);
export type AchievementStatus = z.infer<typeof AchievementStatus>;

export const ProfileAchievementSchema = z.object({
  /** `<scope>:<code>` — unique across games. */
  key: z.string(),
  code: z.string(),
  /** "general" = Arcade-wide; "game" = belongs to `gameCode`. */
  category: z.enum(["general", "game"]),
  gameCode: GameCode.nullable(),
  title: z.string(),
  description: z.string(),
  icon: z.string(),
  rarity: AchievementRaritySchema,
  xpReward: z.number().int(),
  status: AchievementStatus,
  progress: z.object({ current: z.number(), target: z.number() }).nullable(),
  unlockedAt: z.string().nullable(),
});
export type ProfileAchievement = z.infer<typeof ProfileAchievementSchema>;

export const ProfileAchievementsSchema = z.object({
  achievements: z.array(ProfileAchievementSchema),
  unlockedCount: z.number().int(),
  total: z.number().int(),
});
export type ProfileAchievements = z.infer<typeof ProfileAchievementsSchema>;

export const PlayerInfoSchema = z.object({
  userId: z.number().int(),
  displayName: z.string(),
  firstname: z.string().nullable(),
  lastname: z.string().nullable(),
  email: z.string().nullable(),
  avatar: z.string().nullable(),
  registeredAt: z.string(),
});
export type PlayerInfo = z.infer<typeof PlayerInfoSchema>;

export const OverallStatsSchema = z.object({
  totalGames: z.number().int(),
  /** Only games with a win/loss outcome (Minesweeper, 2048, Memory) count here. */
  totalWins: z.number().int(),
  totalLosses: z.number().int(),
  /** Wins / (wins + losses), 0–100; null when no game with an outcome was played. */
  winRate: z.number().nullable(),
  totalPlayTimeSeconds: z.number().int(),
  totalXp: z.number().int(),
  level: z.number().int(),
  achievementsUnlocked: z.number().int(),
  achievementsTotal: z.number().int(),
  /** Different games played at least once. */
  gamesPlayed: z.number().int(),
  activeDays: z.number().int(),
  recordsSet: z.number().int(),
});
export type OverallStats = z.infer<typeof OverallStatsSchema>;

export const ProfileGameStatsSchema = z.object({
  gameCode: GameCode,
  gamesPlayed: z.number().int(),
  bestScore: z.number().int(),
  averageScore: z.number().int(),
  totalLines: z.number().int(),
  maxLevel: z.number().int(),
  totalDurationSeconds: z.number().int(),
  averageDurationSeconds: z.number().int(),
  /** null for games without a win/loss outcome. */
  wins: z.number().int().nullable(),
  losses: z.number().int().nullable(),
  recordsSet: z.number().int(),
  lastPlayedAt: z.string().nullable(),
  /** Game-specific aggregates (same keys as the per-game statistics endpoint). */
  extra: z.record(z.number()),
});
export type ProfileGameStats = z.infer<typeof ProfileGameStatsSchema>;

export const PersonalRecordSchema = z.object({
  gameCode: GameCode,
  /** Records are kept per difficulty where boards differ; null = across all difficulties. */
  difficulty: z.number().int().nullable(),
  mode: z.string().nullable(),
  /** "score" = highest score wins; "duration" = fastest (won) game wins. */
  metric: z.enum(["score", "duration"]),
  score: z.number().int(),
  durationSeconds: z.number().int(),
  achievedAt: z.string(),
  /** Games played in this category up to and including the record game. */
  attempts: z.number().int(),
  resultId: z.number().int(),
  details: z.record(z.unknown()).nullable(),
});
export type PersonalRecord = z.infer<typeof PersonalRecordSchema>;

export const XpPointSchema = z.object({ date: z.string(), xp: z.number().int(), totalXp: z.number().int() });
export const ActivityDaySchema = z.object({ date: z.string(), games: z.number().int() });

export const ProfileOverviewSchema = z.object({
  player: PlayerInfoSchema,
  progress: LevelProgressSchema,
  stats: OverallStatsSchema,
  games: z.array(ProfileGameStatsSchema),
  records: z.array(PersonalRecordSchema),
  /** Most recently unlocked achievements. */
  recentAchievements: z.array(ProfileAchievementSchema),
  /** Cumulative XP per day with XP activity. */
  xpTimeline: z.array(XpPointSchema),
  /** Games per day for the last 30 days (zero-filled, oldest first). */
  activity: z.array(ActivityDaySchema),
  generatedAt: z.string(),
});
export type ProfileOverview = z.infer<typeof ProfileOverviewSchema>;

/** IANA time zone used to bucket days (charts, active days). */
const TimeZone = z.string().max(64).regex(/^(UTC|[A-Za-z]+(?:\/[A-Za-z0-9_+-]+){1,2})$/, "invalid time zone");

export const ProfileOverviewQuery = z.object({ tz: TimeZone.default("UTC") });
export type ProfileOverviewQuery = z.infer<typeof ProfileOverviewQuery>;

export const ProfileActivityQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  game: GameCode.optional(),
});
export type ProfileActivityQuery = z.infer<typeof ProfileActivityQuery>;

export const ActivityEntrySchema = z.object({
  resultId: z.number().int(),
  gameCode: GameCode,
  score: z.number().int(),
  level: z.number().int(),
  difficulty: z.number().int(),
  durationSeconds: z.number().int(),
  mode: z.string().nullable(),
  outcome: z.enum(["win", "loss"]).nullable(),
  /** XP from this game plus achievements it unlocked. */
  xpEarned: z.number().int(),
  isRecord: z.boolean(),
  details: z.record(z.unknown()).nullable(),
  createdAt: z.string(),
});
export type ActivityEntry = z.infer<typeof ActivityEntrySchema>;

export const ProfileActivityPageSchema = z.object({
  rows: z.array(ActivityEntrySchema),
  total: z.number().int(),
  page: z.number().int(),
  limit: z.number().int(),
});
export type ProfileActivityPage = z.infer<typeof ProfileActivityPageSchema>;

export const ProfileProgressSchema = z.object({
  progress: LevelProgressSchema,
  achievementsUnlocked: z.number().int(),
  totalGames: z.number().int(),
});
export type ProfileProgress = z.infer<typeof ProfileProgressSchema>;

export const XpLineSchema = z.object({
  source: z.enum(["game", "win", "performance", "difficulty", "record", "achievement"]),
  label: z.string(),
  amount: z.number().int(),
});
export type XpLine = z.infer<typeof XpLineSchema>;

/** What a finished game changed in the player's progression (returned with the saved result). */
export const ResultProgressionSchema = z.object({
  xpEarned: z.number().int(),
  breakdown: z.array(XpLineSchema),
  previousLevel: z.number().int(),
  leveledUp: z.boolean(),
  progress: LevelProgressSchema,
  /** Beat a previous personal record in this game's record category. */
  newRecord: z.boolean(),
  /** Arcade-wide and game achievements unlocked by this game (with rarity and XP). */
  newAchievements: z.array(ProfileAchievementSchema),
});
export type ResultProgression = z.infer<typeof ResultProgressionSchema>;

export const SetAvatarPresetInput = z.object({ preset: z.enum(AVATAR_PRESET_CODES) });
export type SetAvatarPresetInput = z.infer<typeof SetAvatarPresetInput>;
