/**
 * Deterministic Tennis Breakout engine shared by the browser (to play) and the backend (to verify).
 *
 * The simulation advances in fixed ticks of exactly 1/60 s of game time (tick k runs at
 * ⌊k·50/3⌋ ms, pauses excluded), so the game plays the same at any refresh rate. The only inputs
 * are timestamped state changes — keyboard direction, the pointer's target x, launch / next level
 * and restart level — so the server replays the log from the server-issued seed and recomputes
 * every number the client claims. All randomness that affects the game comes from the seeded
 * RNG; purely visual effects are produced by the renderer from the `fx` queue (client only).
 *
 * Physics: a ball never moves more than `TB_BALL.maxStep` px per collision sub-step, and a brick
 * hit puts it back to where the sub-step started, so it can neither tunnel through a brick or
 * the racket nor get stuck inside one. Several bricks touched in one sub-step are all hit, with
 * at most one reflection per axis.
 */
import type { TimedEvent } from "../events.js";
import { createRng } from "../cube-lines/engine.js";
import {
  TB_BALL,
  TB_BONUSES,
  TB_BONUS_INFO,
  TB_BONUS_RULES,
  TB_BRICKS,
  TB_GRID,
  TB_HEIGHT,
  TB_MAX_LIVES,
  TB_MODES,
  TB_MOVING,
  TB_RACKET,
  TB_SCORING,
  TB_SPLIT_ROTATION,
  TB_TIMED_BONUSES,
  TB_WIDTH,
  tbComboMultiplier,
  tbDifficulty,
  type TbBonus,
  type TbBrickType,
  type TbDifficulty,
  type TbMode,
  type TbTimedBonus,
} from "./config.js";
import { TB_CLASSIC_LEVELS, TB_CLASSIC_LEVEL_COUNT, generateTbLevel, parseTbRow, type TbLevelDef } from "./levels.js";

export * from "./config.js";
export * from "./levels.js";

const W = TB_WIDTH;
const H = TB_HEIGHT;
const RACKET_TOP = TB_RACKET.y - TB_RACKET.height / 2;
const RACKET_BOTTOM = TB_RACKET.y + TB_RACKET.height / 2;

/** Game time (ms) of tick `k`. */
export const tbTickTime = (k: number): number => Math.floor((k * 50) / 3);
/** The last tick that runs at or before game time `t` (ms): the largest k with ⌊k·50/3⌋ ≤ t. */
export const tbTicksAt = (t: number): number => Math.floor((3 * (Math.max(0, Math.floor(t)) + 1) - 1) / 50);

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

// --- Inputs -----------------------------------------------------------------------------------

export type TbAction = "stop" | "left" | "right" | "launch" | "restartLevel" | "aim";

/** An input; `aim` carries the pointer's target x (integer, field coordinates). */
export interface TbEvent extends TimedEvent<TbAction> {
  x?: number;
}

const ACTION_CODES: Record<TbAction, string> = { stop: "a", left: "l", right: "r", launch: "s", restartLevel: "z", aim: "m" };
const ACTION_BY_CODE = Object.fromEntries(Object.entries(ACTION_CODES).map(([a, c]) => [c, a])) as Record<string, TbAction>;
const TOKEN_RE = /^([alrszm])([0-9a-z]{1,8})(?::([0-9a-z]{1,3}))?$/;

/**
 * Replay log codec: `<action letter><Δms base36>` per event, `:<x base36>` after an `aim`,
 * joined by ".". Same shape as the shared codec, plus the pointer payload.
 */
export const tbEventCodec = {
  alphabet: /^[a-z0-9.:]*$/,
  encode(events: readonly TbEvent[]): string {
    let prev = 0;
    return events
      .map((e) => {
        const token = `${ACTION_CODES[e.action]}${(e.t - prev).toString(36)}${e.action === "aim" ? `:${Math.trunc(e.x ?? 0).toString(36)}` : ""}`;
        prev = e.t;
        return token;
      })
      .join(".");
  },
  decode(encoded: string): TbEvent[] {
    if (encoded === "") return [];
    let t = 0;
    return encoded.split(".").map((token, i) => {
      const m = TOKEN_RE.exec(token);
      if (!m) throw new Error(`Invalid event token #${i}`);
      const action = ACTION_BY_CODE[m[1]!]!;
      t += parseInt(m[2]!, 36);
      if ((action === "aim") !== (m[3] !== undefined)) throw new Error(`Invalid event token #${i}`);
      if (action !== "aim") return { t, action };
      const x = parseInt(m[3]!, 36);
      if (x > W) throw new Error(`Invalid event token #${i}`);
      return { t, action, x };
    });
  },
};

// --- Settings & stats -------------------------------------------------------------------------

export interface TennisBreakoutSettings {
  seed: number;
  /** 1 Easy · 2 Normal · 3 Hard. */
  difficulty: number;
  mode: TbMode;
}

export interface TbScoreBreakdown {
  brickPoints: number;
  comboPoints: number;
  explosionPoints: number;
  lifePoints: number;
  timePoints: number;
  perfectPoints: number;
  bonusPoints: number;
}

export interface TennisBreakoutStats {
  score: number;
  /** Highest level reached. */
  level: number;
  difficulty: number;
  mode: TbMode;
  durationMs: number;
  over: boolean;
  /** Classic: all ten levels cleared. */
  victory: boolean;
  bricksDestroyed: number;
  steelDestroyed: number;
  levelsCompleted: number;
  perfectLevels: number;
  livesLost: number;
  livesRemaining: number;
  bonusesCollected: number;
  maxCombo: number;
  /** Fastest completed level (ms of play); 0 when no level was completed. */
  fastestLevelMs: number;
  racketHits: number;
  explosions: number;
  levelRestarts: number;
  scoreBreakdown: TbScoreBreakdown;
}

// --- Entities ---------------------------------------------------------------------------------

export interface TbBrick {
  id: number;
  type: TbBrickType;
  row: number;
  col: number;
  /** Top-left corner (x follows the row's offset for moving rows). */
  x: number;
  y: number;
  /** x at the start of the tick (render interpolation). */
  px: number;
  baseX: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  dead: boolean;
  /** Tick of the last hit (damage flash). */
  hitTick: number;
}

export interface TbBall {
  id: number;
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  r: number;
  /** Resting on the racket before launch. */
  stuck: boolean;
  dead: boolean;
}

export interface TbRacket {
  /** Centre x. */
  x: number;
  px: number;
  w: number;
  /** Movement during the last tick (adds a little spin to returns). */
  vx: number;
  mode: "keys" | "pointer";
  dir: -1 | 0 | 1;
  targetX: number;
  /** Tick of the last ball contact (hit animation). */
  hitTick: number;
}

export interface TbDrop {
  id: number;
  kind: TbBonus;
  x: number;
  y: number;
  py: number;
  dead: boolean;
}

export interface TbLaser {
  id: number;
  x: number;
  y: number;
  py: number;
  dead: boolean;
}

export interface TbRow {
  moving: boolean;
  offset: number;
  poffset: number;
  dir: 1 | -1;
  min: number;
  max: number;
  speed: number;
}

export type TbPhase = "ready" | "playing" | "levelComplete" | "over";

export interface TbLevelSummary {
  level: number;
  name: string;
  /** Points scored during the level, bonuses included. */
  points: number;
  bricks: number;
  durationMs: number;
  lifeBonus: number;
  timeBonus: number;
  perfectBonus: number;
  perfect: boolean;
}

export interface TbBanner {
  id: number;
  text: string;
  sub: string;
  until: number;
}

export type TbFx =
  | { type: "racketHit"; x: number; y: number; power: number }
  | { type: "wallHit"; x: number; y: number }
  | { type: "brickHit"; x: number; y: number; color: string }
  | { type: "steelHit"; x: number; y: number }
  | { type: "brickBreak"; x: number; y: number; w: number; h: number; color: string; strong: boolean }
  | { type: "explosion"; x: number; y: number; count: number }
  | { type: "combo"; x: number; y: number; multiplier: number }
  | { type: "points"; x: number; y: number; value: number }
  | { type: "bonusCollect"; x: number; y: number; kind: TbBonus }
  | { type: "bonusActivate"; kind: TbBonus }
  | { type: "bonusExpire"; kind: TbTimedBonus }
  | { type: "mystery"; x: number; y: number }
  | { type: "shieldSave"; x: number; y: number }
  | { type: "laser"; x: number; y: number }
  | { type: "launch"; x: number; y: number }
  | { type: "lifeLost"; x: number }
  | { type: "extraLife" }
  | { type: "levelComplete"; level: number; perfect: boolean }
  | { type: "victory" }
  | { type: "gameOver" };

export interface TbEngineOptions {
  /** Record visual/audio effects for the renderer (the server leaves this off). */
  fx?: boolean;
}

/** Counters restored by "restart level". */
interface Snapshot {
  score: number;
  lives: number;
  livesLost: number;
  bricksDestroyed: number;
  steelDestroyed: number;
  bonusesCollected: number;
  maxCombo: number;
  racketHits: number;
  explosions: number;
  shield: number;
  breakdown: TbScoreBreakdown;
}

const emptyEffects = (): Record<TbTimedBonus, number> => ({ wide: 0, small: 0, slow: 0, fast: 0, laser: 0, fire: 0 });

export class TennisBreakoutGame {
  readonly settings: TennisBreakoutSettings;
  readonly diff: TbDifficulty;
  readonly events: TbEvent[] = [];

  tick = 0;
  /** Game time of the last processed tick (ms). */
  t = 0;
  over = false;
  victory = false;
  endedAt: number | null = null;

  phase: TbPhase = "ready";
  level = 0;
  levelDef: TbLevelDef;
  levelTicks = 0;
  levelBricksTotal = 0;
  levelBricksDestroyed = 0;
  levelLivesLost = 0;
  lastLevel: TbLevelSummary | null = null;
  banner: TbBanner | null = null;

  racket: TbRacket;
  balls: TbBall[] = [];
  bricks: TbBrick[] = [];
  rows: TbRow[] = [];
  drops: TbDrop[] = [];
  lasers: TbLaser[] = [];
  effects: Record<TbTimedBonus, number> = emptyEffects();
  /** Shield charges (0 or 1). */
  shield = 0;

  lives: number;
  score = 0;
  /** Bricks broken in a row (combo streak). */
  streak = 0;
  lastBreakTick = -10_000;
  maxCombo = 1;
  bricksDestroyed = 0;
  steelDestroyed = 0;
  levelsCompleted = 0;
  perfectLevels = 0;
  livesLost = 0;
  bonusesCollected = 0;
  racketHits = 0;
  explosions = 0;
  levelRestarts = 0;
  fastestLevelMs = 0;
  breakdown: TbScoreBreakdown = {
    brickPoints: 0, comboPoints: 0, explosionPoints: 0, lifePoints: 0, timePoints: 0, perfectPoints: 0, bonusPoints: 0,
  };

  /** Bumped whenever something the HUD shows changes (and every 1/10 s for timers). */
  hudVersion = 0;

  private readonly rng: () => number;
  private readonly fxOn: boolean;
  private fxQueue: TbFx[] = [];
  private nextId = 1;
  private levelRacketHits = 0;
  private levelStartScore = 0;
  private laserCd = 0;
  private bricksBottom = 0;
  private pendingExplosions: TbBrick[] = [];
  private snapshot: Snapshot | null = null;

  constructor(settings: TennisBreakoutSettings, options: TbEngineOptions = {}) {
    if (!TB_MODES[settings.mode]) throw new Error(`Tennis Breakout mode "${settings.mode}" is not available`);
    this.diff = tbDifficulty(settings.difficulty);
    this.settings = { ...settings, difficulty: this.diff.level };
    this.rng = createRng(settings.seed);
    this.fxOn = options.fx === true;
    this.lives = this.diff.lives;
    this.racket = {
      x: W / 2, px: W / 2, w: this.diff.racketWidth, vx: 0, mode: "keys", dir: 0, targetX: W / 2, hitTick: -100,
    };
    this.levelDef = this.levelFor(1);
    this.loadLevel(1, this.levelDef);
  }

  get combo(): number {
    return this.tick - this.lastBreakTick <= TB_SCORING.comboWindow ? tbComboMultiplier(this.streak) : 1;
  }

  /** Current ball speed (px per tick): level base + rally ramp, × Slow/Fast. */
  get ballSpeed(): number {
    const base = this.diff.ballSpeed + (this.level - 1) * this.diff.speedStep;
    const ramp = Math.min(TB_BALL.rampMax, this.levelRacketHits * TB_BALL.rampPerHit);
    const factor = this.effects.slow > 0 ? TB_BONUS_RULES.slowFactor : this.effects.fast > 0 ? TB_BONUS_RULES.fastFactor : 1;
    return clamp((base + ramp) * factor, TB_BALL.minSpeed, TB_BALL.maxSpeed);
  }

  get racketTargetWidth(): number {
    let w = this.diff.racketWidth;
    if (this.effects.wide > 0) w *= TB_BONUS_RULES.wideFactor;
    if (this.effects.small > 0) w *= TB_BONUS_RULES.smallFactor;
    return clamp(Math.round(w), TB_RACKET.minWidth, TB_RACKET.maxWidth);
  }

  /** Runs the simulation up to game time `t`. Returns true when the HUD should refresh. */
  advance(t: number): boolean {
    const target = tbTicksAt(t);
    const before = this.hudVersion;
    while (!this.over && this.tick < target) this.step();
    return this.hudVersion !== before;
  }

  /** Applies an input at game time `t`. Returns false when it changes nothing (not recorded). */
  input(action: TbAction, t: number, x?: number): boolean {
    const at = Math.max(Math.floor(t), this.t, this.events.at(-1)?.t ?? 0);
    this.advance(at);
    if (this.over) return false;
    const px = action === "aim" ? clamp(Math.round(x ?? W / 2), 0, W) : undefined;
    if (!this.apply(action, px)) return false;
    const last = this.events.at(-1);
    // Several pointer moves within one tick: only the last one matters, keep the log short.
    if (action === "aim" && last?.action === "aim" && tbTicksAt(last.t) === tbTicksAt(at)) last.x = px;
    else this.events.push(action === "aim" ? { t: at, action, x: px } : { t: at, action });
    this.hudVersion++;
    return true;
  }

  /** Effects produced since the last call (client only). */
  drainFx(): TbFx[] {
    const out = this.fxQueue;
    this.fxQueue = [];
    return out;
  }

  ticksToMs(ticks: number): number {
    return Math.max(0, Math.round((ticks * 50) / 3));
  }

  /** Destructible bricks left in the level. */
  get bricksLeft(): number {
    return this.levelBricksTotal - this.levelBricksDestroyed;
  }

  stats(): TennisBreakoutStats {
    return {
      score: this.score,
      level: this.level,
      difficulty: this.settings.difficulty,
      mode: this.settings.mode,
      durationMs: this.endedAt ?? this.t,
      over: this.over,
      victory: this.victory,
      bricksDestroyed: this.bricksDestroyed,
      steelDestroyed: this.steelDestroyed,
      levelsCompleted: this.levelsCompleted,
      perfectLevels: this.perfectLevels,
      livesLost: this.livesLost,
      livesRemaining: Math.max(0, this.lives),
      bonusesCollected: this.bonusesCollected,
      maxCombo: this.maxCombo,
      fastestLevelMs: this.fastestLevelMs,
      racketHits: this.racketHits,
      explosions: this.explosions,
      levelRestarts: this.levelRestarts,
      scoreBreakdown: { ...this.breakdown },
    };
  }

  // --- inputs ---

  private apply(action: TbAction, x: number | undefined): boolean {
    const r = this.racket;
    switch (action) {
      case "left":
      case "right": {
        const dir = action === "left" ? -1 : 1;
        if (r.mode === "keys" && r.dir === dir) return false;
        r.mode = "keys";
        r.dir = dir;
        return true;
      }
      case "stop":
        if (r.mode === "keys" && r.dir === 0) return false;
        r.mode = "keys";
        r.dir = 0;
        return true;
      case "aim":
        if (r.mode === "pointer" && r.targetX === x) return false;
        r.mode = "pointer";
        r.targetX = x!;
        return true;
      case "launch":
        if (this.phase === "ready") { this.launch(); return true; }
        if (this.phase === "levelComplete") {
          const next = this.level + 1;
          this.loadLevel(next, this.levelFor(next));
          return true;
        }
        return false;
      case "restartLevel":
        if (this.phase !== "ready" && this.phase !== "playing") return false;
        this.restartLevel();
        return true;
      default:
        return false;
    }
  }

  // --- levels ---

  private levelFor(n: number): TbLevelDef {
    return this.settings.mode === "classic" ? TB_CLASSIC_LEVELS[n - 1]! : generateTbLevel(n, this.rng);
  }

  private loadLevel(n: number, def: TbLevelDef) {
    this.level = n;
    this.levelDef = def;
    this.levelTicks = 0;
    this.levelLivesLost = 0;
    this.levelRacketHits = 0;
    this.levelBricksDestroyed = 0;
    this.levelStartScore = this.score;
    this.effects = emptyEffects();
    this.drops = [];
    this.lasers = [];
    this.pendingExplosions = [];
    this.streak = 0;
    this.buildBricks(def);
    this.racket.w = this.racketTargetWidth;
    this.racket.x = clamp(this.racket.x, this.racket.w / 2, W - this.racket.w / 2);
    this.serve();
    this.snapshot = {
      score: this.score, lives: this.lives, livesLost: this.livesLost, bricksDestroyed: this.bricksDestroyed,
      steelDestroyed: this.steelDestroyed, bonusesCollected: this.bonusesCollected, maxCombo: this.maxCombo,
      racketHits: this.racketHits, explosions: this.explosions, shield: this.shield, breakdown: { ...this.breakdown },
    };
    this.showBanner(`Рівень ${n}`, def.name, 150);
  }

  private buildBricks(def: TbLevelDef) {
    const g = TB_GRID;
    this.bricks = [];
    this.rows = [];
    def.rows.forEach((raw, row) => {
      const parsed = parseTbRow(raw);
      const y = g.top + row * (g.brickHeight + g.gap);
      let minX = Infinity;
      let maxX = -Infinity;
      parsed.cells.forEach((type, col) => {
        if (!type) return;
        const info = TB_BRICKS[type as TbBrickType];
        const x = g.left + col * (g.brickWidth + g.gap);
        const hp = info.scalesWithDifficulty ? clamp(info.hp + this.diff.hpDelta, 1, 4) : info.hp;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x + g.brickWidth);
        this.bricks.push({
          id: this.nextId++, type: type as TbBrickType, row, col, x, y, px: x, baseX: x,
          w: g.brickWidth, h: g.brickHeight, hp, maxHp: hp, dead: false, hitTick: -100,
        });
      });
      const speed = Math.min(TB_MOVING.maxSpeed, TB_MOVING.speed + this.level * TB_MOVING.perLevel);
      const moving = parsed.moving && minX < maxX;
      // The whole row slides as one group between the walls.
      this.rows.push({
        moving, offset: 0, poffset: 0, dir: row % 2 === 0 ? 1 : -1, speed,
        min: moving ? 8 - minX : 0, max: moving ? W - 8 - maxX : 0,
      });
    });
    this.levelBricksTotal = this.bricks.filter((b) => TB_BRICKS[b.type].required).length;
    this.bricksBottom = g.top + def.rows.length * (g.brickHeight + g.gap);
  }

  /** A fresh ball resting on the racket; waits for "launch". */
  private serve() {
    const r = this.racket;
    this.balls = [{
      id: this.nextId++, x: r.x, y: RACKET_TOP - TB_BALL.radius, px: r.x, py: RACKET_TOP - TB_BALL.radius,
      vx: 0, vy: 0, r: TB_BALL.radius, stuck: true, dead: false,
    }];
    this.phase = "ready";
    this.hudVersion++;
  }

  private launch() {
    const s = this.ballSpeed;
    const r = this.racket;
    const dir = r.vx < 0 ? -1 : r.vx > 0 ? 1 : this.rng() < 0.5 ? -1 : 1;
    for (const b of this.balls) {
      if (!b.stuck) continue;
      b.stuck = false;
      b.vx = dir * s * TB_BALL.launchAngle;
      b.vy = -Math.sqrt(s * s - b.vx * b.vx);
      this.emit({ type: "launch", x: b.x, y: b.y });
    }
    this.phase = "playing";
    this.banner = null;
  }

  private restartLevel() {
    const s = this.snapshot!;
    this.score = s.score;
    this.lives = s.lives;
    this.livesLost = s.livesLost;
    this.bricksDestroyed = s.bricksDestroyed;
    this.steelDestroyed = s.steelDestroyed;
    this.bonusesCollected = s.bonusesCollected;
    this.maxCombo = s.maxCombo;
    this.racketHits = s.racketHits;
    this.explosions = s.explosions;
    this.shield = s.shield;
    this.breakdown = { ...s.breakdown };
    this.levelRestarts++;
    this.loadLevel(this.level, this.levelDef);
  }

  // --- simulation ---

  private step(): void {
    this.tick++;
    this.t = tbTickTime(this.tick);
    this.savePositions();
    if (this.tick % 6 === 0) this.hudVersion++;
    if (this.banner && this.tick >= this.banner.until) this.banner = null;
    if (this.phase === "levelComplete") return;
    this.updateRacket();
    this.updateRows();
    if (this.phase === "ready") {
      this.holdBalls();
      return;
    }
    this.levelTicks++;
    this.updateEffects();
    this.updateBalls();
    this.updateLasers();
    this.updateDrops();
    this.resolveExplosions();
    this.cleanup();
    if (this.levelBricksDestroyed >= this.levelBricksTotal) this.completeLevel();
    else if (this.balls.length === 0) this.loseLife();
  }

  private savePositions() {
    this.racket.px = this.racket.x;
    for (const b of this.balls) { b.px = b.x; b.py = b.y; }
    for (const row of this.rows) row.poffset = row.offset;
    for (const k of this.bricks) k.px = k.x;
    for (const d of this.drops) d.py = d.y;
    for (const l of this.lasers) l.py = l.y;
  }

  private updateRacket() {
    const r = this.racket;
    const target = this.racketTargetWidth;
    if (r.w < target) r.w = Math.min(target, r.w + TB_RACKET.resizeSpeed);
    else if (r.w > target) r.w = Math.max(target, r.w - TB_RACKET.resizeSpeed);
    let nx = r.x;
    if (r.mode === "keys") nx += r.dir * TB_RACKET.keySpeed;
    else nx += clamp(r.targetX - r.x, -TB_RACKET.pointerSpeed, TB_RACKET.pointerSpeed);
    nx = clamp(nx, r.w / 2, W - r.w / 2);
    r.vx = nx - r.x;
    r.x = nx;
  }

  private updateRows() {
    this.rows.forEach((row, i) => {
      if (!row.moving) return;
      row.offset += row.dir * row.speed;
      if (row.offset > row.max) { row.offset = row.max; row.dir = -1; }
      if (row.offset < row.min) { row.offset = row.min; row.dir = 1; }
      for (const k of this.bricks) if (k.row === i) k.x = k.baseX + row.offset;
    });
  }

  private holdBalls() {
    for (const b of this.balls) {
      b.x = this.racket.x;
      b.y = RACKET_TOP - b.r;
    }
  }

  private updateEffects() {
    for (const b of TB_TIMED_BONUSES) {
      if (this.effects[b] <= 0) continue;
      this.effects[b]--;
      if (this.effects[b] === 0) {
        this.emit({ type: "bonusExpire", kind: b });
        this.hudVersion++;
      }
    }
    if (this.effects.laser > 0) {
      if (--this.laserCd <= 0) {
        this.laserCd = TB_BONUS_RULES.laserCooldown;
        const r = this.racket;
        for (const x of [r.x - r.w / 2 + 8, r.x + r.w / 2 - 8]) {
          if (this.lasers.length >= TB_BONUS_RULES.maxLasers) break;
          this.lasers.push({ id: this.nextId++, x, y: RACKET_TOP - TB_BONUS_RULES.laserLength, py: RACKET_TOP - TB_BONUS_RULES.laserLength, dead: false });
        }
        this.emit({ type: "laser", x: r.x, y: RACKET_TOP });
      }
    } else this.laserCd = 0;
  }

  private updateBalls() {
    const speed = this.ballSpeed;
    for (const b of this.balls) {
      if (b.dead) continue;
      if (b.stuck) { b.x = this.racket.x; b.y = RACKET_TOP - b.r; continue; }
      this.normalize(b, speed);
      const steps = Math.max(1, Math.ceil(speed / TB_BALL.maxStep));
      for (let i = 0; i < steps && !b.dead; i++) {
        const ox = b.x;
        const oy = b.y;
        b.x += b.vx / steps;
        b.y += b.vy / steps;
        this.collideWalls(b);
        this.collideBricks(b, ox, oy);
        this.collideRacket(b);
        this.collideShield(b);
        if (b.y - b.r > H) b.dead = true;
      }
    }
  }

  /** Keeps the ball at `speed` and never too flat. */
  private normalize(b: TbBall, speed: number) {
    const s = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    if (s === 0) { b.vx = 0; b.vy = -speed; return; }
    b.vx = (b.vx * speed) / s;
    b.vy = (b.vy * speed) / s;
    const minVy = speed * TB_BALL.minVertical;
    if (Math.abs(b.vy) < minVy) {
      b.vy = (b.vy < 0 ? -1 : 1) * minVy;
      b.vx = (b.vx < 0 ? -1 : 1) * Math.sqrt(speed * speed - minVy * minVy);
    }
  }

  private collideWalls(b: TbBall) {
    if (b.x - b.r < 0) {
      b.x = b.r;
      if (b.vx < 0) { b.vx = -b.vx; this.emit({ type: "wallHit", x: b.x - b.r, y: b.y }); }
    } else if (b.x + b.r > W) {
      b.x = W - b.r;
      if (b.vx > 0) { b.vx = -b.vx; this.emit({ type: "wallHit", x: b.x + b.r, y: b.y }); }
    }
    if (b.y - b.r < 0) {
      b.y = b.r;
      if (b.vy < 0) { b.vy = -b.vy; this.emit({ type: "wallHit", x: b.x, y: 0 }); }
    }
  }

  private overlaps(b: TbBall, k: TbBrick): { dx: number; dy: number } | null {
    const cx = clamp(b.x, k.x, k.x + k.w);
    const cy = clamp(b.y, k.y, k.y + k.h);
    const dx = b.x - cx;
    const dy = b.y - cy;
    return dx * dx + dy * dy < b.r * b.r ? { dx, dy } : null;
  }

  private collideBricks(b: TbBall, ox: number, oy: number) {
    if (b.y - b.r > this.bricksBottom) return;
    const fire = this.effects.fire > 0;
    let flipX = 0;
    let flipY = 0;
    let bounced = false;
    for (const k of this.bricks) {
      if (k.dead) continue;
      const hit = this.overlaps(b, k);
      if (!hit) continue;
      if (fire) {
        // Fire Ball: breaks everything it touches and keeps flying.
        this.destroyBrick(k);
        continue;
      }
      // Which side of the brick the ball is on, and whether it is moving into the brick there.
      const sideX = b.x < k.x + k.w / 2 ? -1 : 1;
      const sideY = b.y < k.y + k.h / 2 ? -1 : 1;
      const intoX = b.vx * sideX < 0;
      const intoY = b.vy * sideY < 0;
      const outX = ox < k.x || ox > k.x + k.w;
      const outY = oy < k.y || oy > k.y + k.h;
      let horizontal = outX && !outY ? true : outY && !outX ? false : !outX && !outY ? false : Math.abs(hit.dx) > Math.abs(hit.dy);
      // A corner touch reflects the axis the ball actually moves in along (never a no-op flip).
      if (horizontal && !intoX && intoY) horizontal = false;
      else if (!horizontal && !intoY && intoX) horizontal = true;
      // Already leaving the brick: not a new hit.
      if (horizontal ? !intoX : !intoY) continue;
      bounced = true;
      if (horizontal) flipX = sideX;
      else flipY = sideY;
      this.hitBrick(k);
    }
    if (!bounced) return;
    if (flipX) b.vx = flipX * Math.abs(b.vx);
    if (flipY) b.vy = flipY * Math.abs(b.vy);
    b.x = ox;
    b.y = oy;
    // A sliding row can move into a resting position: push the ball out vertically.
    for (const k of this.bricks) {
      if (k.dead || !this.overlaps(b, k)) continue;
      const above = b.y < k.y + k.h / 2;
      b.y = above ? k.y - b.r - 0.5 : k.y + k.h + b.r + 0.5;
      b.vy = above ? -Math.abs(b.vy) : Math.abs(b.vy);
    }
  }

  private collideRacket(b: TbBall) {
    const r = this.racket;
    if (b.vy <= 0 || b.y + b.r < RACKET_TOP || b.y > TB_RACKET.y) return;
    const half = r.w / 2;
    if (b.x < r.x - half - b.r || b.x > r.x + half + b.r) return;
    const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    // Where the ball meets the strings sets the angle; a moving racket adds a little spin.
    const offset = clamp((b.x - r.x) / (half + b.r) + r.vx * 0.015, -1, 1);
    b.vx = speed * offset * TB_BALL.maxAngle;
    b.vy = -Math.sqrt(speed * speed - b.vx * b.vx);
    b.y = RACKET_TOP - b.r;
    r.hitTick = this.tick;
    this.racketHits++;
    this.levelRacketHits++;
    this.emit({ type: "racketHit", x: b.x, y: RACKET_TOP, power: Math.abs(offset) });
  }

  private collideShield(b: TbBall) {
    if (this.shield <= 0 || b.vy <= 0 || b.y + b.r < TB_BONUS_RULES.shieldY) return;
    b.y = TB_BONUS_RULES.shieldY - b.r;
    b.vy = -Math.abs(b.vy);
    this.shield--;
    this.hudVersion++;
    this.emit({ type: "shieldSave", x: b.x, y: TB_BONUS_RULES.shieldY });
  }

  /** A normal hit (ball or laser): steel resists, other bricks lose one hit point. */
  private hitBrick(k: TbBrick) {
    k.hitTick = this.tick;
    if (k.type === "steel") {
      this.emit({ type: "steelHit", x: k.x + k.w / 2, y: k.y + k.h / 2 });
      return;
    }
    k.hp--;
    if (k.hp > 0) {
      this.emit({ type: "brickHit", x: k.x + k.w / 2, y: k.y + k.h / 2, color: TB_BRICKS[k.type].color });
      this.hudVersion++;
      return;
    }
    this.destroyBrick(k);
  }

  private destroyBrick(k: TbBrick) {
    if (k.dead) return;
    k.dead = true;
    k.hp = 0;
    const info = TB_BRICKS[k.type];
    if (info.required) { this.bricksDestroyed++; this.levelBricksDestroyed++; } else this.steelDestroyed++;
    // Combo: breaks within the window continue the streak (×2 … ×5).
    this.streak = this.tick - this.lastBreakTick <= TB_SCORING.comboWindow ? this.streak + 1 : 1;
    this.lastBreakTick = this.tick;
    const mult = tbComboMultiplier(this.streak);
    if (mult > this.maxCombo) this.maxCombo = mult;
    const cx = k.x + k.w / 2;
    const cy = k.y + k.h / 2;
    this.breakdown.brickPoints += info.points;
    this.breakdown.comboPoints += info.points * (mult - 1);
    this.addScore(info.points * mult, cx, cy);
    if (mult > 1 && this.streak <= TB_SCORING.maxCombo) this.emit({ type: "combo", x: cx, y: cy, multiplier: mult });
    this.emit({ type: "brickBreak", x: cx, y: cy, w: k.w, h: k.h, color: info.color, strong: k.maxHp > 1 });

    switch (k.type) {
      case "bonus":
        this.spawnDrop(cx, cy, this.pickBonus());
        break;
      case "explosive":
        this.pendingExplosions.push(k);
        break;
      case "mystery": {
        this.emit({ type: "mystery", x: cx, y: cy });
        const roll = this.rng();
        if (roll < 0.4) this.spawnDrop(cx, cy, this.pickBonus());
        else if (roll < 0.65) this.pendingExplosions.push(k);
        else {
          this.breakdown.bonusPoints += TB_SCORING.mysteryPoints;
          this.addScore(TB_SCORING.mysteryPoints, cx, cy - 14);
        }
        break;
      }
      default:
        if (this.rng() < this.diff.dropChance) this.spawnDrop(cx, cy, this.pickBonus());
    }
  }

  /** Explosions destroy the 8 neighbours (except steel); chains are resolved in order. */
  private resolveExplosions() {
    while (this.pendingExplosions.length > 0) {
      const e = this.pendingExplosions.shift()!;
      let count = 0;
      for (const k of this.bricks) {
        if (k.dead || k.type === "steel" || Math.abs(k.row - e.row) > 1 || Math.abs(k.col - e.col) > 1) continue;
        this.destroyBrick(k);
        count++;
      }
      this.explosions++;
      const cx = e.x + e.w / 2;
      const cy = e.y + e.h / 2;
      if (count >= 2) {
        const bonus = count * TB_SCORING.explosionNeighbourPoints;
        this.breakdown.explosionPoints += bonus;
        this.addScore(bonus, cx, cy - 16);
      }
      this.emit({ type: "explosion", x: cx, y: cy, count });
    }
  }

  private pickBonus(): TbBonus {
    const weight = (b: TbBonus) => TB_BONUS_INFO[b].weight * (TB_BONUS_INFO[b].harmful ? this.diff.harmfulWeight : 1);
    const total = TB_BONUSES.reduce((s, b) => s + weight(b), 0);
    let roll = this.rng() * total;
    for (const b of TB_BONUSES) {
      roll -= weight(b);
      if (roll < 0) return b;
    }
    return "score";
  }

  private spawnDrop(x: number, y: number, kind: TbBonus) {
    if (this.drops.length >= TB_BONUS_RULES.maxDrops) return;
    this.drops.push({ id: this.nextId++, kind, x, y, py: y, dead: false });
  }

  private updateDrops() {
    const r = this.racket;
    const hw = TB_BONUS_RULES.dropWidth / 2;
    const hh = TB_BONUS_RULES.dropHeight / 2;
    for (const d of this.drops) {
      d.y += TB_BONUS_RULES.dropSpeed;
      if (d.y + hh >= RACKET_TOP && d.y - hh <= RACKET_BOTTOM && Math.abs(d.x - r.x) <= r.w / 2 + hw) {
        d.dead = true;
        this.collect(d);
      } else if (d.y - hh > H) d.dead = true;
    }
  }

  private collect(d: TbDrop) {
    this.bonusesCollected++;
    this.emit({ type: "bonusCollect", x: d.x, y: d.y, kind: d.kind });
    this.applyBonus(d.kind);
    this.hudVersion++;
  }

  private applyBonus(kind: TbBonus) {
    const info = TB_BONUS_INFO[kind];
    if (info.ticks > 0) {
      const timed = kind as TbTimedBonus;
      if (info.cancels && this.effects[info.cancels] > 0) this.effects[info.cancels] = 0;
      if (this.effects[timed] <= 0) {
        const active = TB_TIMED_BONUSES.filter((b) => this.effects[b] > 0);
        if (active.length >= TB_BONUS_RULES.maxActive) {
          // Too many at once: the one closest to running out makes room.
          const oldest = active.reduce((a, b) => (this.effects[b] < this.effects[a] ? b : a));
          this.effects[oldest] = 0;
          this.emit({ type: "bonusExpire", kind: oldest });
        }
      }
      this.effects[timed] = info.ticks;
      if (timed === "laser") this.laserCd = 1;
    } else {
      switch (kind) {
        case "multi": this.splitBalls(); break;
        case "life":
          if (this.lives < TB_MAX_LIVES) { this.lives++; this.emit({ type: "extraLife" }); }
          else { this.breakdown.bonusPoints += TB_SCORING.lifeOverflowPoints; this.addScore(TB_SCORING.lifeOverflowPoints, this.racket.x, RACKET_TOP - 20); }
          break;
        case "shield": this.shield = 1; break;
        case "score":
          this.breakdown.bonusPoints += TB_SCORING.scoreBonus;
          this.addScore(TB_SCORING.scoreBonus, this.racket.x, RACKET_TOP - 20);
          break;
        default: break;
      }
    }
    this.emit({ type: "bonusActivate", kind });
  }

  /** Multi Ball: every flying ball gets two companions at ±25°. */
  private splitBalls() {
    const { cos, sin } = TB_SPLIT_ROTATION;
    const sources = this.balls.filter((b) => !b.dead && !b.stuck);
    for (const b of sources) {
      for (const s of [sin, -sin]) {
        if (this.balls.length >= TB_BALL.maxBalls) return;
        this.balls.push({
          id: this.nextId++, x: b.x, y: b.y, px: b.x, py: b.y, r: b.r, stuck: false, dead: false,
          vx: b.vx * cos - b.vy * s, vy: b.vx * s + b.vy * cos,
        });
      }
    }
  }

  private updateLasers() {
    for (const l of this.lasers) {
      l.y -= TB_BONUS_RULES.laserSpeed;
      if (l.y + TB_BONUS_RULES.laserLength < 0) { l.dead = true; continue; }
      // The lowest brick in the bolt's path takes the hit.
      let target: TbBrick | null = null;
      for (const k of this.bricks) {
        if (k.dead || l.x < k.x || l.x > k.x + k.w) continue;
        if (l.y > k.y + k.h || l.y + TB_BONUS_RULES.laserLength < k.y) continue;
        if (!target || k.y > target.y) target = k;
      }
      if (target) {
        l.dead = true;
        this.hitBrick(target);
      }
    }
  }

  private cleanup() {
    if (this.balls.some((b) => b.dead)) this.balls = this.balls.filter((b) => !b.dead);
    if (this.drops.some((d) => d.dead)) this.drops = this.drops.filter((d) => !d.dead);
    if (this.lasers.some((l) => l.dead)) this.lasers = this.lasers.filter((l) => !l.dead);
  }

  private clearPlay() {
    this.drops = [];
    this.lasers = [];
    this.pendingExplosions = [];
    this.effects = emptyEffects();
    this.streak = 0;
  }

  private loseLife() {
    this.lives--;
    this.livesLost++;
    this.levelLivesLost++;
    this.clearPlay();
    this.emit({ type: "lifeLost", x: this.racket.x });
    if (this.lives <= 0) {
      this.lives = 0;
      this.emit({ type: "gameOver" });
      this.end();
      return;
    }
    this.racket.w = this.racketTargetWidth;
    this.serve();
    this.showBanner("М'яч втрачено", `Залишилось життів: ${this.lives}`, 120);
  }

  private completeLevel() {
    const g = TB_SCORING;
    const durationMs = this.ticksToMs(this.levelTicks);
    const lifeBonus = this.lives * g.lifeBonus;
    const timeBonus = Math.max(0, this.levelDef.parSeconds - Math.floor(this.levelTicks / 60)) * g.timeBonusPerSecond;
    const perfect = this.levelLivesLost === 0;
    const perfectBonus = perfect ? g.perfectBonus + g.perfectPerLevel * this.level : 0;
    this.breakdown.lifePoints += lifeBonus;
    this.breakdown.timePoints += timeBonus;
    this.breakdown.perfectPoints += perfectBonus;
    this.score += lifeBonus + timeBonus + perfectBonus;
    this.levelsCompleted++;
    if (perfect) this.perfectLevels++;
    if (this.fastestLevelMs === 0 || durationMs < this.fastestLevelMs) this.fastestLevelMs = durationMs;
    this.lastLevel = {
      level: this.level, name: this.levelDef.name, points: this.score - this.levelStartScore,
      bricks: this.levelBricksDestroyed, durationMs, lifeBonus, timeBonus, perfectBonus, perfect,
    };
    this.balls = [];
    this.clearPlay();
    this.emit({ type: "levelComplete", level: this.level, perfect });
    if (this.settings.mode === "classic" && this.level >= TB_CLASSIC_LEVEL_COUNT) {
      this.victory = true;
      this.emit({ type: "victory" });
      this.end();
      return;
    }
    this.phase = "levelComplete";
    this.hudVersion++;
  }

  private addScore(points: number, x: number, y: number) {
    this.score += points;
    this.hudVersion++;
    this.emit({ type: "points", x, y, value: points });
  }

  private showBanner(text: string, sub: string, ticks: number) {
    this.banner = { id: this.nextId++, text, sub, until: this.tick + ticks };
    this.hudVersion++;
  }

  private emit(fx: TbFx) {
    if (this.fxOn) this.fxQueue.push(fx);
  }

  private end() {
    this.over = true;
    this.phase = "over";
    this.endedAt = this.t;
    this.hudVersion++;
  }
}

/**
 * Replays an input log from scratch up to game time `untilMs` and returns the authoritative final
 * stats. The caller bounds `untilMs` (claimed duration, session wall time), so a log that never
 * ends the game can't keep the server busy.
 */
export function replayTennisBreakout(
  settings: TennisBreakoutSettings, events: readonly TbEvent[], untilMs: number,
): TennisBreakoutStats {
  const game = new TennisBreakoutGame(settings);
  for (const e of events) {
    if (e.t > untilMs) break;
    game.input(e.action, e.t, e.x);
  }
  game.advance(untilMs);
  return game.stats();
}
