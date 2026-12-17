/**
 * Deterministic Snake engine shared by the browser (to play) and the backend (to verify).
 *
 * The outcome depends only on the seed, the settings and the timestamped direction inputs
 * (game time in integer ms, pauses excluded). Movement steps happen at fixed intervals derived
 * from game time, so the server replays the log and recomputes every number the client claims.
 */
import { createEventCodec, type TimedEvent } from "../events.js";
import { createRng } from "../cube-lines/engine.js";

export const SNAKE_COLS = 30;
export const SNAKE_ROWS = 20;
export const SNAKE_START_LENGTH = 3;

export const SNAKE_MIN_LEVEL = 1;
export const SNAKE_MAX_LEVEL = 5;
/** Step interval (ms) per level, index = level - 1. */
export const SNAKE_LEVEL_INTERVALS_MS = [180, 150, 120, 90, 65] as const;
/** Regular fruits needed for +1 level in auto mode. */
export const SNAKE_FOOD_PER_LEVEL = 5;

export const SNAKE_FOOD_POINTS = 10;
export const SNAKE_BONUS_POINTS = 30;
/** Chance to spawn a bonus fruit after eating a regular one (when none is on the board). */
export const SNAKE_BONUS_CHANCE = 0.3;
/** Bonus fruit lifetime in game ms (frozen while paused, because game time is). */
export const SNAKE_BONUS_LIFETIME_MS = 7000;
/** A fruit eaten within this many steps of the previous one continues the streak. */
export const SNAKE_COMBO_WINDOW_STEPS = 25;
/** Extra points per streak link (streak 2 → +5, 3 → +10 …), capped. */
export const SNAKE_COMBO_STEP_POINTS = 5;
export const SNAKE_COMBO_MAX_BONUS = 25;
/** One-off bonuses for reaching a snake length. */
export const SNAKE_LENGTH_MILESTONES = [
  { length: 10, points: 50 },
  { length: 20, points: 100 },
  { length: 30, points: 150 },
  { length: 50, points: 250 },
  { length: 75, points: 400 },
  { length: 100, points: 500 },
] as const;

export const SNAKE_DIRECTIONS = ["up", "down", "left", "right"] as const;
export type SnakeDirection = (typeof SNAKE_DIRECTIONS)[number];
export type SnakeEvent = TimedEvent<SnakeDirection>;

/**
 * Game modes. Only "classic" is playable now; the others are reserved so settings, storage and
 * UI can grow without schema changes. `wallsKill: false` would be the wrap-around Endless mode.
 */
export const SNAKE_MODES = {
  classic: { available: true, wallsKill: true },
  obstacles: { available: false, wallsKill: true },
  timeAttack: { available: false, wallsKill: true },
  survival: { available: false, wallsKill: true },
  endless: { available: false, wallsKill: false },
} as const;
export type SnakeMode = keyof typeof SNAKE_MODES;

export interface SnakeSettings {
  seed: number;
  startLevel: number;
  autoLevel: boolean;
  mode: SnakeMode;
}

export type SnakePoint = { x: number; y: number };
export type SnakeFoodKind = "food" | "bonus";
export type SnakeDeathReason = "wall" | "self" | "full";

export interface SnakeStats {
  score: number;
  level: number;
  durationMs: number;
  length: number;
  maxLength: number;
  foodEaten: number;
  bonusEaten: number;
  foodPoints: number;
  bonusPoints: number;
  comboPoints: number;
  milestonePoints: number;
  bestCombo: number;
  deathReason: SnakeDeathReason | null;
  over: boolean;
}

const VECTORS: Record<SnakeDirection, SnakePoint> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const OPPOSITE: Record<SnakeDirection, SnakeDirection> = { up: "down", down: "up", left: "right", right: "left" };
/** At most this many turns are buffered — one is applied per step, so quick "zig-zags" work. */
const MAX_QUEUED_TURNS = 2;

export const clampSnakeLevel = (level: number): number =>
  Math.min(SNAKE_MAX_LEVEL, Math.max(SNAKE_MIN_LEVEL, Math.trunc(level)));

export const snakeIntervalMs = (level: number): number => SNAKE_LEVEL_INTERVALS_MS[clampSnakeLevel(level) - 1]!;

export const snakeLevelFor = (startLevel: number, foodEaten: number, autoLevel: boolean): number =>
  autoLevel ? clampSnakeLevel(startLevel + Math.floor(foodEaten / SNAKE_FOOD_PER_LEVEL)) : clampSnakeLevel(startLevel);

export const snakeComboBonus = (combo: number): number =>
  Math.min(SNAKE_COMBO_MAX_BONUS, Math.max(0, combo - 1) * SNAKE_COMBO_STEP_POINTS);

const samePoint = (a: SnakePoint, b: SnakePoint | null | undefined) => !!b && a.x === b.x && a.y === b.y;

export class SnakeGame {
  readonly settings: SnakeSettings;
  /** Segments, head first. */
  snake: SnakePoint[];
  /** Direction applied on the last step. */
  direction: SnakeDirection = "right";
  /** Accepted but not yet applied turns. */
  turnQueue: SnakeDirection[] = [];
  food: SnakePoint | null = null;
  bonus: (SnakePoint & { expiresAt: number }) | null = null;

  score = 0;
  level: number;
  foodEaten = 0;
  bonusEaten = 0;
  maxLength: number;
  foodPoints = 0;
  bonusPoints = 0;
  comboPoints = 0;
  milestonePoints = 0;
  combo = 0;
  bestCombo = 0;
  steps = 0;
  over = false;
  deathReason: SnakeDeathReason | null = null;
  t = 0;
  endedAt: number | null = null;
  readonly events: SnakeEvent[] = [];

  /** UI hints for animations. */
  lastEat: { id: number; kind: SnakeFoodKind; at: SnakePoint; points: number; t: number } | null = null;
  lastMilestone: { id: number; length: number; points: number; t: number } | null = null;
  lastLevelUp: { id: number; level: number; t: number } | null = null;

  private readonly rng: () => number;
  private nextStepAt: number;
  private lastEatStep = -Infinity;
  private milestoneIdx = 0;
  private seq = 0;

  constructor(settings: SnakeSettings) {
    if (!SNAKE_MODES[settings.mode]?.available) throw new Error(`Snake mode "${settings.mode}" is not available`);
    this.settings = { ...settings, startLevel: clampSnakeLevel(settings.startLevel) };
    this.level = this.settings.startLevel;
    this.rng = createRng(settings.seed);
    const y = Math.floor(SNAKE_ROWS / 2);
    const headX = Math.floor(SNAKE_COLS / 3);
    this.snake = Array.from({ length: SNAKE_START_LENGTH }, (_, i) => ({ x: headX - i, y }));
    this.maxLength = this.snake.length;
    this.food = this.randomFreeCell();
    this.nextStepAt = this.intervalMs;
  }

  get intervalMs(): number {
    return snakeIntervalMs(this.level);
  }

  get head(): SnakePoint {
    return this.snake[0]!;
  }

  /** Runs movement steps up to game time `t`. Returns true when the state changed. */
  advance(t: number): boolean {
    const target = Math.floor(t);
    let changed = false;
    while (!this.over && this.nextStepAt <= target) {
      this.t = this.nextStepAt;
      this.step();
      this.nextStepAt += this.intervalMs;
      changed = true;
    }
    if (!this.over && target > this.t) this.t = target;
    return changed;
  }

  /**
   * Requests a turn at game time `t`. A turn is accepted only if it differs from — and isn't the
   * reverse of — the direction the snake will have when it is applied; one turn applies per step.
   */
  input(direction: SnakeDirection, t: number): boolean {
    this.advance(Math.max(t, this.t));
    if (this.over) return false;
    const reference = this.turnQueue.at(-1) ?? this.direction;
    if (direction === reference || direction === OPPOSITE[reference]) return false;
    if (this.turnQueue.length >= MAX_QUEUED_TURNS) return false;
    this.turnQueue.push(direction);
    this.events.push({ t: this.t, action: direction });
    return true;
  }

  stats(): SnakeStats {
    return {
      score: this.score,
      level: this.level,
      durationMs: this.endedAt ?? this.t,
      length: this.snake.length,
      maxLength: this.maxLength,
      foodEaten: this.foodEaten,
      bonusEaten: this.bonusEaten,
      foodPoints: this.foodPoints,
      bonusPoints: this.bonusPoints,
      comboPoints: this.comboPoints,
      milestonePoints: this.milestonePoints,
      bestCombo: this.bestCombo,
      deathReason: this.deathReason,
      over: this.over,
    };
  }

  /** Bonus time left in ms (0 when no bonus is on the board). */
  bonusRemainingMs(): number {
    return this.bonus ? Math.max(0, this.bonus.expiresAt - this.t) : 0;
  }

  // --- internals ---

  private step(): void {
    this.steps++;
    if (this.bonus && this.t >= this.bonus.expiresAt) this.bonus = null;

    const turn = this.turnQueue.shift();
    if (turn) this.direction = turn;
    const v = VECTORS[this.direction];
    const next = { x: this.head.x + v.x, y: this.head.y + v.y };

    if (next.x < 0 || next.x >= SNAKE_COLS || next.y < 0 || next.y >= SNAKE_ROWS) {
      this.end("wall");
      return;
    }

    const eatsFood = samePoint(next, this.food);
    const eatsBonus = samePoint(next, this.bonus);
    // The tail moves away this step unless the snake grows, so the head may enter it.
    const body = eatsFood ? this.snake : this.snake.slice(0, -1);
    if (body.some((s) => samePoint(s, next))) {
      this.end("self");
      return;
    }

    this.snake = [next, ...body];
    if (eatsFood) this.eat("food", next);
    if (eatsBonus) this.eat("bonus", next);
  }

  private eat(kind: SnakeFoodKind, at: SnakePoint): void {
    this.combo = this.steps - this.lastEatStep <= SNAKE_COMBO_WINDOW_STEPS ? this.combo + 1 : 1;
    this.lastEatStep = this.steps;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    const comboBonus = snakeComboBonus(this.combo);
    this.comboPoints += comboBonus;

    let points: number;
    if (kind === "food") {
      points = SNAKE_FOOD_POINTS;
      this.foodPoints += points;
      this.foodEaten++;
      this.food = null;
    } else {
      points = SNAKE_BONUS_POINTS;
      this.bonusPoints += points;
      this.bonusEaten++;
      this.bonus = null;
    }
    this.score += points + comboBonus;
    this.lastEat = { id: ++this.seq, kind, at, points: points + comboBonus, t: this.t };

    this.maxLength = Math.max(this.maxLength, this.snake.length);
    this.checkMilestones();

    if (kind === "food") {
      const newLevel = snakeLevelFor(this.settings.startLevel, this.foodEaten, this.settings.autoLevel);
      if (newLevel !== this.level) {
        this.level = newLevel;
        this.lastLevelUp = { id: ++this.seq, level: newLevel, t: this.t };
      }
      this.food = this.randomFreeCell();
      if (!this.food) {
        this.end("full");
        return;
      }
      // The roll happens every time so the RNG sequence doesn't depend on board state.
      const roll = this.rng();
      if (!this.bonus && roll < SNAKE_BONUS_CHANCE) {
        const cell = this.randomFreeCell();
        if (cell) this.bonus = { ...cell, expiresAt: this.t + SNAKE_BONUS_LIFETIME_MS };
      }
    }
  }

  private checkMilestones(): void {
    while (
      this.milestoneIdx < SNAKE_LENGTH_MILESTONES.length &&
      this.snake.length >= SNAKE_LENGTH_MILESTONES[this.milestoneIdx]!.length
    ) {
      const m = SNAKE_LENGTH_MILESTONES[this.milestoneIdx++]!;
      this.milestonePoints += m.points;
      this.score += m.points;
      this.lastMilestone = { id: ++this.seq, length: m.length, points: m.points, t: this.t };
    }
  }

  private randomFreeCell(): SnakePoint | null {
    const taken = new Set(this.snake.map((s) => s.y * SNAKE_COLS + s.x));
    if (this.food) taken.add(this.food.y * SNAKE_COLS + this.food.x);
    if (this.bonus) taken.add(this.bonus.y * SNAKE_COLS + this.bonus.x);
    const freeCount = SNAKE_COLS * SNAKE_ROWS - taken.size;
    if (freeCount <= 0) return null;
    let k = Math.floor(this.rng() * freeCount);
    for (let i = 0; i < SNAKE_COLS * SNAKE_ROWS; i++) {
      if (taken.has(i)) continue;
      if (k-- === 0) return { x: i % SNAKE_COLS, y: Math.floor(i / SNAKE_COLS) };
    }
    return null;
  }

  private end(reason: SnakeDeathReason): void {
    this.over = true;
    this.deathReason = reason;
    this.endedAt = this.t;
    this.turnQueue = [];
  }
}

export const snakeEventCodec = createEventCodec<SnakeDirection>({ up: "u", down: "d", left: "l", right: "r" });

/** Without input the snake hits a wall within one board width, so a short cap is plenty. */
const MAX_IDLE_AFTER_LAST_INPUT_MS = 10 * 60 * 1000;

/** Replays an input log from scratch and returns the authoritative final stats. */
export function replaySnake(settings: SnakeSettings, events: readonly SnakeEvent[]): SnakeStats {
  const game = new SnakeGame(settings);
  for (const e of events) game.input(e.action, e.t);
  game.advance(game.t + MAX_IDLE_AFTER_LAST_INPUT_MS);
  return game.stats();
}
