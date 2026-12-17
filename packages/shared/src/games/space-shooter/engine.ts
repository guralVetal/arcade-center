/**
 * Deterministic Space Shooter engine shared by the browser (to play) and the backend (to verify).
 *
 * The simulation advances in fixed ticks of exactly 1/60 s of game time (tick k runs at
 * ⌊k·50/3⌋ ms, pauses excluded). The only inputs are timestamped state changes — the movement
 * direction, holding the trigger, bomb and weapon switching — so the server replays the log from
 * the server-issued seed and recomputes every number the client claims. All randomness that
 * affects the game comes from the seeded RNG; purely visual effects are produced by the renderer
 * from the `fx` queue (recorded only on the client).
 */
import { createEventCodec, type TimedEvent } from "../events.js";
import { createRng } from "../cube-lines/engine.js";
import {
  SPACE_ASTEROIDS,
  SPACE_BEAM,
  SPACE_BLAST,
  SPACE_BONUSES,
  SPACE_BONUS_INFO,
  SPACE_BONUS_TICKS,
  SPACE_BOSSES,
  SPACE_BOSS_CONTACT_DAMAGE,
  SPACE_BOSS_EVERY,
  SPACE_BOSS_PHASE_SPEED,
  SPACE_BOSS_TYPES,
  SPACE_DIRS,
  SPACE_ENEMIES,
  SPACE_ENEMY_SHOTS,
  SPACE_HEALTH_BONUS,
  SPACE_DENSITY,
  SPACE_HEIGHT,
  SPACE_LIFE_OVERFLOW_POINTS,
  SPACE_LIMITS,
  SPACE_MAX_LEVEL,
  SPACE_MAX_WEAPON_LEVEL,
  SPACE_MIN_LEVEL,
  SPACE_MODES,
  SPACE_PLAYER,
  SPACE_SCORE_BONUS_POINTS,
  SPACE_SCORING,
  SPACE_WAVES,
  SPACE_WEAPONS,
  SPACE_WEAPON_INFO,
  SPACE_WIDTH,
  spaceComboMultiplier,
  spaceLevel,
  spaceWeaponDamage,
  type SpaceAsteroidType,
  type SpaceBonus,
  type SpaceBossAttack,
  type SpaceBossType,
  type SpaceEnemyShot,
  type SpaceEnemyType,
  type SpaceLevel,
  type SpaceMode,
  type SpaceProgression,
  type SpaceWeapon,
} from "./config.js";

export * from "./config.js";

const W = SPACE_WIDTH;
const H = SPACE_HEIGHT;

/** Game time (ms) of tick `k`. */
export const spaceTickTime = (k: number): number => Math.floor((k * 50) / 3);
/** The last tick that runs at or before game time `t` (ms): the largest k with ⌊k·50/3⌋ ≤ t. */
export const spaceTicksAt = (t: number): number => Math.floor((3 * (Math.max(0, Math.floor(t)) + 1) - 1) / 50);

// --- Inputs -----------------------------------------------------------------------------------

export const SPACE_MOVES = ["stop", "up", "upRight", "right", "downRight", "down", "downLeft", "left", "upLeft"] as const;
export type SpaceMove = (typeof SPACE_MOVES)[number];
export type SpaceAction = SpaceMove | "fireOn" | "fireOff" | "bomb" | "nextWeapon" | "prevWeapon";
export type SpaceEvent = TimedEvent<SpaceAction>;

const D = 0.707107;
const MOVE_VECTORS: Record<SpaceMove, readonly [number, number]> = {
  stop: [0, 0], up: [0, -1], upRight: [D, -D], right: [1, 0], downRight: [D, D],
  down: [0, 1], downLeft: [-D, D], left: [-1, 0], upLeft: [-D, -D],
};

/** Direction from horizontal/vertical intent (-1, 0, 1 each). */
export const spaceMoveFor = (dx: number, dy: number): SpaceMove => {
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  if (sx === 0 && sy === 0) return "stop";
  if (sx === 0) return sy < 0 ? "up" : "down";
  if (sy === 0) return sx < 0 ? "left" : "right";
  if (sy < 0) return sx < 0 ? "upLeft" : "upRight";
  return sx < 0 ? "downLeft" : "downRight";
};

export const spaceEventCodec = createEventCodec<SpaceAction>({
  stop: "a", up: "b", upRight: "c", right: "d", downRight: "e", down: "f", downLeft: "g", left: "h", upLeft: "i",
  fireOn: "j", fireOff: "k", bomb: "l", nextWeapon: "n", prevWeapon: "p",
});

// --- Settings & stats -------------------------------------------------------------------------

export interface SpaceShooterSettings {
  seed: number;
  difficulty: number;
  mode: SpaceMode;
  progression: SpaceProgression;
}

export interface SpaceShooterStats {
  score: number;
  /** Highest difficulty level reached during the game. */
  level: number;
  /** Difficulty chosen before the game. */
  difficulty: number;
  durationMs: number;
  over: boolean;
  wave: number;
  maxWave: number;
  wavesCompleted: number;
  perfectWaves: number;
  asteroidsDestroyed: number;
  enemiesDestroyed: number;
  aliensDestroyed: number;
  bossesDefeated: number;
  /** Bit i set = weapon `SPACE_WEAPONS[i]` was fired. */
  weaponsMask: number;
  weaponsUsed: number;
  /** Index into `SPACE_WEAPONS` of the most fired weapon. */
  favoriteWeapon: number;
  shotsFired: number;
  damageTaken: number;
  hitsTaken: number;
  bonusesCollected: number;
  bombsUsed: number;
  maxCombo: number;
  maxChain: number;
  livesLost: number;
  critKills: number;
  scoreBreakdown: {
    killPoints: number;
    comboPoints: number;
    chainPoints: number;
    critPoints: number;
    wavePoints: number;
    bossPoints: number;
    bonusPoints: number;
    survivalPoints: number;
  };
}

// --- Entities ---------------------------------------------------------------------------------

interface Body {
  id: number;
  x: number;
  y: number;
  /** Position at the start of the tick (for render interpolation). */
  px: number;
  py: number;
  vx: number;
  vy: number;
  r: number;
}

export interface SpacePlayer extends Body {
  health: number;
  lives: number;
  bombs: number;
  invuln: number;
  shieldTicks: number;
  speedTicks: number;
  rapidTicks: number;
  weapon: SpaceWeapon;
  /** Level per weapon (0 = not unlocked). */
  weapons: Record<SpaceWeapon, number>;
  fireCd: number;
  beamCharge: number;
  beamTicks: number;
  beamCooldown: number;
  beamOn: boolean;
  /** Ticks since the last hit (for the damage flash). */
  hitFlash: number;
}

interface Destructible extends Body {
  hp: number;
  maxHp: number;
  armor: number;
  flash: number;
  dead: boolean;
}

export interface SpaceAsteroid extends Destructible {
  cat: "asteroid";
  type: SpaceAsteroidType;
  rot: number;
  spin: number;
  variant: number;
}

export interface SpaceEnemy extends Destructible {
  cat: "enemy";
  type: SpaceEnemyType;
  age: number;
  fireCd: number;
  baseX: number;
  targetY: number;
  phase: number;
  leaveAt: number;
  /** Part of the current wave (must be resolved to complete it). */
  fromWave: boolean;
}

export interface SpaceBoss extends Destructible {
  cat: "boss";
  type: SpaceBossType;
  index: number;
  age: number;
  entering: boolean;
  phase: number;
  attackCd: number;
  attackIdx: number;
  burstLeft: number;
  burstCd: number;
  burstKind: "aimed" | "spiral";
  spiralIdx: number;
  ringOffset: number;
}

export type SpaceTarget = SpaceAsteroid | SpaceEnemy;

export interface SpaceBullet {
  id: number;
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  r: number;
  damage: number;
  weapon: SpaceWeapon;
  age: number;
  life: number;
  /** Plasma: targets it can still pass through; others: 0. */
  pierce: number;
  hit: number[];
  target: SpaceTarget | SpaceBoss | null;
  dead: boolean;
}

export interface SpaceEnemyBullet {
  id: number;
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  r: number;
  damage: number;
  kind: SpaceEnemyShot;
  /** Acid: where it lands and becomes a hazard zone. */
  tx: number;
  ty: number;
  dead: boolean;
}

export interface SpacePickup {
  id: number;
  x: number;
  y: number;
  px: number;
  py: number;
  type: SpaceBonus;
  weapon: SpaceWeapon | null;
  age: number;
  dead: boolean;
}

export interface SpaceHazard {
  id: number;
  kind: "zone" | "column";
  x: number;
  y: number;
  /** Zone radius / column half width. */
  r: number;
  warn: number;
  life: number;
  age: number;
  damage: number;
  dead: boolean;
}

export type SpacePhase = "wave" | "cleared" | "bossWarning" | "boss" | "bossDefeated" | "survival";

export interface SpaceBanner {
  id: number;
  text: string;
  sub: string;
  kind: "wave" | "cleared" | "boss" | "victory" | "level" | "life" | "info";
  until: number;
}

/** Visual/audio effects for the renderer (only recorded when `fx` is enabled). */
export type SpaceFx =
  | { type: "explosion"; x: number; y: number; size: number; color: string }
  | { type: "hit"; x: number; y: number; color: string }
  | { type: "shot"; weapon: SpaceWeapon }
  | { type: "enemyShot" }
  | { type: "playerHit"; x: number; y: number }
  | { type: "shieldHit"; x: number; y: number }
  | { type: "lifeLost"; x: number; y: number }
  | { type: "pickup"; x: number; y: number; bonus: SpaceBonus }
  | { type: "points"; x: number; y: number; value: number; crit: boolean }
  | { type: "bomb" }
  | { type: "bossWarning" }
  | { type: "bossSpawn" }
  | { type: "bossPhase"; phase: number }
  | { type: "bossDefeated"; x: number; y: number }
  | { type: "waveComplete" }
  | { type: "levelUp"; level: number }
  | { type: "gameOver"; x: number; y: number };

interface PlanEntry {
  at: number;
  seq: number;
  kind: "enemy" | "group" | "asteroid";
  type: SpaceEnemyType | SpaceAsteroidType;
  count: number;
}

const ENEMY_COLORS: Record<SpaceEnemyType, string> = {
  fighter: "#f87171", heavy: "#fb923c", interceptor: "#facc15", alien: "#4ade80", spitter: "#a3e635",
};
const ASTEROID_COLORS: Record<SpaceAsteroidType, string> = {
  small: "#a8a29e", medium: "#a8a29e", large: "#d6d3d1", armored: "#94a3b8", explosive: "#f97316",
};

// Uniform grid for the bullet/target broad phase.
const CELL = 80;
const GRID_COLS = Math.ceil(W / CELL);
const GRID_Y0 = -160;
const GRID_ROWS = Math.ceil((H - GRID_Y0) / CELL);
/** Max projectile radius — targets are inserted with this margin so bullets test one cell. */
const GRID_MARGIN = 9;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
/** Triangle wave in [-1, 1] with the given period (ticks). */
const tri = (t: number, period: number) => 1 - 4 * Math.abs(((t % period) + period) % period / period - 0.5);
/** Removes dead items in place (keeps order). */
const compact = <T extends { dead: boolean }>(arr: T[]) => {
  let j = 0;
  for (let i = 0; i < arr.length; i++) if (!arr[i]!.dead) arr[j++] = arr[i]!;
  arr.length = j;
};

export const clampSpaceLevel = (level: number): number =>
  Math.min(SPACE_MAX_LEVEL, Math.max(SPACE_MIN_LEVEL, Math.trunc(level)));

/** Level used for wave `n` (Progressive: +1 after every boss, i.e. every 5 waves). */
export const spaceLevelForWave = (start: number, wave: number, progression: SpaceProgression): number =>
  progression === "progressive"
    ? clampSpaceLevel(start + Math.floor((wave - 1) / SPACE_BOSS_EVERY))
    : clampSpaceLevel(start);

export interface SpaceEngineOptions {
  /** Record visual/audio effects for the renderer (the server leaves this off). */
  fx?: boolean;
}

export class SpaceShooterGame {
  readonly settings: SpaceShooterSettings;
  readonly events: SpaceEvent[] = [];

  tick = 0;
  /** Game time of the last processed tick (ms). */
  t = 0;
  over = false;
  endedAt: number | null = null;

  level: number;
  maxLevel: number;
  wave = 0;
  maxWave = 0;
  wavesCompleted = 0;
  perfectWaves = 0;
  phase: SpacePhase = "wave";
  phaseTick = 0;

  move: SpaceMove = "stop";
  firing = false;

  player: SpacePlayer;
  asteroids: SpaceAsteroid[] = [];
  enemies: SpaceEnemy[] = [];
  boss: SpaceBoss | null = null;
  bullets: SpaceBullet[] = [];
  enemyBullets: SpaceEnemyBullet[] = [];
  pickups: SpacePickup[] = [];
  hazards: SpaceHazard[] = [];
  banner: SpaceBanner | null = null;

  score = 0;
  comboKills = 0;
  maxCombo = 1;
  chain = 0;
  maxChain = 0;
  asteroidsDestroyed = 0;
  enemiesDestroyed = 0;
  aliensDestroyed = 0;
  bossesDefeated = 0;
  damageTaken = 0;
  hitsTaken = 0;
  bonusesCollected = 0;
  bombsUsed = 0;
  livesLost = 0;
  critKills = 0;
  shotsByWeapon: number[] = SPACE_WEAPONS.map(() => 0);
  breakdown = {
    killPoints: 0, comboPoints: 0, chainPoints: 0, critPoints: 0,
    wavePoints: 0, bossPoints: 0, bonusPoints: 0, survivalPoints: 0,
  };

  /** Bumped whenever something the HUD shows changes (and every 1/10 s for timers). */
  hudVersion = 0;

  private readonly rng: () => number;
  private readonly fxOn: boolean;
  private fxQueue: SpaceFx[] = [];
  private nextId = 1;
  private plan: PlanEntry[] = [];
  private planIdx = 0;
  private waveDamaged = false;
  private lastKillTick = -1000;
  private survivalTicks = 0;
  private nextAsteroidAt = 0;
  private nextEnemyAt = 0;
  private bossCount = 0;
  private pendingBlasts: { x: number; y: number; r: number }[] = [];
  private readonly grid: SpaceTarget[][] = Array.from({ length: GRID_COLS * GRID_ROWS }, () => []);

  constructor(settings: SpaceShooterSettings, options: SpaceEngineOptions = {}) {
    if (!SPACE_MODES[settings.mode]?.available) throw new Error(`Space Shooter mode "${settings.mode}" is not available`);
    const difficulty = clampSpaceLevel(settings.difficulty);
    // Survival always ramps up; the setting only matters for Classic.
    const progression: SpaceProgression = settings.mode === "survival" ? "progressive" : settings.progression;
    this.settings = { ...settings, difficulty, progression };
    this.level = difficulty;
    this.maxLevel = difficulty;
    this.rng = createRng(settings.seed);
    this.fxOn = options.fx === true;
    this.player = {
      id: this.nextId++, x: W / 2, y: H - 90, px: W / 2, py: H - 90, vx: 0, vy: 0, r: SPACE_PLAYER.radius,
      health: SPACE_PLAYER.maxHealth, lives: SPACE_PLAYER.startLives, bombs: SPACE_PLAYER.startBombs,
      invuln: 90, shieldTicks: 0, speedTicks: 0, rapidTicks: 0,
      weapon: "laser",
      weapons: { laser: 1, double: 0, triple: 0, spread: 0, plasma: 0, missile: 0, beam: 0 },
      fireCd: 0, beamCharge: 0, beamTicks: 0, beamCooldown: 0, beamOn: false, hitFlash: 99,
    };
    if (settings.mode === "survival") {
      this.phase = "survival";
      this.wave = 1;
      this.maxWave = 1;
      this.nextAsteroidAt = 30;
      this.nextEnemyAt = 120;
      this.showBanner("Survival", "Протримайтеся якомога довше", "wave", 120);
    } else {
      this.startWave(1);
    }
  }

  get levelInfo(): SpaceLevel {
    return spaceLevel(this.level);
  }

  get comboMultiplier(): number {
    return spaceComboMultiplier(this.comboKills);
  }

  /** Runs the simulation up to game time `t`. Returns true when the HUD should refresh. */
  advance(t: number): boolean {
    const target = spaceTicksAt(t);
    const before = this.hudVersion;
    while (!this.over && this.tick < target) this.step();
    return this.hudVersion !== before;
  }

  /** Applies an input at game time `t`. Returns false when it changes nothing (not recorded). */
  input(action: SpaceAction, t: number): boolean {
    const at = Math.max(Math.floor(t), this.t, this.events.at(-1)?.t ?? 0);
    this.advance(at);
    if (this.over) return false;
    if (!this.apply(action)) return false;
    this.events.push({ t: at, action });
    this.hudVersion++;
    return true;
  }

  /** Effects produced since the last call (client only). */
  drainFx(): SpaceFx[] {
    const out = this.fxQueue;
    this.fxQueue = [];
    return out;
  }

  stats(): SpaceShooterStats {
    let favorite = 0;
    let mask = 0;
    this.shotsByWeapon.forEach((n, i) => {
      if (n > 0) mask |= 1 << i;
      if (n > this.shotsByWeapon[favorite]!) favorite = i;
    });
    let used = 0;
    for (let m = mask; m; m &= m - 1) used++;
    return {
      score: this.score,
      level: this.maxLevel,
      difficulty: this.settings.difficulty,
      durationMs: this.endedAt ?? this.t,
      over: this.over,
      wave: this.wave,
      maxWave: this.maxWave,
      wavesCompleted: this.wavesCompleted,
      perfectWaves: this.perfectWaves,
      asteroidsDestroyed: this.asteroidsDestroyed,
      enemiesDestroyed: this.enemiesDestroyed,
      aliensDestroyed: this.aliensDestroyed,
      bossesDefeated: this.bossesDefeated,
      weaponsMask: mask,
      weaponsUsed: used,
      favoriteWeapon: favorite,
      shotsFired: this.shotsByWeapon.reduce((s, n) => s + n, 0),
      damageTaken: this.damageTaken,
      hitsTaken: this.hitsTaken,
      bonusesCollected: this.bonusesCollected,
      bombsUsed: this.bombsUsed,
      maxCombo: this.maxCombo,
      maxChain: this.maxChain,
      livesLost: this.livesLost,
      critKills: this.critKills,
      scoreBreakdown: { ...this.breakdown },
    };
  }

  /** Ticks left of a bonus/timer for the HUD, in ms. */
  ticksToMs(ticks: number): number {
    return Math.max(0, Math.round((ticks * 50) / 3));
  }

  // --- inputs ---

  private apply(action: SpaceAction): boolean {
    const p = this.player;
    switch (action) {
      case "fireOn":
        if (this.firing) return false;
        this.firing = true;
        return true;
      case "fireOff":
        if (!this.firing) return false;
        this.firing = false;
        return true;
      case "bomb":
        if (p.bombs <= 0) return false;
        this.detonateBomb();
        return true;
      case "nextWeapon":
      case "prevWeapon": {
        const owned = SPACE_WEAPONS.filter((w) => p.weapons[w] > 0);
        if (owned.length < 2) return false;
        const i = owned.indexOf(p.weapon);
        const next = owned[(i + (action === "nextWeapon" ? 1 : owned.length - 1)) % owned.length]!;
        this.selectWeapon(next);
        return true;
      }
      default:
        if (action === this.move) return false;
        this.move = action;
        return true;
    }
  }

  private selectWeapon(w: SpaceWeapon) {
    const p = this.player;
    p.weapon = w;
    p.beamCharge = 0;
    p.beamTicks = 0;
    p.beamOn = false;
    p.fireCd = Math.min(p.fireCd, 6);
  }

  // --- simulation ---

  private step(): void {
    this.tick++;
    this.t = spaceTickTime(this.tick);
    this.phaseTick++;
    this.savePositions();
    this.updatePlayer();
    this.updateWeapon();
    this.updateDirector();
    this.updateAsteroids();
    this.updateEnemies();
    this.updateBoss();
    this.updateBullets();
    this.updateEnemyBullets();
    this.updatePickups();
    this.updateHazards();
    this.collide();
    this.resolveBlasts();
    this.cleanup();
    if (this.banner && this.tick >= this.banner.until) this.banner = null;
    if (this.tick % 6 === 0) this.hudVersion++;
  }

  private savePositions() {
    const p = this.player;
    p.px = p.x; p.py = p.y;
    for (const a of this.asteroids) { a.px = a.x; a.py = a.y; }
    for (const e of this.enemies) { e.px = e.x; e.py = e.y; }
    if (this.boss) { this.boss.px = this.boss.x; this.boss.py = this.boss.y; }
    for (const b of this.bullets) { b.px = b.x; b.py = b.y; }
    for (const b of this.enemyBullets) { b.px = b.x; b.py = b.y; }
    for (const k of this.pickups) { k.px = k.x; k.py = k.y; }
  }

  private updatePlayer() {
    const p = this.player;
    if (p.invuln > 0) p.invuln--;
    if (p.shieldTicks > 0) p.shieldTicks--;
    if (p.speedTicks > 0) p.speedTicks--;
    if (p.rapidTicks > 0) p.rapidTicks--;
    p.hitFlash++;
    const [mx, my] = MOVE_VECTORS[this.move];
    const max = SPACE_PLAYER.speed * (p.speedTicks > 0 ? SPACE_PLAYER.speedBoost : 1);
    p.vx += (mx * max - p.vx) * SPACE_PLAYER.accel;
    p.vy += (my * max - p.vy) * SPACE_PLAYER.accel;
    const nx = clamp(p.x + p.vx, p.r, W - p.r);
    const ny = clamp(p.y + p.vy, SPACE_PLAYER.minY, H - p.r - 6);
    if (nx !== p.x + p.vx) p.vx = 0;
    if (ny !== p.y + p.vy) p.vy = 0;
    // Snap tiny residual speeds to zero (keeps numbers out of the denormal range).
    if (p.vx > -0.001 && p.vx < 0.001) p.vx = 0;
    if (p.vy > -0.001 && p.vy < 0.001) p.vy = 0;
    p.x = nx;
    p.y = ny;
  }

  private weaponCooldown(w: SpaceWeapon, level: number): number {
    const base = SPACE_WEAPON_INFO[w].cooldown[level - 1]!;
    return this.player.rapidTicks > 0 ? Math.ceil(base * 0.55) : base;
  }

  private updateWeapon() {
    const p = this.player;
    if (p.fireCd > 0) p.fireCd--;
    const level = p.weapons[p.weapon];
    if (p.weapon === "beam") {
      this.updateBeam(level);
      return;
    }
    if (!this.firing || p.fireCd > 0) return;
    this.fire(p.weapon, level);
    p.fireCd = this.weaponCooldown(p.weapon, level);
  }

  private updateBeam(level: number) {
    const p = this.player;
    if (p.beamCooldown > 0) {
      p.beamCooldown--;
      p.beamOn = false;
      return;
    }
    if (!this.firing) {
      if (p.beamOn) p.beamCooldown = SPACE_BEAM.releaseCooldown;
      p.beamOn = false;
      p.beamCharge = 0;
      p.beamTicks = 0;
      return;
    }
    if (p.beamCharge < this.weaponCooldown("beam", level)) {
      p.beamCharge++;
      return;
    }
    if (!p.beamOn) this.emit({ type: "shot", weapon: "beam" });
    p.beamOn = true;
    if (p.beamTicks % 6 === 0) this.shotsByWeapon[SPACE_WEAPONS.indexOf("beam")]!++;
    p.beamTicks++;
    const halfW = SPACE_BEAM.halfWidth + 4 * (level - 1);
    const dmg = SPACE_WEAPON_INFO.beam.damage * spaceWeaponDamage(level);
    for (const tgt of [...this.asteroids, ...this.enemies]) {
      if (tgt.dead || tgt.y > p.y || tgt.y < -tgt.r) continue;
      if (Math.abs(tgt.x - p.x) <= halfW + tgt.r) this.damageTarget(tgt, dmg, false);
    }
    const b = this.boss;
    if (b && !b.dead && !b.entering && b.y < p.y && Math.abs(b.x - p.x) <= halfW + b.r) this.damageBoss(b, dmg);
    if (p.beamTicks >= SPACE_BEAM.duration + 30 * (level - 1)) {
      p.beamOn = false;
      p.beamTicks = 0;
      p.beamCharge = 0;
      p.beamCooldown = SPACE_BEAM.cooldown;
    }
  }

  private fire(w: SpaceWeapon, level: number) {
    const p = this.player;
    const dmg = SPACE_WEAPON_INFO[w].damage * spaceWeaponDamage(level);
    const x = p.x;
    const y = p.y - 18;
    this.shotsByWeapon[SPACE_WEAPONS.indexOf(w)]!++;
    this.emit({ type: "shot", weapon: w });
    switch (w) {
      case "laser":
        this.shoot(x, y, 0, -12, 3, dmg, w);
        break;
      case "double":
        this.shoot(x - 9, y + 4, 0, -12, 3, dmg, w);
        this.shoot(x + 9, y + 4, 0, -12, 3, dmg, w);
        break;
      case "triple":
        for (const vx of [-1.8, 0, 1.8]) this.shoot(x, y, vx, -11.5, 3, dmg, w);
        break;
      case "spread": {
        const n = level >= 3 ? 7 : 5;
        for (let i = 0; i < n; i++) this.shoot(x, y, -3.2 + (6.4 * i) / (n - 1), -10, 3, dmg, w, 55);
        break;
      }
      case "plasma":
        this.shoot(x, y - 4, 0, -8.5, 8, dmg, w, 120, 2 + level);
        break;
      case "missile":
        for (const ox of level >= 3 ? [-14, 14, 0] : [-14, 14]) {
          this.shoot(x + ox, y + 8, ox < 0 ? -2.2 : ox > 0 ? 2.2 : 0, -4, 4, dmg, w, 200);
        }
        break;
      case "beam":
        break;
    }
  }

  private shoot(x: number, y: number, vx: number, vy: number, r: number, damage: number, weapon: SpaceWeapon, life = 120, pierce = 0) {
    if (this.bullets.length >= SPACE_LIMITS.playerBullets) return;
    this.bullets.push({ id: this.nextId++, x, y, px: x, py: y, vx, vy, r, damage, weapon, age: 0, life, pierce, hit: [], target: null, dead: false });
  }

  // --- director: waves, stages, bosses ---

  private updateDirector() {
    switch (this.phase) {
      case "wave":
        while (this.planIdx < this.plan.length && this.plan[this.planIdx]!.at <= this.phaseTick) {
          this.spawnPlanned(this.plan[this.planIdx++]!);
        }
        if (this.planIdx >= this.plan.length && !this.enemies.some((e) => e.fromWave)) this.completeWave();
        break;
      case "cleared":
        if (this.phaseTick >= SPACE_WAVES.clearedTicks) {
          if (this.wave % SPACE_BOSS_EVERY === 0) this.startBossWarning();
          else this.startWave(this.wave + 1);
        }
        break;
      case "bossWarning":
        this.survivalTrickle();
        if (this.phaseTick >= SPACE_WAVES.bossWarningTicks) this.spawnBoss();
        break;
      case "boss":
        this.survivalTrickle();
        break;
      case "bossDefeated":
        if (this.phaseTick >= SPACE_WAVES.bossDefeatedTicks) {
          if (this.settings.mode === "survival") this.setPhase("survival");
          else this.startWave(this.wave + 1);
        }
        break;
      case "survival":
        this.updateSurvival();
        break;
    }
  }

  private setPhase(phase: SpacePhase) {
    this.phase = phase;
    this.phaseTick = 0;
    this.hudVersion++;
  }

  private setLevel(level: number) {
    if (level === this.level) return;
    const up = level > this.level;
    this.level = level;
    this.maxLevel = Math.max(this.maxLevel, level);
    if (up) {
      this.emit({ type: "levelUp", level });
      this.showBanner(`Складність: ${spaceLevel(level).name}`, spaceLevel(level).description, "level", 150);
    }
  }

  private get speedScale(): number {
    return 1 + Math.min(0.5, 0.012 * (this.wave - 1));
  }

  /** Enemies fire more often with every wave (also past level 5 and in Manual mode). */
  private get fireScale(): number {
    return this.levelInfo.fireInterval * Math.max(0.45, 1 - 0.025 * (this.wave - 1));
  }

  private startWave(n: number) {
    this.wave = n;
    this.maxWave = Math.max(this.maxWave, n);
    this.setLevel(spaceLevelForWave(this.settings.difficulty, n, this.settings.progression));
    this.setPhase("wave");
    this.waveDamaged = false;
    this.buildPlan(n);
    if (!this.banner || this.banner.kind !== "level") this.showBanner(`Wave ${n}`, n % SPACE_BOSS_EVERY === 0 ? "Після цієї хвилі — бос!" : "", "wave", 100);
  }

  private buildPlan(n: number) {
    const L = this.levelInfo;
    const growth = 1 + 0.12 * (n - 1);
    let enemies = Math.min(SPACE_WAVES.maxWaveEnemies, Math.round(L.waveEnemies * SPACE_DENSITY * growth));
    const asteroids = Math.min(SPACE_WAVES.maxWaveAsteroids, Math.round(L.waveAsteroids * SPACE_DENSITY * (1 + 0.08 * (n - 1))));
    const plan: PlanEntry[] = [];
    let seq = 0;
    let at = SPACE_WAVES.introTicks;
    while (enemies > 0) {
      const type = this.weighted(L.enemyWeights);
      if (type === "alien") {
        const count = Math.min(enemies, 3 + Math.floor(this.rng() * 3));
        plan.push({ at, seq: seq++, kind: "group", type, count });
        enemies -= count;
      } else {
        plan.push({ at, seq: seq++, kind: "enemy", type, count: 1 });
        enemies--;
      }
      at += Math.round(((45 + this.rng() * 55) * L.spawnGap) / Math.min(2, growth));
    }
    const span = Math.max(at, 600);
    for (let i = 0; i < asteroids; i++) {
      plan.push({ at: 20 + Math.floor(this.rng() * span), seq: seq++, kind: "asteroid", type: this.weighted(L.asteroidWeights), count: 1 });
    }
    plan.sort((a, b) => a.at - b.at || a.seq - b.seq);
    this.plan = plan;
    this.planIdx = 0;
  }

  private spawnPlanned(e: PlanEntry) {
    if (e.kind === "asteroid") this.spawnAsteroid(e.type as SpaceAsteroidType);
    else if (e.kind === "group") this.spawnGroup(e.type as SpaceEnemyType, e.count, true);
    else this.spawnEnemy(e.type as SpaceEnemyType, null, -30, true);
  }

  private completeWave() {
    this.wavesCompleted++;
    const points = SPACE_SCORING.wavePoints * this.wave;
    const perfect = !this.waveDamaged;
    const total = points + (perfect ? SPACE_SCORING.perfectWavePoints : 0);
    if (perfect) this.perfectWaves++;
    this.breakdown.wavePoints += total;
    this.score += total;
    this.emit({ type: "waveComplete" });
    this.showBanner("Wave Completed", `+${total}${perfect ? " · без пошкоджень!" : ""}`, "cleared", SPACE_WAVES.clearedTicks);
    this.setPhase("cleared");
  }

  private startBossWarning() {
    this.setPhase("bossWarning");
    const type = SPACE_BOSS_TYPES[this.bossCount % SPACE_BOSS_TYPES.length]!;
    this.emit({ type: "bossWarning" });
    this.showBanner("Warning!", `Наближається ${SPACE_BOSSES[type].title}`, "boss", SPACE_WAVES.bossWarningTicks);
  }

  private spawnBoss() {
    const index = this.bossCount++;
    const type = SPACE_BOSS_TYPES[index % SPACE_BOSS_TYPES.length]!;
    const info = SPACE_BOSSES[type];
    const cycle = Math.floor(index / SPACE_BOSS_TYPES.length);
    const hp = Math.round(info.hp * this.levelInfo.bossHp * (1 + 0.35 * cycle));
    this.boss = {
      cat: "boss", id: this.nextId++, type, index,
      x: W / 2, y: -info.radius - 10, px: W / 2, py: -info.radius - 10, vx: info.speed, vy: 0, r: info.radius,
      hp, maxHp: hp, armor: 0, flash: 0, dead: false,
      age: 0, entering: true, phase: 1, attackCd: 90, attackIdx: 0,
      burstLeft: 0, burstCd: 0, burstKind: "aimed", spiralIdx: 0, ringOffset: 0,
    };
    this.emit({ type: "bossSpawn" });
    this.setPhase("boss");
  }

  private updateSurvival() {
    this.survivalTicks++;
    if (this.survivalTicks % 60 === 0) {
      const pts = SPACE_SCORING.survivalPointsPerSecond * this.level;
      this.breakdown.survivalPoints += pts;
      this.score += pts;
    }
    const stage = 1 + Math.floor(this.survivalTicks / SPACE_WAVES.survivalStageTicks);
    if (stage > this.wave) {
      this.wavesCompleted++;
      if (!this.waveDamaged) this.perfectWaves++;
      this.waveDamaged = false;
      this.wave = stage;
      this.maxWave = Math.max(this.maxWave, stage);
      const level = clampSpaceLevel(this.settings.difficulty + Math.floor((stage - 1) / 2));
      const leveled = level !== this.level;
      this.setLevel(level);
      if (stage % SPACE_BOSS_EVERY === 0) {
        this.startBossWarning();
        return;
      }
      if (!leveled) this.showBanner(`Stage ${stage}`, "Інтенсивність зростає", "wave", 100);
      this.hudVersion++;
    }
    const L = this.levelInfo;
    const s = this.survivalTicks / 3600; // minutes survived
    if (this.tick >= this.nextAsteroidAt) {
      this.spawnAsteroid(this.weighted(L.asteroidWeights));
      const rate = Math.min(2.6, (0.55 + 0.25 * s) * (0.8 + 0.1 * this.level)) * SPACE_DENSITY;
      this.nextAsteroidAt = this.tick + Math.max(12, Math.round((60 / rate) * (0.6 + 0.8 * this.rng())));
    }
    if (this.tick >= this.nextEnemyAt) {
      const type = this.weighted(L.enemyWeights);
      if (type === "alien") this.spawnGroup(type, 3 + Math.floor(this.rng() * 2), false);
      else this.spawnEnemy(type, null, -30, false);
      const rate = Math.min(1.6, (0.22 + 0.09 * s) * (0.7 + 0.12 * this.level)) * SPACE_DENSITY;
      this.nextEnemyAt = this.tick + Math.max(20, Math.round((60 / rate) * (0.6 + 0.8 * this.rng())));
    }
  }

  /** Survival keeps a light asteroid stream during boss fights. */
  private survivalTrickle() {
    if (this.settings.mode !== "survival") return;
    if (this.tick >= this.nextAsteroidAt) {
      this.spawnAsteroid(this.rng() < 0.7 ? "small" : "medium");
      this.nextAsteroidAt = this.tick + Math.round((70 + Math.floor(this.rng() * 80)) / SPACE_DENSITY);
    }
  }

  private weighted<K extends string>(weights: Record<K, number>): K {
    const keys = Object.keys(weights) as K[];
    let total = 0;
    for (const k of keys) total += weights[k];
    let roll = this.rng() * total;
    for (const k of keys) {
      roll -= weights[k];
      if (roll < 0 && weights[k] > 0) return k;
    }
    return keys.filter((k) => weights[k] > 0).at(-1) ?? keys[0]!;
  }

  // --- spawning ---

  private spawnAsteroid(type: SpaceAsteroidType, at?: { x: number; y: number; vx: number; vy: number }) {
    if (this.asteroids.length >= SPACE_LIMITS.asteroids) return;
    const info = SPACE_ASTEROIDS[type];
    const L = this.levelInfo;
    const r = info.radius;
    const x = at ? at.x : r + this.rng() * (W - 2 * r);
    const y = at ? at.y : -r - 4;
    const speed = info.speed * L.asteroidSpeed * this.speedScale * (0.8 + 0.4 * this.rng());
    const vx = at ? at.vx : (this.rng() - 0.5) * 1.2;
    const vy = at ? at.vy : speed;
    const hp = info.hp * (1 + 0.1 * (this.level - 1));
    this.asteroids.push({
      cat: "asteroid", id: this.nextId++, type, x, y, px: x, py: y, vx, vy, r,
      hp, maxHp: hp, armor: info.armor, flash: 0, dead: false,
      rot: this.rng() * 6.283, spin: (this.rng() - 0.5) * 0.08, variant: Math.floor(this.rng() * 4),
    });
  }

  private enemyHp(type: SpaceEnemyType): number {
    return SPACE_ENEMIES[type].hp * this.levelInfo.hp * Math.min(2.5, 1 + 0.03 * (this.wave - 1));
  }

  private spawnEnemy(type: SpaceEnemyType, x: number | null, y: number, fromWave: boolean): SpaceEnemy | null {
    if (this.enemies.length >= SPACE_LIMITS.enemies) return null;
    const info = SPACE_ENEMIES[type];
    const L = this.levelInfo;
    const r = info.radius;
    const sx = x ?? r + 30 + this.rng() * (W - 2 * r - 60);
    const speed = info.speed * L.enemySpeed * this.speedScale;
    const hp = this.enemyHp(type);
    const e: SpaceEnemy = {
      cat: "enemy", id: this.nextId++, type, x: sx, y, px: sx, py: y, vx: 0, vy: speed, r,
      hp, maxHp: hp, armor: info.armor, flash: 0, dead: false,
      age: 0, fireCd: Math.round((40 + this.rng() * 80) * this.fireScale), baseX: sx,
      targetY: 90 + this.rng() * 150, phase: Math.floor(this.rng() * 240), leaveAt: 0, fromWave,
    };
    switch (type) {
      case "fighter": e.baseX = clamp(sx, 60, W - 60); break;
      case "heavy": e.vx = (this.rng() < 0.5 ? -1 : 1) * 0.7 * L.enemySpeed; e.leaveAt = 1200; break;
      case "interceptor": e.targetY = 0; break;
      case "alien": case "spitter": e.leaveAt = 840 + Math.floor(this.rng() * 240); break;
    }
    this.enemies.push(e);
    return e;
  }

  private spawnGroup(type: SpaceEnemyType, count: number, fromWave: boolean) {
    const spacing = 46;
    const half = ((count - 1) * spacing) / 2;
    const center = 40 + half + this.rng() * Math.max(0, W - 80 - 2 * half);
    const row = 80 + this.rng() * 130;
    const phase = Math.floor(this.rng() * 240);
    for (let i = 0; i < count; i++) {
      // Every 4th member of a later group is a spitter.
      const t: SpaceEnemyType = type === "alien" && this.level >= 4 && i % 4 === 3 ? "spitter" : type;
      const e = this.spawnEnemy(t, center - half + i * spacing, -30 - (i % 2) * 24, fromWave);
      if (!e) break;
      e.baseX = e.x;
      e.targetY = row + (i % 2) * 26;
      e.phase = phase;
    }
  }

  private spawnPickup(x: number, y: number, forced?: SpaceBonus) {
    if (this.pickups.length >= SPACE_LIMITS.pickups) return;
    const weights = Object.fromEntries(SPACE_BONUSES.map((b) => [b, SPACE_BONUS_INFO[b].weight])) as Record<SpaceBonus, number>;
    const type = forced ?? this.weighted(weights);
    let weapon: SpaceWeapon | null = null;
    if (type === "weapon") {
      const p = this.player;
      const ws = Object.fromEntries(SPACE_WEAPONS.filter((w) => w !== "laser").map((w) => [
        w, p.weapons[w] === 0 ? 3 : p.weapons[w] < SPACE_MAX_WEAPON_LEVEL ? 1.5 : 0.5,
      ])) as Record<SpaceWeapon, number>;
      weapon = this.weighted(ws);
    }
    const cx = clamp(x, 16, W - 16);
    this.pickups.push({ id: this.nextId++, x: cx, y, px: cx, py: y, type, weapon, age: 0, dead: false });
  }

  // --- movement & attacks ---

  private updateAsteroids() {
    for (const a of this.asteroids) {
      if (a.flash > 0) a.flash--;
      a.x += a.vx;
      a.y += a.vy;
      a.rot += a.spin;
      if (a.y > H + a.r + 10 || a.x < -a.r - 40 || a.x > W + a.r + 40) a.dead = true;
    }
  }

  private aim(x: number, y: number, speed: number): [number, number] {
    const dx = this.player.x - x;
    const dy = this.player.y - y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    return [(dx / len) * speed, (dy / len) * speed];
  }

  private enemyShoot(x: number, y: number, vx: number, vy: number, kind: SpaceEnemyShot, tx = 0, ty = 0) {
    if (this.enemyBullets.length >= SPACE_LIMITS.enemyBullets) return;
    const info = SPACE_ENEMY_SHOTS[kind];
    this.enemyBullets.push({ id: this.nextId++, x, y, px: x, py: y, vx, vy, r: info.radius, damage: info.damage, kind, tx, ty, dead: false });
  }

  private updateEnemies() {
    const L = this.levelInfo;
    const bs = L.bulletSpeed * this.speedScale;
    const p = this.player;
    for (const e of this.enemies) {
      e.age++;
      if (e.flash > 0) e.flash--;
      const canFire = e.y > 10 && e.y < H * 0.72;
      switch (e.type) {
        case "fighter":
          e.y += e.vy;
          e.x = clamp(e.baseX + tri(e.age + e.phase, 150) * 45, e.r, W - e.r);
          if (--e.fireCd <= 0 && canFire) {
            this.enemyShoot(e.x, e.y + 12, 0, bs, "orb");
            this.emit({ type: "enemyShot" });
            e.fireCd = Math.round(110 * this.fireScale * (0.8 + 0.4 * this.rng()));
          }
          break;
        case "heavy":
          if (e.age < e.leaveAt) {
            if (e.y < e.targetY) e.y += e.vy;
            else {
              e.x += e.vx;
              if (e.x < 40 || e.x > W - 40) e.vx = -e.vx;
            }
          } else e.y += e.vy * 1.6;
          if (--e.fireCd <= 0 && canFire) {
            for (const d of [6, 8, 10]) this.enemyShoot(e.x, e.y + 20, SPACE_DIRS[d]![0] * bs, SPACE_DIRS[d]![1] * bs, "big");
            this.emit({ type: "enemyShot" });
            e.fireCd = Math.round(150 * this.fireScale * (0.8 + 0.4 * this.rng()));
          }
          break;
        case "interceptor": {
          e.y += e.vy;
          if (e.y < p.y - 40) e.vx = clamp(e.vx + clamp((p.x - e.x) * 0.01, -0.18, 0.18), -3.2, 3.2);
          e.x = clamp(e.x + e.vx, e.r, W - e.r);
          if (this.level >= 4 && e.age === 40 && canFire) {
            const [vx, vy] = this.aim(e.x, e.y, bs * 1.2);
            this.enemyShoot(e.x, e.y + 10, vx, vy, "needle");
          }
          break;
        }
        case "alien":
        case "spitter":
          if (e.age < e.leaveAt) {
            if (e.y < e.targetY) e.y += e.vy;
            e.x = clamp(e.baseX + tri(this.tick + e.phase, 240) * 50, e.r, W - e.r);
          } else e.y += 2.4;
          if (--e.fireCd <= 0 && canFire) {
            if (e.type === "spitter") {
              const tx = clamp(p.x, 30, W - 30);
              const ty = p.y;
              const dx = tx - e.x;
              const dy = ty - e.y;
              const len = Math.sqrt(dx * dx + dy * dy) || 1;
              this.enemyShoot(e.x, e.y + 12, (dx / len) * 2.6, (dy / len) * 2.6, "acid", tx, ty);
              e.fireCd = Math.round(200 * this.fireScale * (0.8 + 0.4 * this.rng()));
            } else {
              const [vx, vy] = this.aim(e.x, e.y, bs);
              this.enemyShoot(e.x, e.y + 12, vx, vy, "orb");
              e.fireCd = Math.round(140 * this.fireScale * (0.8 + 0.4 * this.rng()));
            }
            this.emit({ type: "enemyShot" });
          }
          break;
      }
      if (e.y > H + e.r + 20) e.dead = true;
    }
  }

  private updateBoss() {
    const b = this.boss;
    if (!b || b.dead) return;
    b.age++;
    if (b.flash > 0) b.flash--;
    if (b.entering) {
      b.y += 1.2;
      if (b.y >= 140) {
        b.entering = false;
        this.showBanner(SPACE_BOSSES[b.type].title, `Бос #${b.index + 1}`, "boss", 110);
      }
      return;
    }
    const info = SPACE_BOSSES[b.type];
    b.x += b.vx;
    if (b.x < b.r + 10 || b.x > W - b.r - 10) {
      b.vx = -b.vx;
      b.x = clamp(b.x, b.r + 10, W - b.r - 10);
    }
    b.y = 140 + tri(b.age, 360) * (b.type === "monster" ? 40 : 18);

    const ratio = b.hp / b.maxHp;
    const phase = ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
    if (phase !== b.phase) {
      b.phase = phase;
      b.vx = (b.vx < 0 ? -1 : 1) * info.speed * (1 + 0.25 * (phase - 1));
      this.emit({ type: "bossPhase", phase });
      this.showBanner(`Фаза ${phase}`, phase === 3 ? "Бос розлючений!" : "Бос посилює атаки", "boss", 80);
    }

    if (b.burstLeft > 0 && --b.burstCd <= 0) {
      this.bossBurst(b);
      b.burstLeft--;
      b.burstCd = b.burstKind === "aimed" ? 9 : 6;
    }
    if (--b.attackCd <= 0) {
      const count = phase === 1 ? 2 : phase === 2 ? 3 : info.attacks.length;
      const list = info.attacks.slice(0, Math.min(count, info.attacks.length));
      const attack = list[b.attackIdx % list.length]!;
      b.attackIdx++;
      this.bossAttack(b, attack);
      b.attackCd = Math.round(info.attackCooldown * SPACE_BOSS_PHASE_SPEED[phase - 1]! * this.fireScale);
    }
  }

  private bossAttack(b: SpaceBoss, attack: SpaceBossAttack) {
    const bs = this.levelInfo.bulletSpeed;
    const p = this.player;
    this.emit({ type: "enemyShot" });
    switch (attack) {
      case "spread":
        for (let d = 4; d <= 12; d++) this.enemyShoot(b.x, b.y + b.r * 0.6, SPACE_DIRS[d]![0] * bs, SPACE_DIRS[d]![1] * bs, "orb");
        break;
      case "aimedBurst":
        b.burstKind = "aimed";
        b.burstLeft = 3 + b.phase;
        b.burstCd = 1;
        break;
      case "spiral":
        b.burstKind = "spiral";
        b.burstLeft = 8 + 2 * b.phase;
        b.burstCd = 1;
        break;
      case "ring": {
        b.ringOffset = (b.ringOffset + 1) % 2;
        for (let d = b.ringOffset; d < 32; d += 2) {
          this.enemyShoot(b.x, b.y, SPACE_DIRS[d]![0] * bs * 0.8, SPACE_DIRS[d]![1] * bs * 0.8, "orb");
        }
        break;
      }
      case "columns": {
        const xs = [p.x, 40 + this.rng() * (W - 80), 40 + this.rng() * (W - 80)].slice(0, 1 + b.phase);
        for (const x of xs) this.addHazard("column", x, 0, 20, 55, 35, 25);
        break;
      }
      case "acid":
        for (const ox of [-60, 0, 60]) {
          const tx = clamp(p.x + ox, 30, W - 30);
          const dx = tx - b.x;
          const dy = p.y - b.y;
          const len = Math.sqrt(dx * dx + dy * dy) || 1;
          this.enemyShoot(b.x, b.y + b.r * 0.5, (dx / len) * 3, (dy / len) * 3, "acid", tx, p.y);
        }
        break;
      case "summon": {
        const n = b.phase >= 3 ? 3 : 2;
        for (let i = 0; i < n; i++) {
          const type: SpaceEnemyType = b.type === "mothership" && i % 2 === 1 ? "alien" : "fighter";
          const e = this.spawnEnemy(type, clamp(b.x + (i - (n - 1) / 2) * 60, 30, W - 30), b.y + 20, false);
          if (e) { e.targetY = b.y + 80; e.leaveAt = 600; }
        }
        break;
      }
    }
  }

  private bossBurst(b: SpaceBoss) {
    const bs = this.levelInfo.bulletSpeed;
    if (b.burstKind === "aimed") {
      const [vx, vy] = this.aim(b.x, b.y + b.r * 0.6, bs * 1.25);
      this.enemyShoot(b.x, b.y + b.r * 0.6, vx, vy, "needle");
    } else {
      for (let j = 0; j < 3; j++) {
        const d = SPACE_DIRS[(b.spiralIdx * 3 + j * 11) % 32]!;
        this.enemyShoot(b.x, b.y, d[0] * bs * 0.85, d[1] * bs * 0.85, "orb");
      }
      b.spiralIdx++;
    }
  }

  private addHazard(kind: SpaceHazard["kind"], x: number, y: number, r: number, warn: number, life: number, damage: number) {
    if (this.hazards.length >= SPACE_LIMITS.hazards) return;
    this.hazards.push({ id: this.nextId++, kind, x, y, r, warn, life, age: 0, damage, dead: false });
  }

  private nearestTarget(x: number, y: number): SpaceTarget | SpaceBoss | null {
    let best: SpaceTarget | SpaceBoss | null = null;
    let bestD = Infinity;
    const b = this.boss;
    if (b && !b.dead && !b.entering) {
      best = b;
      bestD = ((b.x - x) * (b.x - x) + (b.y - y) * (b.y - y)) * 0.5;
    }
    for (const e of this.enemies) {
      if (e.dead || e.y < 0) continue;
      const d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
      if (d < bestD) { bestD = d; best = e; }
    }
    for (const a of this.asteroids) {
      if (a.dead || a.y < 0 || a.y > y) continue;
      const d = ((a.x - x) * (a.x - x) + (a.y - y) * (a.y - y)) * 2;
      if (d < bestD) { bestD = d; best = a; }
    }
    return best;
  }

  private updateBullets() {
    for (const b of this.bullets) {
      b.age++;
      if (b.weapon === "missile") {
        if (!b.target || b.target.dead || b.age % 12 === 0) b.target = this.nearestTarget(b.x, b.y);
        const t = b.target;
        if (t && b.age > 6) {
          const dx = t.x - b.x;
          const dy = t.y - b.y;
          const len = Math.sqrt(dx * dx + dy * dy) || 1;
          b.vx += ((dx / len) * 9 - b.vx) * 0.1;
          b.vy += ((dy / len) * 9 - b.vy) * 0.1;
        } else {
          b.vy = Math.max(-9, b.vy - 0.25);
        }
      }
      b.x += b.vx;
      b.y += b.vy;
      if (b.age >= b.life || b.y < -30 || b.y > H + 30 || b.x < -30 || b.x > W + 30) b.dead = true;
    }
  }

  private updateEnemyBullets() {
    for (const b of this.enemyBullets) {
      b.x += b.vx;
      b.y += b.vy;
      if (b.kind === "acid") {
        const dx = b.tx - b.x;
        const dy = b.ty - b.y;
        if (dx * dx + dy * dy <= 9 || (b.vy > 0 && b.y >= b.ty)) {
          b.dead = true;
          this.addHazard("zone", b.tx, b.ty, 38, 0, 180, 8);
          continue;
        }
      }
      if (b.y > H + 20 || b.y < -40 || b.x < -20 || b.x > W + 20) b.dead = true;
    }
  }

  private updatePickups() {
    for (const k of this.pickups) {
      k.age++;
      k.y += 1.3;
      if (k.y > H + 20) k.dead = true;
    }
  }

  private updateHazards() {
    for (const h of this.hazards) {
      h.age++;
      if (h.age >= h.warn + h.life) h.dead = true;
    }
  }

  // --- collisions ---

  private buildGrid() {
    for (const cell of this.grid) cell.length = 0;
    const add = (t: SpaceTarget) => {
      if (t.dead) return;
      const m = t.r + GRID_MARGIN;
      const c0 = Math.max(0, Math.floor((t.x - m) / CELL));
      const c1 = Math.min(GRID_COLS - 1, Math.floor((t.x + m) / CELL));
      const r0 = Math.max(0, Math.floor((t.y - m - GRID_Y0) / CELL));
      const r1 = Math.min(GRID_ROWS - 1, Math.floor((t.y + m - GRID_Y0) / CELL));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.grid[r * GRID_COLS + c]!.push(t);
    };
    for (const a of this.asteroids) add(a);
    for (const e of this.enemies) add(e);
  }

  private cellAt(x: number, y: number): SpaceTarget[] | null {
    const c = Math.floor(x / CELL);
    const r = Math.floor((y - GRID_Y0) / CELL);
    if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) return null;
    return this.grid[r * GRID_COLS + c]!;
  }

  private collide() {
    this.buildGrid();
    const boss = this.boss && !this.boss.dead && !this.boss.entering ? this.boss : null;

    // Player projectiles → asteroids, enemies, boss.
    for (const b of this.bullets) {
      if (b.dead) continue;
      const cell = this.cellAt(b.x, b.y);
      if (cell) {
        for (const t of cell) {
          if (t.dead || b.hit.includes(t.id)) continue;
          const rr = t.r + b.r;
          const dx = t.x - b.x;
          const dy = t.y - b.y;
          if (dx * dx + dy * dy > rr * rr) continue;
          this.damageTarget(t, b.damage, true);
          this.emit({ type: "hit", x: b.x, y: b.y, color: SPACE_WEAPON_INFO[b.weapon].color });
          if (b.pierce > 0) {
            b.pierce--;
            b.hit.push(t.id);
          } else {
            b.dead = true;
            break;
          }
        }
      }
      if (!b.dead && boss && !b.hit.includes(boss.id)) {
        const rr = boss.r * 0.85 + b.r;
        const dx = boss.x - b.x;
        const dy = boss.y - b.y;
        if (dx * dx + dy * dy <= rr * rr) {
          const crit = this.rng() < SPACE_SCORING.critChance;
          this.damageBoss(boss, b.damage * (crit ? 2 : 1));
          this.emit({ type: "hit", x: b.x, y: b.y, color: SPACE_WEAPON_INFO[b.weapon].color });
          if (b.pierce > 0) { b.pierce--; b.hit.push(boss.id); } else b.dead = true;
        }
      }
    }

    const p = this.player;
    if (this.over) return;
    const touching = (x: number, y: number, r: number) => {
      const rr = r + p.r;
      return (x - p.x) * (x - p.x) + (y - p.y) * (y - p.y) <= rr * rr;
    };

    // Bodies → player.
    for (const a of this.asteroids) {
      if (a.dead || !touching(a.x, a.y, a.r * 0.85)) continue;
      if (p.shieldTicks > 0) {
        this.emit({ type: "shieldHit", x: a.x, y: a.y });
        this.killAsteroid(a, true, false);
      } else if (p.invuln <= 0) {
        this.hurt(SPACE_ASTEROIDS[a.type].damage);
        this.killAsteroid(a, false, false);
      }
    }
    for (const e of this.enemies) {
      if (e.dead || !touching(e.x, e.y, e.r * 0.85)) continue;
      if (p.shieldTicks > 0) {
        this.emit({ type: "shieldHit", x: e.x, y: e.y });
        this.killEnemy(e, true, false);
      } else if (p.invuln <= 0) {
        this.hurt(SPACE_ENEMIES[e.type].damage);
        this.killEnemy(e, false, false);
      }
    }
    if (boss && touching(boss.x, boss.y, boss.r * 0.8) && p.shieldTicks <= 0 && p.invuln <= 0) {
      this.hurt(SPACE_BOSS_CONTACT_DAMAGE);
    }

    // Enemy projectiles → player.
    for (const b of this.enemyBullets) {
      if (b.dead || b.kind === "acid" || !touching(b.x, b.y, b.r)) continue;
      if (p.shieldTicks > 0) {
        b.dead = true;
        this.emit({ type: "shieldHit", x: b.x, y: b.y });
      } else if (p.invuln <= 0) {
        b.dead = true;
        this.hurt(b.damage);
      }
    }

    // Hazards → player.
    for (const h of this.hazards) {
      if (h.dead || h.age < h.warn || p.invuln > 0 || p.shieldTicks > 0) continue;
      const inside = h.kind === "column"
        ? Math.abs(p.x - h.x) <= h.r + p.r * 0.6
        : (p.x - h.x) * (p.x - h.x) + (p.y - h.y) * (p.y - h.y) <= (h.r + p.r * 0.5) * (h.r + p.r * 0.5);
      if (inside) this.hurt(h.damage);
    }

    // Pickups.
    for (const k of this.pickups) {
      if (!k.dead && !this.over && touching(k.x, k.y, 14)) this.collect(k);
    }
  }

  private resolveBlasts() {
    let guard = 0;
    while (this.pendingBlasts.length > 0 && guard++ < 64) {
      const blast = this.pendingBlasts.shift()!;
      const rr = (r: number) => (blast.r + r) * (blast.r + r);
      for (const t of [...this.asteroids, ...this.enemies]) {
        if (t.dead) continue;
        const d = (t.x - blast.x) * (t.x - blast.x) + (t.y - blast.y) * (t.y - blast.y);
        if (d <= rr(t.r)) this.damageTarget(t, SPACE_BLAST.targetDamage, false);
      }
      const b = this.boss;
      if (b && !b.dead && !b.entering && (b.x - blast.x) * (b.x - blast.x) + (b.y - blast.y) * (b.y - blast.y) <= rr(b.r)) {
        this.damageBoss(b, SPACE_BLAST.targetDamage);
      }
      const p = this.player;
      const pr = blast.r * 0.8 + p.r;
      if (!this.over && (p.x - blast.x) * (p.x - blast.x) + (p.y - blast.y) * (p.y - blast.y) <= pr * pr && p.invuln <= 0 && p.shieldTicks <= 0) {
        this.hurt(SPACE_BLAST.playerDamage);
      }
    }
    this.pendingBlasts.length = 0;
  }

  private damageTarget(t: SpaceTarget, damage: number, canCrit: boolean) {
    if (t.dead) return;
    let dmg = damage;
    let crit = false;
    if (canCrit && this.rng() < SPACE_SCORING.critChance) {
      dmg *= 2;
      crit = true;
    }
    t.hp -= dmg * (1 - t.armor);
    t.flash = 6;
    if (t.hp <= 0) {
      if (t.cat === "asteroid") this.killAsteroid(t, true, crit);
      else this.killEnemy(t, true, crit);
    }
  }

  private damageBoss(b: SpaceBoss, damage: number) {
    if (b.dead) return;
    b.hp -= damage;
    b.flash = 4;
    if (b.hp <= 0) this.killBoss(b);
  }

  private killAsteroid(a: SpaceAsteroid, scored: boolean, crit: boolean) {
    if (a.dead) return;
    a.dead = true;
    const info = SPACE_ASTEROIDS[a.type];
    this.asteroidsDestroyed++;
    this.hudVersion++;
    this.emit({ type: "explosion", x: a.x, y: a.y, size: a.r, color: ASTEROID_COLORS[a.type] });
    if (scored) this.awardKill(info.points, a.x, a.y, crit);
    for (let i = 0; i < info.splits; i++) {
      const d = SPACE_DIRS[4 + i * 4 + Math.floor(this.rng() * 2)]!;
      this.spawnAsteroid("small", { x: a.x + d[0] * 10, y: a.y + d[1] * 6, vx: d[0] * 1.6 + a.vx * 0.5, vy: Math.max(0.8, d[1] * 1.4 + a.vy * 0.6) });
    }
    if (info.blast > 0) this.pendingBlasts.push({ x: a.x, y: a.y, r: info.blast });
    if (scored && this.rng() < info.drop) this.spawnPickup(a.x, a.y);
  }

  private killEnemy(e: SpaceEnemy, scored: boolean, crit: boolean) {
    if (e.dead) return;
    e.dead = true;
    const info = SPACE_ENEMIES[e.type];
    this.enemiesDestroyed++;
    if (e.type === "alien" || e.type === "spitter") this.aliensDestroyed++;
    this.hudVersion++;
    this.emit({ type: "explosion", x: e.x, y: e.y, size: e.r * 1.4, color: ENEMY_COLORS[e.type] });
    if (scored) {
      this.awardKill(info.points, e.x, e.y, crit);
      if (this.rng() < info.drop) this.spawnPickup(e.x, e.y);
    }
  }

  private killBoss(b: SpaceBoss) {
    b.dead = true;
    this.bossesDefeated++;
    const points = SPACE_SCORING.bossPoints * this.level;
    this.breakdown.bossPoints += points;
    this.score += points;
    this.emit({ type: "bossDefeated", x: b.x, y: b.y });
    this.emit({ type: "points", x: b.x, y: b.y, value: points, crit: false });
    this.enemyBullets.length = 0;
    for (const h of this.hazards) h.dead = true;
    const drops: SpaceBonus[] = ["weapon", "health", this.rng() < 0.35 ? "life" : "shield", "score"];
    drops.forEach((d, i) => this.spawnPickup(b.x + (i - 1.5) * 40, b.y + 10, d));
    this.showBanner("Boss Defeated!", `+${points} очок · продовжуємо політ`, "victory", SPACE_WAVES.bossDefeatedTicks);
    this.boss = null;
    this.setPhase("bossDefeated");
  }

  private awardKill(base: number, x: number, y: number, crit: boolean) {
    this.comboKills++;
    const mult = spaceComboMultiplier(this.comboKills);
    this.maxCombo = Math.max(this.maxCombo, mult);
    let total = base * mult;
    this.breakdown.killPoints += base;
    this.breakdown.comboPoints += base * (mult - 1);
    if (crit) {
      const c = Math.round(base * SPACE_SCORING.critBonus);
      this.breakdown.critPoints += c;
      this.critKills++;
      total += c;
    }
    this.chain = this.tick - this.lastKillTick <= SPACE_SCORING.chainWindow ? this.chain + 1 : 1;
    this.lastKillTick = this.tick;
    this.maxChain = Math.max(this.maxChain, this.chain);
    if (this.chain >= 3) {
      const c = SPACE_SCORING.chainPoints * (this.chain - 2);
      this.breakdown.chainPoints += c;
      total += c;
    }
    this.score += total;
    this.emit({ type: "points", x, y, value: total, crit });
  }

  private hurt(raw: number) {
    const p = this.player;
    if (this.over || p.invuln > 0) return;
    if (p.shieldTicks > 0) {
      this.emit({ type: "shieldHit", x: p.x, y: p.y });
      return;
    }
    const dmg = Math.max(1, Math.round(raw * this.levelInfo.damage));
    p.health -= dmg;
    this.damageTaken += dmg;
    this.hitsTaken++;
    this.comboKills = 0;
    this.chain = 0;
    this.waveDamaged = true;
    p.invuln = SPACE_PLAYER.hitInvulnTicks;
    p.hitFlash = 0;
    this.hudVersion++;
    this.emit({ type: "playerHit", x: p.x, y: p.y });
    if (p.health <= 0) this.loseLife();
  }

  private loseLife() {
    const p = this.player;
    this.livesLost++;
    p.lives--;
    if (p.lives <= 0) {
      p.health = 0;
      this.emit({ type: "gameOver", x: p.x, y: p.y });
      this.end();
      return;
    }
    this.emit({ type: "lifeLost", x: p.x, y: p.y });
    p.health = SPACE_PLAYER.maxHealth;
    p.x = W / 2; p.y = H - 90; p.px = p.x; p.py = p.y; p.vx = 0; p.vy = 0;
    p.invuln = SPACE_PLAYER.respawnInvulnTicks;
    this.enemyBullets.length = 0;
    for (const h of this.hazards) h.dead = true;
    this.showBanner("Життя втрачено", `Залишилось: ${p.lives}`, "life", 100);
  }

  private collect(k: SpacePickup) {
    k.dead = true;
    const p = this.player;
    this.bonusesCollected++;
    this.hudVersion++;
    this.emit({ type: "pickup", x: k.x, y: k.y, bonus: k.type });
    switch (k.type) {
      case "weapon": {
        const w = k.weapon ?? "double";
        p.weapons[w] = Math.min(SPACE_MAX_WEAPON_LEVEL, p.weapons[w] + 1);
        this.selectWeapon(w);
        this.showBanner(SPACE_WEAPON_INFO[w].title, `Рівень ${p.weapons[w]}`, "info", 70);
        break;
      }
      case "shield": p.shieldTicks = SPACE_BONUS_TICKS.shield; break;
      case "health": p.health = Math.min(SPACE_PLAYER.maxHealth, p.health + SPACE_HEALTH_BONUS); break;
      case "life":
        if (p.lives < SPACE_PLAYER.maxLives) p.lives++;
        else this.addBonusPoints(SPACE_LIFE_OVERFLOW_POINTS, k.x, k.y);
        break;
      case "speed": p.speedTicks = SPACE_BONUS_TICKS.speed; break;
      case "rapid": p.rapidTicks = SPACE_BONUS_TICKS.rapid; break;
      case "bomb": p.bombs = Math.min(SPACE_PLAYER.maxBombs, p.bombs + 1); break;
      case "score": this.addBonusPoints(SPACE_SCORE_BONUS_POINTS * this.level, k.x, k.y); break;
    }
  }

  private addBonusPoints(points: number, x: number, y: number) {
    this.breakdown.bonusPoints += points;
    this.score += points;
    this.emit({ type: "points", x, y, value: points, crit: false });
  }

  private detonateBomb() {
    const p = this.player;
    p.bombs--;
    this.bombsUsed++;
    this.emit({ type: "bomb" });
    for (const a of this.asteroids) if (!a.dead && a.y > -a.r) this.killAsteroid(a, true, false);
    for (const e of this.enemies) if (!e.dead && e.y > -e.r) this.killEnemy(e, true, false);
    this.enemyBullets.length = 0;
    for (const h of this.hazards) h.dead = true;
    const b = this.boss;
    if (b && !b.dead && !b.entering) this.damageBoss(b, b.maxHp * 0.08);
    this.resolveBlasts();
    this.cleanup();
  }

  private cleanup() {
    compact(this.asteroids);
    compact(this.enemies);
    compact(this.bullets);
    compact(this.enemyBullets);
    compact(this.pickups);
    compact(this.hazards);
  }

  private showBanner(text: string, sub: string, kind: SpaceBanner["kind"], ticks: number) {
    this.banner = { id: this.nextId++, text, sub, kind, until: this.tick + ticks };
    this.hudVersion++;
  }

  private emit(fx: SpaceFx) {
    if (this.fxOn) this.fxQueue.push(fx);
  }

  private end() {
    this.over = true;
    this.endedAt = this.t;
    this.firing = false;
    this.hudVersion++;
  }
}

/**
 * Replays an input log from scratch up to game time `untilMs` and returns the authoritative final
 * stats. The caller bounds `untilMs` (claimed duration, session wall time), so a log that never
 * ends the game can't keep the server busy.
 */
export function replaySpaceShooter(settings: SpaceShooterSettings, events: readonly SpaceEvent[], untilMs: number): SpaceShooterStats {
  const game = new SpaceShooterGame(settings);
  for (const e of events) {
    if (e.t > untilMs) break;
    game.input(e.action, e.t);
  }
  game.advance(untilMs);
  return game.stats();
}
