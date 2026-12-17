import type { SQL } from "drizzle-orm";
import { GAME_ACHIEVEMENTS, type AchievementDefinition, type GameCode } from "@pkg/shared";
import { cubeLinesDefinition } from "./cube-lines.js";
import { snakeDefinition } from "./snake.js";
import { minesweeperDefinition } from "./minesweeper.js";
import { game2048Definition } from "./g2048.js";
import { memoryDefinition } from "./memory.js";
import { spaceShooterDefinition } from "./space-shooter.js";
import { tennisBreakoutDefinition } from "./tennis-breakout.js";
import { dotHunterDefinition } from "./dot-hunter.js";
import { sudokuDefinition } from "./sudoku.js";
import { simonSaysDefinition } from "./simon-says.js";
import { pinballDefinition } from "./pinball.js";
import { towerDefenseDefinition } from "./tower-defense.js";
import type { GamesQueries } from "./queries.js";

/** A stored session as the verifier sees it. */
export interface SessionForVerification {
  id: string;
  seed: number;
  settings: unknown;
  startedAt: Date;
}

/** Outcome of a successful server-side verification — what gets written to `game_results`. */
export interface VerifiedResult {
  score: number;
  level: number;
  linesCleared: number;
  difficulty: number;
  durationSeconds: number;
  details: Record<string, unknown>;
}

/**
 * Everything game-specific lives behind this interface; sessions, storage, statistics,
 * leaderboards and achievements are shared. Adding a game = implement a definition + add its
 * code to `GameCode` (+ its achievements to `GAME_ACHIEVEMENTS`).
 */
export interface GameDefinition {
  code: GameCode;
  /** Validates the "start game" body and returns the settings stored with the session. */
  parseSessionSettings(body: unknown): Record<string, unknown>;
  /**
   * Server-side preparation of a new session (after the settings are parsed): e.g. generate the
   * puzzle from the seed, or replace the seed (a daily challenge uses the day's seed). May refuse
   * with an HttpError (e.g. the daily attempt was already used).
   */
  prepareSession?(ctx: PrepareSessionContext): Promise<{ seed: number; settings: Record<string, unknown> }>;
  /** Validates/replays a submitted result. Throws BadRequestError when it can't be trusted. */
  verifyResult(session: SessionForVerification, body: unknown, now: Date): VerifiedResult;
  /** Extra per-user aggregates for the statistics endpoint (SQL over `game_results`). */
  extraStats: Record<string, SQL<number>>;
  /** Extra per-player aggregates shown in the leaderboard (SQL over `game_results`). */
  leaderboardExtras: Record<string, SQL<number>>;
  /**
   * Which results count for the leaderboard rank (e.g. only won Minesweeper games). Omitted →
   * every result counts. Games played is still counted over all results.
   */
  rankFilter?: SQL<boolean>;
  /**
   * Keys of `leaderboardExtras` that break ties between equal best scores, in order; a smaller
   * value ranks higher (e.g. best time, then fewest moves).
   */
  rankTieBreakers?: string[];
  /**
   * Keys of `leaderboardExtras` the leaderboard may alternatively be ranked by (`?rankBy=`),
   * larger is better — e.g. best combo. Omitted → only the score ranking exists.
   */
  rankByExtras?: string[];
  /** How this game feeds the Arcade progression (profile: XP, records, win/loss). */
  progression: GameProgression;
  /** How long after start a result may still be submitted (default 24 h). */
  sessionMaxAgeMs?: number;
  /**
   * Games that can be saved and resumed later. Starting a new game abandons the previous
   * unfinished one (one active game per player); progress is stored apart from results.
   */
  resumable?: {
    /**
     * Settings key that splits active games into independent slots (e.g. "mode": a Classic and
     * a Daily game can both be unfinished). Omitted → one active game per player.
     */
    slotKey?: string;
    /**
     * Validates an in-progress replay log (it must replay cleanly and not be finished) and
     * returns a summary for the "continue?" prompt. Throws BadRequestError otherwise.
     */
    restoreProgress(session: SessionForVerification, events: string, elapsedMs: number, now: Date): Record<string, unknown>;
  };
}

export interface PrepareSessionContext {
  userId: number;
  seed: number;
  settings: Record<string, unknown>;
  now: Date;
  q: GamesQueries;
}

/**
 * Game-specific rules of the shared progression system, expressed as SQL over `game_results`
 * so the same rule drives live processing, backfill, records and statistics.
 */
export interface GameProgression {
  /** A won game. Omitted → the game has no win/loss outcome (it counts in neither). */
  won?: SQL<boolean>;
  /**
   * A lost game, for games where only some results have an outcome (e.g. a mode without a win
   * condition). Omitted → every game that isn't won is lost.
   */
  lost?: SQL<boolean>;
  /** A flawless game, for games that have such a notion ("Perfect Game"). */
  perfect?: SQL<boolean>;
  /** Personal record category of this game. */
  record: {
    /** "score": highest score; "duration": fastest game. */
    metric: "score" | "duration";
    /** Different difficulties are different boards — keep a record per difficulty. */
    perDifficulty: boolean;
    /** Only these results can hold a record (e.g. won games). Omitted → every result. */
    eligible?: SQL<boolean>;
  };
}

export const gameDefinitions: Record<GameCode, GameDefinition> = {
  "cube-lines": cubeLinesDefinition,
  snake: snakeDefinition,
  minesweeper: minesweeperDefinition,
  "2048": game2048Definition,
  memory: memoryDefinition,
  "space-shooter": spaceShooterDefinition,
  "tennis-breakout": tennisBreakoutDefinition,
  "dot-hunter": dotHunterDefinition,
  sudoku: sudokuDefinition,
  "simon-says": simonSaysDefinition,
  pinball: pinballDefinition,
  "tower-defense": towerDefenseDefinition,
};

export const getGameDefinition = (code: GameCode): GameDefinition => gameDefinitions[code];

export const getGameAchievements = (code: GameCode): readonly AchievementDefinition[] => GAME_ACHIEVEMENTS[code];
