/**
 * Sudoku configuration: difficulty levels, limits, scoring and the daily schedule. Tuning lives
 * here, apart from the engine logic; the backend recomputes everything from these same values.
 */

export const SUDOKU_MIN_LEVEL = 1;
export const SUDOKU_MAX_LEVEL = 5;

export interface SudokuLevel {
  level: number;
  name: string;
  /** Target range of givens (a guide; the real criterion is the technique tier). */
  minGivens: number;
  maxGivens: number;
  /** The puzzle must need at least this technique tier… */
  minTier: number;
  /** …and be solvable with techniques up to this tier. */
  maxTier: number;
  /** Mistakes that end a ranked game (null = unlimited). */
  mistakeLimit: number | null;
  /** Free hints per game. */
  hints: number;
  /** Par time (seconds) for the time multiplier. */
  parSeconds: number;
  /** "Speed Solver" threshold for this level (seconds). */
  speedSeconds: number;
  description: string;
}

/**
 * Tiers: 1 naked singles · 2 hidden singles · 3 pointing / box-line reduction ·
 * 4 naked / hidden pairs · 5 naked / hidden triples, X-Wing.
 */
export const SUDOKU_LEVELS: readonly SudokuLevel[] = [
  { level: 1, name: "Beginner", minGivens: 40, maxGivens: 45, minTier: 1, maxTier: 1, mistakeLimit: null, hints: 5, parSeconds: 6 * 60, speedSeconds: 4 * 60, description: "Лише очевидні кандидати (naked singles)" },
  { level: 2, name: "Easy", minGivens: 34, maxGivens: 39, minTier: 2, maxTier: 2, mistakeLimit: 5, hints: 4, parSeconds: 10 * 60, speedSeconds: 6 * 60, description: "Одиночні та приховані одиночні кандидати" },
  { level: 3, name: "Medium", minGivens: 28, maxGivens: 33, minTier: 2, maxTier: 3, mistakeLimit: 4, hints: 3, parSeconds: 15 * 60, speedSeconds: 9 * 60, description: "Приховані одиночні та виключення (pointing, box/line)" },
  { level: 4, name: "Hard", minGivens: 22, maxGivens: 27, minTier: 4, maxTier: 4, mistakeLimit: 3, hints: 2, parSeconds: 25 * 60, speedSeconds: 15 * 60, description: "Naked / Hidden Pairs, Pointing Pairs" },
  { level: 5, name: "Expert", minGivens: 17, maxGivens: 27, minTier: 5, maxTier: 5, mistakeLimit: 2, hints: 1, parSeconds: 40 * 60, speedSeconds: 25 * 60, description: "Naked / Hidden Triples, X-Wing" },
];

export const clampSudokuLevel = (level: number): number =>
  Math.min(SUDOKU_MAX_LEVEL, Math.max(SUDOKU_MIN_LEVEL, Math.trunc(level) || SUDOKU_MIN_LEVEL));
export const sudokuLevel = (level: number): SudokuLevel => SUDOKU_LEVELS[clampSudokuLevel(level) - 1]!;

/**
 * Modes. Classic and Daily are ranked (server session, verified, XP); Practice is played
 * entirely in the browser — unlimited mistakes and hints, never stored as a result.
 */
export const SUDOKU_MODES = {
  classic: { ranked: true, title: "Classic" },
  daily: { ranked: true, title: "Daily Sudoku" },
  practice: { ranked: false, title: "Practice" },
} as const;
export type SudokuMode = keyof typeof SUDOKU_MODES;
export const SUDOKU_RANKED_MODES = ["classic", "daily"] as const;
export type SudokuRankedMode = (typeof SUDOKU_RANKED_MODES)[number];

export const SUDOKU_CHECK_MODES = ["instant", "onDemand"] as const;
export type SudokuCheckMode = (typeof SUDOKU_CHECK_MODES)[number];

/** Undo history depth. */
export const SUDOKU_HISTORY_LIMIT = 300;

/** `Final = Base × Accuracy × Hints × Time` (rounded). Only won games score. */
export const SUDOKU_SCORING = {
  base: { 1: 100, 2: 200, 3: 350, 4: 500, 5: 750 } as Record<number, number>,
  /** Daily Sudoku has its own base (same for everybody that day) on top of the level's. */
  dailyBase: 1_000,
  accuracy: { perfect: 1.3, perMistake: 0.1, min: 0.5 },
  hints: { none: 1.2, perHint: 0.1, min: 0.5 },
  /** 1.0 at par, up to `max` at instant, down to `min` when slow. */
  time: { max: 1.5, min: 0.8, slope: 0.5 },
} as const;

export interface SudokuScoreInput {
  difficulty: number;
  mode: SudokuMode;
  won: boolean;
  mistakes: number;
  hintsUsed: number;
  durationMs: number;
}

export interface SudokuScoreBreakdown {
  base: number;
  accuracyMultiplier: number;
  hintMultiplier: number;
  timeMultiplier: number;
  score: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function sudokuScore(i: SudokuScoreInput): SudokuScoreBreakdown {
  const cfg = SUDOKU_SCORING;
  const level = sudokuLevel(i.difficulty);
  const base = i.mode === "daily" ? cfg.dailyBase + (cfg.base[level.level] ?? 0) : cfg.base[level.level] ?? 0;
  const accuracyMultiplier = round2(i.mistakes === 0 ? cfg.accuracy.perfect : Math.max(cfg.accuracy.min, 1 - cfg.accuracy.perMistake * i.mistakes));
  const hintMultiplier = round2(i.hintsUsed === 0 ? cfg.hints.none : Math.max(cfg.hints.min, 1 - cfg.hints.perHint * i.hintsUsed));
  const par = level.parSeconds * 1000;
  const timeMultiplier = round2(Math.min(cfg.time.max, Math.max(cfg.time.min, 1 + cfg.time.slope * (par - i.durationMs) / par)));
  const score = i.won && i.mode !== "practice" ? Math.round(base * accuracyMultiplier * hintMultiplier * timeMultiplier) : 0;
  return { base, accuracyMultiplier, hintMultiplier, timeMultiplier, score };
}

// --- Daily Sudoku ---------------------------------------------------------------------------

/** Difficulty of the day by UTC weekday (Sun … Sat) — the same for everybody. */
export const SUDOKU_DAILY_WEEK: readonly number[] = [3, 2, 3, 3, 4, 4, 5];

/** Calendar day in UTC, "YYYY-MM-DD". */
export const utcDateKey = (d: Date): string => d.toISOString().slice(0, 10);

export const isDateKey = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export const sudokuDailyDifficulty = (dateKey: string): number =>
  SUDOKU_DAILY_WEEK[new Date(`${dateKey}T00:00:00Z`).getUTCDay()]!;

/** Stable 32-bit seed of a day (FNV-1a over a fixed prefix + date). */
export function sudokuDailySeed(dateKey: string): number {
  let h = 0x811c9dc5;
  for (const ch of `sudoku-daily:${dateKey}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
