/**
 * Tennis Breakout balance tables. Everything tunable (field, racket, ball, bricks, bonuses,
 * difficulties, scoring) lives here, apart from the simulation in `engine.ts` and the level
 * layouts in `levels.ts`.
 *
 * Determinism: the engine only uses + − × ÷, `Math.sqrt` and rounding on these numbers (all
 * exactly specified by IEEE 754 / ECMAScript), so the browser and the server replay produce
 * bit-identical games. Never use `Math.sin`, `Math.cos`, `Math.atan2`, `Math.hypot` or `**` with
 * fractional exponents in the simulation — their precision is engine-dependent.
 */

// --- Field & clock ---------------------------------------------------------------------------

/** Logical size of the play field (the canvas scales it to the screen). */
export const TB_WIDTH = 800;
export const TB_HEIGHT = 600;
/** The simulation runs at exactly 60 ticks per second of game time. */
export const TB_TICKS_PER_SECOND = 60;

// --- Racket & ball ----------------------------------------------------------------------------

export const TB_RACKET = {
  /** Centre line of the racket's hitting band. */
  y: 556,
  /** Height of the hitting band. */
  height: 14,
  /** Keyboard speed (px per tick). */
  keySpeed: 11,
  /** Mouse / finger: the racket chases the pointer at most this fast (px per tick). */
  pointerSpeed: 24,
  /** Width changes (bonuses) animate at this many px per tick. */
  resizeSpeed: 3,
  minWidth: 56,
  maxWidth: 210,
  /** Hit animation length (ticks). */
  hitTicks: 10,
} as const;

export const TB_BALL = {
  radius: 8,
  /** Absolute speed limits (px per tick). */
  maxSpeed: 13,
  minSpeed: 3,
  /** A ball never moves more than this per collision sub-step (no tunnelling). */
  maxStep: 4,
  maxBalls: 6,
  /** Horizontal share of the speed at the racket's edge (≈ 59° from vertical). */
  maxAngle: 0.86,
  /** Launch direction: horizontal share of the speed. */
  launchAngle: 0.35,
  /** Vertical share of the speed never drops below this (no endless horizontal rallies). */
  minVertical: 0.3,
  /** Every racket hit speeds the ball up a little during a level, up to `rampMax`. */
  rampPerHit: 0.04,
  rampMax: 1.2,
} as const;

/** Rotation used to split a ball for Multi Ball (±25°), literal values for determinism. */
export const TB_SPLIT_ROTATION = { cos: 0.906308, sin: 0.422618 } as const;

// --- Bricks -----------------------------------------------------------------------------------

export const TB_GRID = {
  cols: 12,
  maxRows: 9,
  brickWidth: 58,
  brickHeight: 22,
  gap: 4,
  left: 30,
  top: 64,
} as const;

export const TB_BRICK_TYPES = [
  "basic", "advanced", "strong", "hard", "bonus", "special", "explosive", "mystery", "steel",
] as const;
export type TbBrickType = (typeof TB_BRICK_TYPES)[number];

export interface TbBrickInfo {
  title: string;
  description: string;
  /** Layout character in `levels.ts`. */
  char: string;
  color: string;
  /** Hits needed (before the difficulty adjustment). */
  hp: number;
  points: number;
  /** Must be destroyed to finish the level (steel only breaks under a Fire Ball). */
  required: boolean;
  /** The difficulty's hit-point adjustment applies (multi-hit bricks only). */
  scalesWithDifficulty: boolean;
}

export const TB_BRICKS: Record<TbBrickType, TbBrickInfo> = {
  basic: { title: "Basic", description: "Звичайний блок", char: "g", color: "#22c55e", hp: 1, points: 10, required: true, scalesWithDifficulty: false },
  advanced: { title: "Advanced", description: "Більше очок", char: "y", color: "#facc15", hp: 1, points: 20, required: true, scalesWithDifficulty: false },
  strong: { title: "Strong", description: "Витримує 2 удари", char: "o", color: "#f97316", hp: 2, points: 30, required: true, scalesWithDifficulty: true },
  hard: { title: "Hard", description: "Витримує 3 удари", char: "r", color: "#ef4444", hp: 3, points: 50, required: true, scalesWithDifficulty: true },
  bonus: { title: "Bonus", description: "Завжди залишає бонус", char: "b", color: "#3b82f6", hp: 1, points: 40, required: true, scalesWithDifficulty: false },
  special: { title: "Special", description: "Міцний блок з великою нагородою", char: "p", color: "#a855f7", hp: 2, points: 60, required: true, scalesWithDifficulty: true },
  explosive: { title: "Explosive", description: "Вибухає та знищує сусідні блоки", char: "x", color: "#fb7185", hp: 1, points: 40, required: true, scalesWithDifficulty: false },
  mystery: { title: "Mystery", description: "Випадковий ефект після руйнування", char: "?", color: "#14b8a6", hp: 1, points: 50, required: true, scalesWithDifficulty: false },
  steel: { title: "Indestructible", description: "Ламається лише від Fire Ball", char: "s", color: "#94a3b8", hp: 1, points: 100, required: false, scalesWithDifficulty: false },
};

export const TB_BRICK_BY_CHAR: Record<string, TbBrickType> = Object.fromEntries(
  TB_BRICK_TYPES.map((t) => [TB_BRICKS[t].char, t]),
);

/** Moving rows slide sideways at this speed (px per tick) + `perLevel` × level. */
export const TB_MOVING = { speed: 0.8, perLevel: 0.06, maxSpeed: 2.4 } as const;

// --- Difficulties -----------------------------------------------------------------------------

export const TB_MIN_DIFFICULTY = 1;
export const TB_MAX_DIFFICULTY = 3;

export interface TbDifficulty {
  level: number;
  code: "easy" | "normal" | "hard";
  name: string;
  description: string;
  /** Ball speed on level 1 (px per tick) and its growth per level. */
  ballSpeed: number;
  speedStep: number;
  racketWidth: number;
  lives: number;
  /** Chance that an ordinary brick drops a bonus. */
  dropChance: number;
  /** Added to the hit points of multi-hit bricks (strong, hard, special). */
  hpDelta: number;
  /** Weight multiplier of the harmful bonuses (Small Racket, Fast Ball). */
  harmfulWeight: number;
}

export const TB_DIFFICULTIES: readonly TbDifficulty[] = [
  {
    level: 1, code: "easy", name: "Easy", description: "Повільний м'яч, широка ракетка, 5 життів, більше бонусів",
    ballSpeed: 4.5, speedStep: 0.35, racketWidth: 130, lives: 5, dropChance: 0.22, hpDelta: -1, harmfulWeight: 0.4,
  },
  {
    level: 2, code: "normal", name: "Normal", description: "Стандартна швидкість, 3 життя",
    ballSpeed: 5, speedStep: 0.5, racketWidth: 110, lives: 3, dropChance: 0.15, hpDelta: 0, harmfulWeight: 1,
  },
  {
    level: 3, code: "hard", name: "Hard", description: "Швидкий м'яч, вузька ракетка, 2 життя, менше бонусів",
    ballSpeed: 6, speedStep: 0.6, racketWidth: 90, lives: 2, dropChance: 0.1, hpDelta: 1, harmfulWeight: 1.5,
  },
];

export const tbDifficulty = (level: number): TbDifficulty =>
  TB_DIFFICULTIES[Math.min(TB_MAX_DIFFICULTY, Math.max(TB_MIN_DIFFICULTY, Math.trunc(level))) - 1]!;

export const TB_MAX_LIVES = 9;

// --- Modes ------------------------------------------------------------------------------------

export const TB_MODES = {
  classic: { title: "Classic", description: "10 рівнів поспіль — пройдіть усі, щоб перемогти" },
  endless: { title: "Endless", description: "Нескінченні згенеровані рівні, швидкість зростає — максимум очок" },
} as const;
export type TbMode = keyof typeof TB_MODES;
export const TB_MODE_CODES = Object.keys(TB_MODES) as TbMode[];

// --- Bonuses ----------------------------------------------------------------------------------

export const TB_BONUSES = ["wide", "small", "slow", "fast", "multi", "life", "laser", "fire", "shield", "score"] as const;
export type TbBonus = (typeof TB_BONUSES)[number];
/** Bonuses with a duration (shown as timers). */
export const TB_TIMED_BONUSES = ["wide", "small", "slow", "fast", "laser", "fire"] as const;
export type TbTimedBonus = (typeof TB_TIMED_BONUSES)[number];

export interface TbBonusInfo {
  title: string;
  description: string;
  color: string;
  /** Glyph drawn on the falling capsule. */
  glyph: string;
  /** Duration in ticks (0 = instant / one-time). */
  ticks: number;
  /** Relative drop weight. */
  weight: number;
  harmful: boolean;
  /** Cancels this bonus when picked up (opposites). */
  cancels?: TbTimedBonus;
}

export const TB_BONUS_INFO: Record<TbBonus, TbBonusInfo> = {
  wide: { title: "Wide Racket", description: "Ширша ракетка на 15 с", color: "#22c55e", glyph: "↔", ticks: 900, weight: 14, harmful: false, cancels: "small" },
  small: { title: "Small Racket", description: "Вужча ракетка на 10 с", color: "#ef4444", glyph: "→←", ticks: 600, weight: 6, harmful: true, cancels: "wide" },
  slow: { title: "Slow Ball", description: "Повільніший м'яч на 10 с", color: "#38bdf8", glyph: "S", ticks: 600, weight: 12, harmful: false, cancels: "fast" },
  fast: { title: "Fast Ball", description: "Швидший м'яч на 10 с", color: "#f97316", glyph: "F", ticks: 600, weight: 6, harmful: true, cancels: "slow" },
  multi: { title: "Multi Ball", description: "Ще два м'ячі (до втрати)", color: "#e879f9", glyph: "●●", ticks: 0, weight: 11, harmful: false },
  life: { title: "Extra Life", description: "Додаткове життя", color: "#f43f5e", glyph: "♥", ticks: 0, weight: 4, harmful: false },
  laser: { title: "Laser Racket", description: "Ракетка стріляє лазером 10 с", color: "#facc15", glyph: "⚡", ticks: 600, weight: 9, harmful: false },
  fire: { title: "Fire Ball", description: "М'яч пробиває блоки 10 с", color: "#fb923c", glyph: "🔥", ticks: 600, weight: 7, harmful: false },
  shield: { title: "Shield", description: "Одноразово рятує м'яч від падіння", color: "#2dd4bf", glyph: "▬", ticks: 0, weight: 9, harmful: false },
  score: { title: "Score Bonus", description: "+500 очок", color: "#a3e635", glyph: "$", ticks: 0, weight: 12, harmful: false },
};

export const TB_BONUS_RULES = {
  /** At most this many timed bonuses at once; a new one replaces the one closest to expiry. */
  maxActive: 3,
  wideFactor: 1.4,
  smallFactor: 0.65,
  slowFactor: 0.7,
  fastFactor: 1.3,
  /** Falling capsule: size and speed (px per tick). */
  dropWidth: 40,
  dropHeight: 18,
  dropSpeed: 2.6,
  maxDrops: 8,
  /** Laser: one pair of bolts every `laserCooldown` ticks. */
  laserCooldown: 22,
  laserSpeed: 12,
  laserLength: 14,
  maxLasers: 24,
  /** Shield barrier height above the bottom edge. */
  shieldY: TB_HEIGHT - 10,
} as const;

// --- Scoring ----------------------------------------------------------------------------------

export const TB_SCORING = {
  /** Bricks broken within this many ticks of each other continue the combo. */
  comboWindow: 90,
  /** 2 in a row ×2 … 5+ ×5. */
  maxCombo: 5,
  /** An explosion that takes 2+ neighbours with it: +this per neighbour. */
  explosionNeighbourPoints: 25,
  /** Level complete: per remaining life. */
  lifeBonus: 200,
  /** Level complete without losing a life: base + per level number. */
  perfectBonus: 500,
  perfectPerLevel: 100,
  /** Level complete faster than par: per second left. */
  timeBonusPerSecond: 20,
  /** Score Bonus capsule. */
  scoreBonus: 500,
  /** Extra Life at max lives → points instead. */
  lifeOverflowPoints: 500,
  /** Mystery brick "jackpot". */
  mysteryPoints: 300,
} as const;

export const tbComboMultiplier = (streak: number): number => Math.min(TB_SCORING.maxCombo, Math.max(1, streak));

/** "Speed Player": a level completed within this time. */
export const TB_SPEED_LEVEL_MS = 30_000;
