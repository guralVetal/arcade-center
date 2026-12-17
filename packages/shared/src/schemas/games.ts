import { z } from "zod";
import { MAX_LEVEL, MIN_LEVEL, cubeLinesEventCodec } from "../games/cube-lines/engine.js";
import { SNAKE_MAX_LEVEL, SNAKE_MIN_LEVEL, SNAKE_MODES, snakeEventCodec, type SnakeMode } from "../games/snake/engine.js";
import {
  MINESWEEPER_MAX_LEVEL,
  MINESWEEPER_MIN_LEVEL,
  MINESWEEPER_MODES,
  minesweeperEventCodec,
  type MinesweeperMode,
} from "../games/minesweeper/engine.js";
import {
  MEMORY_MAX_LEVEL,
  MEMORY_MIN_LEVEL,
  MEMORY_MODES,
  MEMORY_THEME_CODES,
  memoryEventCodec,
  type MemoryMode,
} from "../games/memory/engine.js";
import {
  SPACE_MAX_LEVEL,
  SPACE_MIN_LEVEL,
  SPACE_PLAYABLE_MODES,
  SPACE_PROGRESSIONS,
  spaceEventCodec,
  type SpaceMode,
} from "../games/space-shooter/engine.js";
import {
  TB_MAX_DIFFICULTY,
  TB_MIN_DIFFICULTY,
  TB_MODE_CODES,
  tbEventCodec,
  type TbMode,
} from "../games/tennis-breakout/engine.js";
import {
  DH_MAX_DIFFICULTY,
  DH_MIN_DIFFICULTY,
  DH_MODE_CODES,
  dhEventCodec,
  type DhMode,
} from "../games/dot-hunter/engine.js";
import { sudokuEventCodec } from "../games/sudoku/engine.js";
import { SUDOKU_CHECK_MODES, SUDOKU_MAX_LEVEL, SUDOKU_MIN_LEVEL, SUDOKU_RANKED_MODES } from "../games/sudoku/config.js";
import { simonEventCodec } from "../games/simon-says/engine.js";
import { SIMON_MAX_LEVEL, SIMON_MIN_LEVEL, SIMON_PLAYABLE_MODES } from "../games/simon-says/config.js";
import { pbEventCodec } from "../games/pinball/engine.js";
import { PB_MODE_CODES } from "../games/pinball/config.js";
import { PB_MAX_TABLE, PB_MIN_TABLE } from "../games/pinball/tables.js";
import { tdEventCodec } from "../games/tower-defense/engine.js";
import { TD_CHALLENGES, TD_DIFFICULTIES, TD_MODES } from "../games/tower-defense/config.js";
import { TD_MAP_IDS } from "../games/tower-defense/maps.js";
import { G2048_MAX_LEVEL, G2048_MIN_LEVEL, G2048_MODES, game2048EventCodec, type Game2048Mode } from "../games/g2048/engine.js";

import { GameCode } from "./game-code.js";
import { ResultProgressionSchema } from "./profile.js";

export { GameCode };

export const GameCodeParams = z.object({ gameCode: GameCode });
export type GameCodeParams = z.infer<typeof GameCodeParams>;

/** Time window used by statistics, history and leaderboards. */
export const LeaderboardPeriod = z.enum(["all", "30d", "month"]);
export type LeaderboardPeriod = z.infer<typeof LeaderboardPeriod>;
export const GamePeriod = LeaderboardPeriod;
export type GamePeriod = LeaderboardPeriod;

/** Optional filter by the difficulty chosen before the game (`game_results.difficulty`). */
const DifficultyFilter = z.coerce.number().int().min(1).max(5).optional();
/** Optional filter by the card theme / skin stored in `game_results.details.theme`. */
const ThemeFilter = z.string().regex(/^[a-z0-9]{1,24}$/i, "invalid theme").optional();
/** Optional filter by the game mode stored in `game_results.details.mode`. */
const ModeFilter = z.string().regex(/^[a-z0-9]{1,24}$/i, "invalid mode").optional();
/**
 * Ranks a leaderboard by a game-specific aggregate instead of the best score (e.g. Pinball's best
 * combo); only keys the game declares as rankable are accepted.
 */
const RankByFilter = z.string().regex(/^[a-z][a-z0-9]{0,31}$/i, "invalid ranking").optional();

// --- Sessions -------------------------------------------------------------------------

export const CubeLinesSessionInput = z.object({
  startLevel: z.number().int().min(MIN_LEVEL).max(MAX_LEVEL),
  autoLevel: z.boolean(),
});
export type CubeLinesSessionInput = z.infer<typeof CubeLinesSessionInput>;

const availableSnakeModes = (Object.keys(SNAKE_MODES) as SnakeMode[]).filter((m) => SNAKE_MODES[m].available);

export const SnakeSessionInput = z.object({
  startLevel: z.number().int().min(SNAKE_MIN_LEVEL).max(SNAKE_MAX_LEVEL),
  autoLevel: z.boolean(),
  mode: z.enum(availableSnakeModes as [SnakeMode, ...SnakeMode[]]).default("classic"),
});
export type SnakeSessionInput = z.input<typeof SnakeSessionInput>;

const availableMinesweeperModes = (Object.keys(MINESWEEPER_MODES) as MinesweeperMode[])
  .filter((m) => MINESWEEPER_MODES[m].available);

export const MinesweeperSessionInput = z.object({
  difficulty: z.number().int().min(MINESWEEPER_MIN_LEVEL).max(MINESWEEPER_MAX_LEVEL),
  questionMarks: z.boolean().default(true),
  mode: z.enum(availableMinesweeperModes as [MinesweeperMode, ...MinesweeperMode[]]).default("classic"),
});
export type MinesweeperSessionInput = z.input<typeof MinesweeperSessionInput>;

const available2048Modes = (Object.keys(G2048_MODES) as Game2048Mode[]).filter((m) => G2048_MODES[m].available);

export const Game2048SessionInput = z.object({
  difficulty: z.number().int().min(G2048_MIN_LEVEL).max(G2048_MAX_LEVEL),
  continueAfterWin: z.boolean().default(true),
  mode: z.enum(available2048Modes as [Game2048Mode, ...Game2048Mode[]]).default("classic"),
});
export type Game2048SessionInput = z.input<typeof Game2048SessionInput>;

/** Only ranked modes get a server session — Practice never reaches storage or the leaderboard. */
const rankedMemoryModes = (Object.keys(MEMORY_MODES) as MemoryMode[])
  .filter((m) => MEMORY_MODES[m].available && MEMORY_MODES[m].ranked);

export const MemorySessionInput = z.object({
  difficulty: z.number().int().min(MEMORY_MIN_LEVEL).max(MEMORY_MAX_LEVEL),
  /** Cosmetic: which symbols the cards show. Doesn't affect the deal or the score. */
  theme: z.enum(MEMORY_THEME_CODES).default("emojis"),
  mode: z.enum(rankedMemoryModes as [MemoryMode, ...MemoryMode[]]).default("classic"),
});
export type MemorySessionInput = z.input<typeof MemorySessionInput>;

export const SpaceShooterSessionInput = z.object({
  difficulty: z.number().int().min(SPACE_MIN_LEVEL).max(SPACE_MAX_LEVEL),
  mode: z.enum(SPACE_PLAYABLE_MODES as [SpaceMode, ...SpaceMode[]]).default("classic"),
  /** Manual keeps the chosen difficulty; Progressive raises it after every boss. */
  progression: z.enum(SPACE_PROGRESSIONS).default("manual"),
});
export type SpaceShooterSessionInput = z.input<typeof SpaceShooterSessionInput>;

export const TennisBreakoutSessionInput = z.object({
  /** 1 Easy · 2 Normal · 3 Hard. */
  difficulty: z.number().int().min(TB_MIN_DIFFICULTY).max(TB_MAX_DIFFICULTY),
  mode: z.enum(TB_MODE_CODES as [TbMode, ...TbMode[]]).default("classic"),
});
export type TennisBreakoutSessionInput = z.input<typeof TennisBreakoutSessionInput>;

export const DotHunterSessionInput = z.object({
  /** 1 Easy · 2 Normal · 3 Hard. */
  difficulty: z.number().int().min(DH_MIN_DIFFICULTY).max(DH_MAX_DIFFICULTY),
  mode: z.enum(DH_MODE_CODES as [DhMode, ...DhMode[]]).default("classic"),
});
export type DotHunterSessionInput = z.input<typeof DotHunterSessionInput>;

/**
 * Ranked Sudoku only (Practice never gets a session). The puzzle is NOT accepted from the
 * client: the server generates it (Daily: from the UTC date) and stores it in the settings.
 * For Daily the difficulty is ignored — it is the day's.
 */
export const SudokuSessionInput = z.object({
  difficulty: z.number().int().min(SUDOKU_MIN_LEVEL).max(SUDOKU_MAX_LEVEL).default(SUDOKU_MIN_LEVEL),
  mode: z.enum(SUDOKU_RANKED_MODES).default("classic"),
  checkMode: z.enum(SUDOKU_CHECK_MODES).default("instant"),
  autoRemoveNotes: z.boolean().default(true),
});
export type SudokuSessionInput = z.input<typeof SudokuSessionInput>;

/** What a Sudoku session stores (input + the server-generated puzzle). */
export const SudokuStoredSettings = SudokuSessionInput.extend({
  puzzle: z.string().regex(/^[0-9]{81}$/),
  givens: z.number().int(),
  tier: z.number().int(),
  /** Daily Sudoku: the UTC day the puzzle belongs to. */
  dailyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type SudokuStoredSettings = z.infer<typeof SudokuStoredSettings>;

export const SimonSaysSessionInput = z.object({
  /** 1 Beginner · 2 Easy · 3 Medium · 4 Hard · 5 Expert (six buttons). */
  difficulty: z.number().int().min(SIMON_MIN_LEVEL).max(SIMON_MAX_LEVEL),
  mode: z.enum(SIMON_PLAYABLE_MODES).default("classic"),
});
export type SimonSaysSessionInput = z.input<typeof SimonSaysSessionInput>;

export const PinballSessionInput = z.object({
  /** Table 1 Neon City · 2 Space Adventure · 3 Wild West · 4 Cyber Arena · 5 Treasure Island. */
  table: z.number().int().min(PB_MIN_TABLE).max(PB_MAX_TABLE),
  mode: z.enum(PB_MODE_CODES).default("classic"),
});
export type PinballSessionInput = z.input<typeof PinballSessionInput>;

export const TowerDefenseSessionInput = z.object({
  mode: z.enum(TD_MODES).default("classic"),
  difficulty: z.enum(TD_DIFFICULTIES).default("normal"),
  mapId: z.enum(TD_MAP_IDS).default("green-valley"),
  /** Challenge Mode only: which challenge. */
  challengeId: z.enum(TD_CHALLENGES.map((c) => c.id) as [string, ...string[]]).optional(),
}).refine((s) => (s.mode === "challenge") === (s.challengeId !== undefined), {
  message: "challengeId is required in Challenge Mode and only there",
  path: ["challengeId"],
});
export type TowerDefenseSessionInput = z.input<typeof TowerDefenseSessionInput>;

export const GameSessionSchema = z.object({
  sessionId: z.string().uuid(),
  gameCode: GameCode,
  seed: z.number().int().nonnegative(),
  settings: z.record(z.unknown()),
  startedAt: z.string(),
});
export type GameSession = z.infer<typeof GameSessionSchema>;

// --- Results --------------------------------------------------------------------------

/** Max ~200k events — far beyond any human game, keeps the payload bounded. */
const MAX_EVENTS_LENGTH = 2_000_000;

export const CubeLinesResultInput = z.object({
  sessionId: z.string().uuid(),
  /** Compact replay log produced by `encodeEvents`. */
  events: z.string().max(MAX_EVENTS_LENGTH).regex(cubeLinesEventCodec.alphabet, "invalid event log"),
  /** What the client believes the outcome is — must match the server replay exactly. */
  claimed: z.object({
    score: z.number().int().nonnegative(),
    lines: z.number().int().nonnegative(),
    level: z.number().int().min(MIN_LEVEL).max(MAX_LEVEL),
    durationMs: z.number().int().nonnegative(),
  }),
});
export type CubeLinesResultInput = z.infer<typeof CubeLinesResultInput>;

export const SnakeResultInput = z.object({
  sessionId: z.string().uuid(),
  events: z.string().max(MAX_EVENTS_LENGTH).regex(snakeEventCodec.alphabet, "invalid event log"),
  claimed: z.object({
    score: z.number().int().nonnegative(),
    level: z.number().int().min(SNAKE_MIN_LEVEL).max(SNAKE_MAX_LEVEL),
    durationMs: z.number().int().nonnegative(),
    foodEaten: z.number().int().nonnegative(),
    bonusEaten: z.number().int().nonnegative(),
    maxLength: z.number().int().positive(),
  }),
});
export type SnakeResultInput = z.infer<typeof SnakeResultInput>;

export const MinesweeperResultInput = z.object({
  sessionId: z.string().uuid(),
  events: z.string().max(MAX_EVENTS_LENGTH).regex(minesweeperEventCodec.alphabet, "invalid event log"),
  claimed: z.object({
    score: z.number().int().nonnegative(),
    won: z.boolean(),
    level: z.number().int().min(MINESWEEPER_MIN_LEVEL).max(MINESWEEPER_MAX_LEVEL),
    durationMs: z.number().int().nonnegative(),
    revealed: z.number().int().nonnegative(),
    flags: z.number().int().nonnegative(),
  }),
});
export type MinesweeperResultInput = z.infer<typeof MinesweeperResultInput>;

export const Game2048ResultInput = z.object({
  sessionId: z.string().uuid(),
  events: z.string().max(MAX_EVENTS_LENGTH).regex(game2048EventCodec.alphabet, "invalid event log"),
  claimed: z.object({
    score: z.number().int().nonnegative(),
    level: z.number().int().min(G2048_MIN_LEVEL).max(G2048_MAX_LEVEL),
    durationMs: z.number().int().nonnegative(),
    maxTile: z.number().int().nonnegative(),
    moves: z.number().int().nonnegative(),
    merges: z.number().int().nonnegative(),
    hintsUsed: z.number().int().nonnegative(),
    undosUsed: z.number().int().nonnegative(),
    won: z.boolean(),
  }),
});
export type Game2048ResultInput = z.infer<typeof Game2048ResultInput>;

export const MemoryResultInput = z.object({
  sessionId: z.string().uuid(),
  events: z.string().max(MAX_EVENTS_LENGTH).regex(memoryEventCodec.alphabet, "invalid event log"),
  claimed: z.object({
    score: z.number().int().nonnegative(),
    won: z.boolean(),
    level: z.number().int().min(MEMORY_MIN_LEVEL).max(MEMORY_MAX_LEVEL),
    durationMs: z.number().int().nonnegative(),
    pairs: z.number().int().positive(),
    moves: z.number().int().nonnegative(),
    matches: z.number().int().nonnegative(),
    misses: z.number().int().nonnegative(),
    maxCombo: z.number().int().nonnegative(),
    hintsUsed: z.number().int().nonnegative(),
  }),
});
export type MemoryResultInput = z.infer<typeof MemoryResultInput>;

export const SpaceShooterResultInput = z.object({
  sessionId: z.string().uuid(),
  events: z.string().max(MAX_EVENTS_LENGTH).regex(spaceEventCodec.alphabet, "invalid event log"),
  claimed: z.object({
    score: z.number().int().nonnegative(),
    level: z.number().int().min(SPACE_MIN_LEVEL).max(SPACE_MAX_LEVEL),
    durationMs: z.number().int().nonnegative(),
    maxWave: z.number().int().nonnegative(),
    asteroidsDestroyed: z.number().int().nonnegative(),
    enemiesDestroyed: z.number().int().nonnegative(),
    bossesDefeated: z.number().int().nonnegative(),
    bonusesCollected: z.number().int().nonnegative(),
    damageTaken: z.number().int().nonnegative(),
    maxCombo: z.number().int().positive(),
    livesLost: z.number().int().nonnegative(),
    weaponsMask: z.number().int().nonnegative(),
  }),
});
export type SpaceShooterResultInput = z.infer<typeof SpaceShooterResultInput>;

export const TennisBreakoutResultInput = z.object({
  sessionId: z.string().uuid(),
  events: z.string().max(MAX_EVENTS_LENGTH).regex(tbEventCodec.alphabet, "invalid event log"),
  claimed: z.object({
    score: z.number().int().nonnegative(),
    level: z.number().int().positive(),
    durationMs: z.number().int().nonnegative(),
    victory: z.boolean(),
    bricksDestroyed: z.number().int().nonnegative(),
    levelsCompleted: z.number().int().nonnegative(),
    perfectLevels: z.number().int().nonnegative(),
    livesLost: z.number().int().nonnegative(),
    livesRemaining: z.number().int().nonnegative(),
    bonusesCollected: z.number().int().nonnegative(),
    maxCombo: z.number().int().positive(),
    fastestLevelMs: z.number().int().nonnegative(),
  }),
});
export type TennisBreakoutResultInput = z.infer<typeof TennisBreakoutResultInput>;

export const DotHunterResultInput = z.object({
  sessionId: z.string().uuid(),
  events: z.string().max(MAX_EVENTS_LENGTH).regex(dhEventCodec.alphabet, "invalid event log"),
  claimed: z.object({
    score: z.number().int().nonnegative(),
    level: z.number().int().positive(),
    durationMs: z.number().int().nonnegative(),
    victory: z.boolean(),
    levelsCompleted: z.number().int().nonnegative(),
    livesLost: z.number().int().nonnegative(),
    livesRemaining: z.number().int().nonnegative(),
    dotsCollected: z.number().int().nonnegative(),
    powerPelletsCollected: z.number().int().nonnegative(),
    ghostsEaten: z.number().int().nonnegative(),
    bonusesCollected: z.number().int().nonnegative(),
    maxGhostCombo: z.number().int().nonnegative(),
    perfectLevels: z.number().int().nonnegative(),
    perfectCollections: z.number().int().nonnegative(),
  }),
});
export type DotHunterResultInput = z.infer<typeof DotHunterResultInput>;

export const SudokuResultInput = z.object({
  sessionId: z.string().uuid(),
  events: z.string().max(MAX_EVENTS_LENGTH).regex(sudokuEventCodec.alphabet, "invalid event log"),
  claimed: z.object({
    score: z.number().int().nonnegative(),
    level: z.number().int().min(SUDOKU_MIN_LEVEL).max(SUDOKU_MAX_LEVEL),
    durationMs: z.number().int().nonnegative(),
    won: z.boolean(),
    mistakes: z.number().int().nonnegative(),
    hintsUsed: z.number().int().nonnegative(),
    moves: z.number().int().nonnegative(),
  }),
});
export type SudokuResultInput = z.infer<typeof SudokuResultInput>;

export const SimonSaysResultInput = z.object({
  sessionId: z.string().uuid(),
  events: z.string().max(MAX_EVENTS_LENGTH).regex(simonEventCodec.alphabet, "invalid event log"),
  claimed: z.object({
    score: z.number().int().nonnegative(),
    level: z.number().int().positive(),
    durationMs: z.number().int().nonnegative(),
    victory: z.boolean(),
    roundsCompleted: z.number().int().nonnegative(),
    maxSequence: z.number().int().nonnegative(),
    mistakes: z.number().int().nonnegative(),
    maxCombo: z.number().int().nonnegative(),
    correctPresses: z.number().int().nonnegative(),
    avgReactionMs: z.number().int().nonnegative(),
    fastestReactionMs: z.number().int().nonnegative(),
  }),
});
export type SimonSaysResultInput = z.infer<typeof SimonSaysResultInput>;

const count = () => z.number().int().nonnegative();

export const PinballResultInput = z.object({
  sessionId: z.string().uuid(),
  events: z.string().max(MAX_EVENTS_LENGTH).regex(pbEventCodec.alphabet, "invalid event log"),
  /** Every number is recomputed by the server's replay and must match exactly. */
  claimed: z.object({
    score: count(),
    level: z.number().int().positive(),
    durationMs: count(),
    victory: z.boolean(),
    ballsPlayed: count(),
    ballsLost: count(),
    bumpersHit: count(),
    targetsHit: count(),
    rampsCompleted: count(),
    missionsCompleted: count(),
    maxCombo: count(),
    maxComboChain: count(),
    extraBalls: count(),
  }),
});
export type PinballResultInput = z.infer<typeof PinballResultInput>;

export const TowerDefenseResultInput = z.object({
  sessionId: z.string().uuid(),
  events: z.string().max(MAX_EVENTS_LENGTH).regex(tdEventCodec.alphabet, "invalid event log"),
  /** Every value is recomputed by the server's replay and must match exactly. */
  claimed: z.object({
    score: count(),
    level: z.number().int().positive(),
    durationMs: count(),
    victory: z.boolean(),
    wavesCompleted: count(),
    maxWave: count(),
    enemiesKilled: count(),
    bossesKilled: count(),
    enemiesEscaped: count(),
    towersBuilt: count(),
    towersUpgraded: count(),
    towersSold: count(),
    goldEarned: count(),
    goldSpent: count(),
    baseHealthRemaining: count(),
  }),
});
export type TowerDefenseResultInput = z.infer<typeof TowerDefenseResultInput>;

/** Union of every game's result payload (what the shared submit endpoint accepts). */
export type GameResultInput =
  | CubeLinesResultInput | SnakeResultInput | MinesweeperResultInput | Game2048ResultInput | MemoryResultInput
  | SpaceShooterResultInput | TennisBreakoutResultInput | DotHunterResultInput | SudokuResultInput | SimonSaysResultInput | PinballResultInput | TowerDefenseResultInput;

// --- Resumable games (in-progress state, separate from final results) -------------------

/** Saved progress of an unfinished game: its replay log so far + game time. */
export const GameProgressInput = z.object({
  sessionId: z.string().uuid(),
  events: z.string().max(MAX_EVENTS_LENGTH).regex(/^[a-z0-9.:]*$/, "invalid event log"),
  elapsedMs: z.number().int().nonnegative(),
});
export type GameProgressInput = z.infer<typeof GameProgressInput>;

export const GameProgressSchema = z.object({
  events: z.string(),
  elapsedMs: z.number().int(),
  /** Summary for the "continue?" prompt (recomputed by the server from the log). */
  summary: z.record(z.unknown()),
  updatedAt: z.string(),
});
export type GameProgress = z.infer<typeof GameProgressSchema>;

export const ActiveGameSessionSchema = z.object({
  sessionId: z.string().uuid(),
  gameCode: z.string(),
  seed: z.number().int(),
  settings: z.record(z.unknown()),
  startedAt: z.string(),
  progress: GameProgressSchema.nullable(),
});
export type ActiveGameSession = z.infer<typeof ActiveGameSessionSchema>;

export const GameResultRowSchema = z.object({
  id: z.number().int(),
  gameCode: GameCode,
  score: z.number().int(),
  level: z.number().int(),
  linesCleared: z.number().int(),
  difficulty: z.number().int(),
  durationSeconds: z.number().int(),
  details: z.record(z.unknown()).nullable(),
  createdAt: z.string(),
});
export type GameResultRow = z.infer<typeof GameResultRowSchema>;

export const GameResultsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  period: LeaderboardPeriod.default("all"),
  difficulty: DifficultyFilter,
  theme: ThemeFilter,
  mode: ModeFilter,
});
export type GameResultsQuery = z.infer<typeof GameResultsQuery>;

export const GameResultsPageSchema = z.object({
  rows: z.array(GameResultRowSchema),
  total: z.number().int(),
});
export type GameResultsPage = z.infer<typeof GameResultsPageSchema>;

// --- Achievements ---------------------------------------------------------------------

export const AchievementSchema = z.object({
  code: z.string(),
  title: z.string(),
  description: z.string(),
  icon: z.string(),
  unlocked: z.boolean(),
  unlockedAt: z.string().nullable(),
});
export type Achievement = z.infer<typeof AchievementSchema>;

export const GameAchievementsSchema = z.object({
  gameCode: GameCode,
  achievements: z.array(AchievementSchema),
  unlockedCount: z.number().int(),
  total: z.number().int(),
});
export type GameAchievements = z.infer<typeof GameAchievementsSchema>;

export const SavedGameResultSchema = z.object({
  result: GameResultRowSchema,
  isPersonalBest: z.boolean(),
  previousBest: z.number().int(),
  /** Achievements unlocked by this very result. */
  newAchievements: z.array(AchievementSchema),
  /** XP, level and Arcade achievements changed by this result (player profile). */
  progression: ResultProgressionSchema.optional(),
});
export type SavedGameResult = z.infer<typeof SavedGameResultSchema>;

// --- Statistics -----------------------------------------------------------------------

export const GameStatisticsQuery = z.object({
  period: LeaderboardPeriod.default("all"),
  difficulty: DifficultyFilter,
  theme: ThemeFilter,
  mode: ModeFilter,
});

/** Aggregates for one difficulty (same fields as the totals). */
export const DifficultyStatsSchema = z.object({
  difficulty: z.number().int(),
  gamesPlayed: z.number().int(),
  bestScore: z.number().int(),
  averageScore: z.number().int(),
  averageDurationSeconds: z.number().int(),
  extra: z.record(z.number()),
});
export type DifficultyStats = z.infer<typeof DifficultyStatsSchema>;
export type GameStatisticsQuery = z.infer<typeof GameStatisticsQuery>;

export const GameStatisticsSchema = z.object({
  gameCode: GameCode,
  period: LeaderboardPeriod,
  gamesPlayed: z.number().int(),
  bestScore: z.number().int(),
  averageScore: z.number().int(),
  totalLines: z.number().int(),
  maxLevel: z.number().int(),
  totalDurationSeconds: z.number().int(),
  averageDurationSeconds: z.number().int(),
  /** Game-specific aggregates (e.g. `quads` for CubeLines, `maxLength` for Snake). */
  extra: z.record(z.number()),
  /** Most recent results first. */
  recent: z.array(GameResultRowSchema),
  /** Same aggregates split by the difficulty chosen before each game. */
  byDifficulty: z.array(DifficultyStatsSchema),
});
export type GameStatistics = z.infer<typeof GameStatisticsSchema>;

// --- Leaderboard ----------------------------------------------------------------------

export const LeaderboardQuery = z.object({
  period: LeaderboardPeriod.default("all"),
  limit: z.coerce.number().int().refine((n) => n === 10 || n === 100, "limit must be 10 or 100").default(10),
  difficulty: DifficultyFilter,
  mode: ModeFilter,
  rankBy: RankByFilter,
});
export type LeaderboardQuery = z.infer<typeof LeaderboardQuery>;

export const LeaderboardMeQuery = z.object({
  period: LeaderboardPeriod.default("all"), difficulty: DifficultyFilter, mode: ModeFilter, rankBy: RankByFilter,
});
export type LeaderboardMeQuery = z.infer<typeof LeaderboardMeQuery>;

export const LeaderboardEntrySchema = z.object({
  rank: z.number().int(),
  userId: z.number().int(),
  displayName: z.string(),
  avatar: z.string().nullable(),
  bestScore: z.number().int(),
  gamesPlayed: z.number().int(),
  maxLevel: z.number().int(),
  /** Game-specific per-player aggregates (e.g. `maxLength` for Snake). */
  extra: z.record(z.number()),
  isMe: z.boolean(),
});
export type LeaderboardEntry = z.infer<typeof LeaderboardEntrySchema>;

export const LeaderboardSchema = z.object({
  period: LeaderboardPeriod,
  entries: z.array(LeaderboardEntrySchema),
  totalPlayers: z.number().int(),
});
export type Leaderboard = z.infer<typeof LeaderboardSchema>;

export const LeaderboardMeSchema = z.object({
  period: LeaderboardPeriod,
  entry: LeaderboardEntrySchema.nullable(),
  totalPlayers: z.number().int(),
});
export type LeaderboardMe = z.infer<typeof LeaderboardMeSchema>;

/** Fields every game's result payload shares; the rest is validated by the game's verifier. */
export const GameResultEnvelope = z.object({ sessionId: z.string().uuid() }).passthrough();
export type GameResultEnvelope = z.infer<typeof GameResultEnvelope>;

// --- Sudoku: Daily challenge -------------------------------------------------------------

export const SUDOKU_DAILY_STATUSES = ["available", "in_progress", "completed", "failed", "used", "missed"] as const;
export type SudokuDailyStatus = (typeof SUDOKU_DAILY_STATUSES)[number];

export const SudokuDailyQuery = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export const SudokuCalendarQuery = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
});

export const SudokuDailyResultSchema = z.object({
  score: z.number().int(),
  won: z.boolean(),
  durationMs: z.number().int(),
  mistakes: z.number().int(),
  hintsUsed: z.number().int(),
});
export type SudokuDailyResult = z.infer<typeof SudokuDailyResultSchema>;

export const SudokuDailyInfoSchema = z.object({
  date: z.string(),
  today: z.boolean(),
  difficulty: z.number().int(),
  status: z.enum(SUDOKU_DAILY_STATUSES),
  result: SudokuDailyResultSchema.nullable(),
  /** Rank among the day's solvers (fastest first), null when not solved. */
  rank: z.number().int().nullable(),
  totalPlayers: z.number().int(),
  leaderboard: z.array(LeaderboardEntrySchema),
});
export type SudokuDailyInfo = z.infer<typeof SudokuDailyInfoSchema>;

export const SudokuCalendarSchema = z.object({
  month: z.string(),
  today: z.string(),
  days: z.array(z.object({
    date: z.string(),
    difficulty: z.number().int(),
    status: z.enum(SUDOKU_DAILY_STATUSES),
    result: SudokuDailyResultSchema.nullable(),
  })),
});
export type SudokuCalendar = z.infer<typeof SudokuCalendarSchema>;
