import type { GameCode } from "@pkg/shared";

/**
 * XP rewards for finished games. Tuning lives here, apart from the awarding logic
 * (`rewards.ts`); achievement rewards are per rarity in `ACHIEVEMENT_XP_BY_RARITY` (shared).
 * Everything is computed on the server from verified results — the client never sends XP.
 */
export const XP_CONFIG = {
  /** Any finished (verified) game. */
  gameCompleted: 10,
  /**
   * Games shorter than this with zero score earn nothing — starting and instantly losing
   * games must not farm XP.
   */
  minDurationSeconds: 10,
  /** Extra for a won game (games that have a win/loss outcome). */
  win: 15,
  /** Performance XP = floor(score / scorePerXp), capped. */
  performance: {
    cap: 40,
    scorePerXp: { "cube-lines": 250, snake: 15, minesweeper: 50, "2048": 300, memory: 60, "space-shooter": 500, "tennis-breakout": 1_000, "dot-hunter": 500, sudoku: 25, "simon-says": 150, pinball: 2_500, "tower-defense": 2_000 } satisfies Record<GameCode, number>,
  },
  /** Game XP (completion + win + performance) × (1 + step × (difficulty − 1)), difficulty 1–5. */
  difficultyStep: 0.15,
  maxDifficulty: 5,
  /** Beating a previous personal record (not added to the difficulty multiplier). */
  newRecord: 25,
  /** Score at which a game counts for the "High Score" Arcade achievement. */
  highScore: { "cube-lines": 10_000, snake: 500, minesweeper: 2_000, "2048": 10_000, memory: 3_000, "space-shooter": 25_000, "tennis-breakout": 50_000, "dot-hunter": 30_000, sudoku: 1_000, "simon-says": 10_000, pinball: 100_000, "tower-defense": 100_000 } satisfies Record<GameCode, number>,
} as const;

export type XpConfig = typeof XP_CONFIG;
