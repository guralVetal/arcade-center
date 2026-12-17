/**
 * Deterministic DotHunter engine (game code `dot-hunter`), shared by the browser (to play) and the
 * backend (to verify a submitted result by replaying it).
 *
 * Clock: fixed ticks of exactly 1/60 s of game time (tick k runs at ⌊k·50/3⌋ ms, pauses excluded),
 * so the game plays the same at any refresh rate. The only inputs are timestamped direction
 * presses plus "start" (begin / next level) and "quit"; all randomness comes from the seeded RNG.
 *
 * Movement is grid-based but continuous: positions are integers in sub-tile units (1 tile =
 * `DH_TILE`), actors always sit on a lane through tile centres and only turn exactly at a centre,
 * so no rounding error can ever accumulate and stop a turn. A direction pressed early is kept as
 * the *wanted* direction and taken at the first centre where that way is open (buffered cornering);
 * reversing is allowed instantly. Purely visual / audio effects go to the `fx` queue (client only).
 */
import { createEventCodec, type TimedEvent } from "../events.js";
import { createRng } from "../cube-lines/engine.js";
import {
  DH_AI_INTERVAL_TICKS,
  DH_BONUS_INFO,
  DH_COLLISION_DISTANCE,
  DH_COLS,
  DH_ELROY,
  DH_GHOSTS,
  DH_HOUSE_EXIT,
  DH_HOUSE_SLOTS_X,
  DH_HOUSE_Y,
  DH_MAX_LIVES,
  DH_MODES,
  DH_SCORING,
  DH_SPEEDS,
  DH_TILE,
  DH_TIMING,
  msToTicks,
  dhDifficulty,
  dhGhostPoints,
  dhSpeedUnits,
  type DhBonusKind,
  type DhDifficulty,
  type DhGhostId,
  type DhGhostInfo,
  type DhMode,
} from "./config.js";
import { DH_CELL, parsePmMaze, dhIndex, dhWalkable, type DhMaze, type DhTile } from "./mazes.js";
import { DH_LEVEL_COUNT, dhLevel, type DhLevelDef } from "./levels.js";
import { DH_OPPOSITE, DH_DIR_VEC, dhDistanceTable, dhNodeOf, dhStep, type DhDir, type DhDistanceTable } from "./pathfinding.js";
import { dhChooseDir, dhGhostTarget, type DhAiContext, type DhGlobalMode } from "./ghost-ai.js";

export * from "./config.js";
export * from "./mazes.js";
export * from "./levels.js";
export * from "./pathfinding.js";
export * from "./ghost-ai.js";

const T = DH_TILE;
const HALF = DH_TILE / 2;
const WIDTH = DH_COLS * DH_TILE;
const EXIT_X = DH_HOUSE_EXIT.col * T + HALF;
const EXIT_Y = DH_HOUSE_EXIT.row * T + HALF;

/** Game time (ms) of tick `k`. */
export const dhTickTime = (k: number): number => Math.floor((k * 50) / 3);
/** The last tick that runs at or before game time `t` (ms). */
export const dhTicksAt = (t: number): number => Math.floor((3 * (Math.max(0, Math.floor(t)) + 1) - 1) / 50);
export const dhTicksToMs = (ticks: number): number => Math.max(0, Math.round((ticks * 50) / 3));

const mod = (v: number, m: number) => ((v % m) + m) % m;

// --- Inputs -----------------------------------------------------------------------------------

export type DhAction = DhDir | "start" | "quit";
export type DhEvent = TimedEvent<DhAction>;

/** Replay log: `<letter><Δms base36>` per input, joined by ".". */
export const dhEventCodec = createEventCodec<DhAction>({ up: "u", down: "d", left: "l", right: "r", start: "s", quit: "q" });

// --- Settings & stats -------------------------------------------------------------------------

export interface DotHunterSettings {
  seed: number;
  /** 1 Easy · 2 Normal · 3 Hard. */
  difficulty: number;
  mode: DhMode;
}

export interface DhScoreBreakdown {
  dotPoints: number;
  pelletPoints: number;
  ghostPoints: number;
  bonusPoints: number;
  levelPoints: number;
}

export interface DotHunterStats {
  score: number;
  /** Highest level reached. */
  level: number;
  difficulty: number;
  mode: DhMode;
  durationMs: number;
  over: boolean;
  /** All ten levels cleared (the game then continues endlessly). */
  victory: boolean;
  levelsCompleted: number;
  livesLost: number;
  livesRemaining: number;
  dotsCollected: number;
  powerPelletsCollected: number;
  ghostsEaten: number;
  bonusesCollected: number;
  /** Most ghosts eaten during one power pellet. */
  maxGhostCombo: number;
  /** Levels completed without losing a life. */
  perfectLevels: number;
  /** Levels completed with every bonus item collected too. */
  perfectCollections: number;
  scoreBreakdown: DhScoreBreakdown;
}

// --- Entities ---------------------------------------------------------------------------------

export interface DhActor {
  /** Centre position in units (x wraps around through the tunnels). */
  x: number;
  y: number;
  /** Position at the start of the tick (render interpolation). */
  px: number;
  py: number;
  dir: DhDir;
  moving: boolean;
}

export interface DhPlayer extends DhActor {
  /** Buffered direction, taken at the next tile centre where it is open. */
  want: DhDir | null;
  /** Distance travelled (units) — drives the mouth animation. */
  travelled: number;
}

export type DhGhostState = "house" | "leaving" | "active" | "eaten" | "entering" | "respawning";
/** What the HUD shows for a ghost. */
export type DhGhostStatus = "house" | "leaving" | "scatter" | "chase" | "frightened" | "eaten" | "respawning";

export interface DhGhost extends DhActor {
  index: number;
  id: DhGhostId;
  info: DhGhostInfo;
  state: DhGhostState;
  frightened: boolean;
  /** Reverse at the start of the next move (mode change / power pellet). */
  reverse: boolean;
  /** Target node (snapped corridor cell) the ghost is heading for. */
  target: number;
  /** Respawn countdown. */
  stateTicks: number;
}

export interface DhBonusItem {
  kind: DhBonusKind;
  col: number;
  row: number;
  ticksLeft: number;
  totalTicks: number;
}

export type DhPhase = "ready" | "playing" | "dying" | "respawn" | "levelComplete" | "over";

export interface DhLevelSummary {
  level: number;
  mazeName: string;
  /** Points scored during the level, level bonuses included. */
  points: number;
  dots: number;
  pellets: number;
  ghostsEaten: number;
  bonusesCollected: number;
  bonusesTotal: number;
  durationMs: number;
  clearBonus: number;
  perfectBonus: number;
  collectorBonus: number;
  perfect: boolean;
  allBonuses: boolean;
}

export type DhFx =
  | { type: "dot"; x: number; y: number }
  | { type: "pellet"; x: number; y: number }
  | { type: "frightStart" }
  | { type: "frightEnd" }
  | { type: "ghostEaten"; x: number; y: number; points: number; chain: number; ghost: number }
  | { type: "death"; x: number; y: number }
  | { type: "lifeLost" }
  | { type: "extraLife" }
  | { type: "bonusSpawn"; kind: DhBonusKind; x: number; y: number }
  | { type: "bonusEaten"; kind: DhBonusKind; x: number; y: number; points: number }
  | { type: "bonusExpire"; kind: DhBonusKind }
  | { type: "modeChange"; mode: DhGlobalMode }
  | { type: "start" }
  | { type: "levelStart"; level: number }
  | { type: "levelComplete"; level: number; perfect: boolean }
  | { type: "victory" }
  | { type: "gameOver" };

export interface DhEngineOptions {
  /** Record visual/audio effects for the renderer (the server leaves this off). */
  fx?: boolean;
}

const centreOf = (t: DhTile) => ({ x: t.col * T + HALF, y: t.row * T + HALF });
export const dhTileOf = (a: { x: number; y: number }): DhTile => ({ col: Math.floor(mod(a.x, WIDTH) / T), row: Math.floor(a.y / T) });
const atCentre = (a: DhActor) => mod(a.x - HALF, T) === 0 && mod(a.y - HALF, T) === 0;
const horizontal = (d: DhDir) => d === "left" || d === "right";

/** Manhattan distance between two actors (units), through the tunnel when shorter. */
export const dhActorDistance = (a: DhActor, b: DhActor): number => {
  const dx = Math.abs(a.x - b.x);
  return Math.min(dx, WIDTH - dx) + Math.abs(a.y - b.y);
};

export class DotHunterGame {
  readonly settings: DotHunterSettings;
  readonly diff: DhDifficulty;
  readonly events: DhEvent[] = [];

  tick = 0;
  /** Game time of the last processed tick (ms). */
  t = 0;
  over = false;
  victory = false;
  endedAt: number | null = null;

  phase: DhPhase = "ready";
  /** Countdown of the dying / respawn phases (ticks). */
  phaseTicks = 0;
  level = 0;
  levelDef!: DhLevelDef;
  maze!: DhMaze;
  table!: DhDistanceTable;
  /** Remaining items per cell: 0 none, 1 dot, 2 power pellet. */
  items!: Uint8Array;
  dotsLeft = 0;
  levelDotsTotal = 0;
  levelDotsEaten = 0;
  levelTicks = 0;
  levelLivesLost = 0;
  levelGhostsEaten = 0;
  levelPellets = 0;
  levelBonusesSpawned = 0;
  levelBonusesCollected = 0;
  lastLevel: DhLevelSummary | null = null;

  player!: DhPlayer;
  ghosts: DhGhost[] = [];
  mode: DhGlobalMode = "scatter";
  modeIndex = 0;
  modeTicks = 0;
  frightTicks = 0;
  frightTotal = 0;
  /** Ghosts eaten during the current power pellet. */
  ghostChain = 0;
  bonus: DhBonusItem | null = null;
  /** Short freeze after a ghost is eaten. */
  freezeTicks = 0;
  /** Protection after a lost life. */
  invulnerableTicks = 0;

  lives: number;
  score = 0;
  extraLifeAwarded = false;
  levelsCompleted = 0;
  livesLost = 0;
  dotsCollected = 0;
  powerPelletsCollected = 0;
  ghostsEaten = 0;
  bonusesCollected = 0;
  maxGhostCombo = 0;
  perfectLevels = 0;
  perfectCollections = 0;
  breakdown: DhScoreBreakdown = { dotPoints: 0, pelletPoints: 0, ghostPoints: 0, bonusPoints: 0, levelPoints: 0 };

  /** Bumped whenever something the HUD shows changes (and every 1/10 s while playing). */
  hudVersion = 0;

  private readonly rng: () => number;
  private readonly fxOn: boolean;
  private fxQueue: DhFx[] = [];
  private levelStartScore = 0;
  private dotsSinceLife = 0;
  private ticksSinceLife = 0;

  constructor(settings: DotHunterSettings, options: DhEngineOptions = {}) {
    if (!DH_MODES[settings.mode]) throw new Error(`DotHunter mode "${settings.mode}" is not available`);
    this.diff = dhDifficulty(settings.difficulty);
    this.settings = { ...settings, difficulty: this.diff.level };
    this.rng = createRng(settings.seed);
    this.fxOn = options.fx === true;
    this.lives = this.diff.lives;
    this.loadLevel(1);
  }

  // --- public API ---

  /** Runs the simulation up to game time `t`. Returns true when the HUD should refresh. */
  advance(t: number): boolean {
    const target = dhTicksAt(t);
    const before = this.hudVersion;
    while (!this.over && this.tick < target) this.step();
    return this.hudVersion !== before;
  }

  /** Applies an input at game time `t`. Returns false when it changes nothing (not recorded). */
  input(action: DhAction, t: number): boolean {
    const at = Math.max(Math.floor(t), this.t, this.events.at(-1)?.t ?? 0);
    this.advance(at);
    if (this.over) return false;
    if (!this.apply(action)) return false;
    this.events.push({ t: at, action });
    // A game ended by an input (quit) lasts until that input, so the log never outruns the game.
    if (this.over && this.endedAt !== null && this.endedAt < at) this.endedAt = at;
    this.hudVersion++;
    return true;
  }

  /** Effects produced since the last call (client only). */
  drainFx(): DhFx[] {
    const out = this.fxQueue;
    this.fxQueue = [];
    return out;
  }

  /** Level is "Cruise" for Blaze: 0 off, 1 or 2 = faster. */
  get cruise(): 0 | 1 | 2 {
    const from = this.diff.elroyFromLevel;
    if (from === 0 || this.level < from) return 0;
    if (this.dotsLeft <= DH_ELROY.dots2) return 2;
    if (this.dotsLeft <= DH_ELROY.dots1) return 1;
    return 0;
  }

  ghostStatus(g: DhGhost): DhGhostStatus {
    switch (g.state) {
      case "house": return g.frightened ? "frightened" : "house";
      case "leaving": return g.frightened ? "frightened" : "leaving";
      case "eaten":
      case "entering": return "eaten";
      case "respawning": return "respawning";
      default:
        if (g.frightened) return "frightened";
        return g.index === 0 && this.cruise > 0 ? "chase" : this.mode;
    }
  }

  stats(): DotHunterStats {
    return {
      score: this.score,
      level: this.level,
      difficulty: this.settings.difficulty,
      mode: this.settings.mode,
      durationMs: this.endedAt ?? this.t,
      over: this.over,
      victory: this.victory,
      levelsCompleted: this.levelsCompleted,
      livesLost: this.livesLost,
      livesRemaining: Math.max(0, this.lives),
      dotsCollected: this.dotsCollected,
      powerPelletsCollected: this.powerPelletsCollected,
      ghostsEaten: this.ghostsEaten,
      bonusesCollected: this.bonusesCollected,
      maxGhostCombo: this.maxGhostCombo,
      perfectLevels: this.perfectLevels,
      perfectCollections: this.perfectCollections,
      scoreBreakdown: { ...this.breakdown },
    };
  }

  // --- inputs ---

  private apply(action: DhAction): boolean {
    switch (action) {
      case "start":
        if (this.phase === "ready") {
          this.phase = "playing";
          this.emit({ type: "start" });
          return true;
        }
        if (this.phase === "levelComplete") {
          this.loadLevel(this.level + 1);
          this.phase = "respawn";
          this.phaseTicks = msToTicks(this.diff.readyMs);
          this.emit({ type: "levelStart", level: this.level });
          return true;
        }
        return false;
      case "quit":
        this.finish();
        return true;
      default: {
        if (this.phase === "levelComplete") return false;
        const p = this.player;
        // Reversing never needs a junction: go back along the lane at once.
        if (this.phase === "playing" && p.moving && action === DH_OPPOSITE[p.dir]) {
          p.dir = action;
          p.want = null;
          return true;
        }
        if (p.want === action || (p.want === null && p.moving && p.dir === action)) return false;
        p.want = action;
        return true;
      }
    }
  }

  // --- levels ---

  private loadLevel(n: number) {
    this.level = n;
    this.levelDef = dhLevel(n);
    this.maze = parsePmMaze(this.levelDef.maze);
    this.table = dhDistanceTable(this.maze);
    this.items = new Uint8Array(this.maze.items);
    if (this.levelDef.powerPellets === 2) {
      // Only the bottom pair stays; the top pellets become ordinary dots.
      for (const p of this.maze.pellets) if (p.row < DH_HOUSE_EXIT.row) this.items[dhIndex(p.col, p.row)] = 1;
    }
    this.dotsLeft = this.items.reduce((n, v) => n + (v > 0 ? 1 : 0), 0);
    this.levelDotsTotal = this.dotsLeft;
    this.levelDotsEaten = 0;
    this.levelTicks = 0;
    this.levelLivesLost = 0;
    this.levelGhostsEaten = 0;
    this.levelPellets = 0;
    this.levelBonusesSpawned = 0;
    this.levelBonusesCollected = 0;
    this.levelStartScore = this.score;
    this.bonus = null;
    this.resetActors();
  }

  /** Start positions for a new level or after a lost life. */
  private resetActors() {
    const spawn = centreOf(this.maze.playerSpawn);
    this.player = { ...spawn, px: spawn.x, py: spawn.y, dir: "left", moving: true, want: null, travelled: 0 };
    this.ghosts = DH_GHOSTS.map((info, index) => {
      const outside = index === 0;
      const x = outside ? EXIT_X : DH_HOUSE_SLOTS_X[index]!;
      const y = outside ? EXIT_Y : DH_HOUSE_Y;
      return {
        index, id: info.id, info, x, y, px: x, py: y, dir: outside ? "left" : index % 2 ? "up" : "down", moving: outside,
        state: outside ? "active" : "house", frightened: false, reverse: false, target: -1, stateTicks: 0,
      } satisfies DhGhost;
    });
    this.mode = "scatter";
    this.modeIndex = 0;
    this.modeTicks = msToTicks(this.diff.schedule[0]! * 1000);
    this.frightTicks = 0;
    this.frightTotal = 0;
    this.ghostChain = 0;
    this.freezeTicks = 0;
    this.dotsSinceLife = 0;
    this.ticksSinceLife = 0;
    this.retarget(this.ghosts[0]!);
  }

  // --- simulation ---

  private step() {
    this.tick++;
    this.t = dhTickTime(this.tick);
    const p = this.player;
    p.px = p.x;
    p.py = p.y;
    for (const g of this.ghosts) { g.px = g.x; g.py = g.y; }

    switch (this.phase) {
      case "dying":
        if (--this.phaseTicks <= 0) this.afterDeath();
        return;
      case "respawn":
        if (--this.phaseTicks <= 0) { this.phase = "playing"; this.hudVersion++; }
        return;
      case "playing":
        this.play();
        return;
      default:
        return; // ready / level complete / over: the board waits for the player
    }
  }

  private play() {
    if (this.freezeTicks > 0) {
      if (--this.freezeTicks === 0) this.hudVersion++;
      return;
    }
    this.levelTicks++;
    this.ticksSinceLife++;
    if (this.tick % 6 === 0) this.hudVersion++;
    if (this.invulnerableTicks > 0) this.invulnerableTicks--;

    // Scatter / chase clock — paused while the ghosts are frightened.
    if (this.frightTicks > 0) {
      if (--this.frightTicks === 0) this.endFright();
    } else if (this.modeTicks > 0 && --this.modeTicks === 0) {
      this.nextMode();
    }

    this.updateBonus();
    this.releaseGhosts();
    this.movePlayer();
    this.eat();
    if (this.phase !== "playing") return;
    this.collide();
    if (this.phase !== "playing" || this.freezeTicks > 0) return;
    this.updateTargets();
    for (const g of this.ghosts) this.moveGhost(g);
    this.collide();
  }

  private nextMode() {
    this.modeIndex++;
    const schedule = this.diff.schedule;
    this.mode = this.modeIndex % 2 === 0 ? "scatter" : "chase";
    // The last phase (always chase) never ends.
    this.modeTicks = this.modeIndex < schedule.length ? msToTicks(schedule[this.modeIndex]! * 1000) : 0;
    for (const g of this.ghosts) if (g.state === "active") { g.reverse = true; this.retarget(g); }
    this.emit({ type: "modeChange", mode: this.mode });
    this.hudVersion++;
  }

  private startFright() {
    this.frightTotal = msToTicks(this.levelDef.frightenedMs * this.diff.frightened);
    this.frightTicks = this.frightTotal;
    this.ghostChain = 0;
    for (const g of this.ghosts) {
      if (g.state === "active" || g.state === "house" || g.state === "leaving") {
        g.frightened = true;
        if (g.state === "active") g.reverse = true;
      }
    }
    this.emit({ type: "frightStart" });
  }

  private endFright() {
    this.frightTicks = 0;
    this.ghostChain = 0;
    for (const g of this.ghosts) g.frightened = false;
    this.emit({ type: "frightEnd" });
    this.hudVersion++;
  }

  private updateBonus() {
    const def = this.levelDef;
    if (this.bonus) {
      if (--this.bonus.ticksLeft <= 0) {
        this.emit({ type: "bonusExpire", kind: this.bonus.kind });
        this.bonus = null;
        this.hudVersion++;
      }
      return;
    }
    const n = this.levelBonusesSpawned;
    if (n >= def.bonusAtDots.length) return;
    const byDots = this.levelDotsEaten >= Math.ceil(def.bonusAtDots[n]! * this.levelDotsTotal);
    const byTime = n === 0 && this.levelTicks >= msToTicks(def.bonusAtMs);
    if (!byDots && !byTime) return;
    const ticks = msToTicks(this.diff.bonusMs);
    const at = this.maze.bonusSpawn;
    this.bonus = { kind: def.bonus, col: at.col, row: at.row, ticksLeft: ticks, totalTicks: ticks };
    this.levelBonusesSpawned++;
    this.emit({ type: "bonusSpawn", kind: def.bonus, ...centreOf(at) });
    this.hudVersion++;
  }

  /** Ghosts leave the house after a delay or after enough dots (faster from level 3). */
  private releaseGhosts() {
    const late = this.level >= 3;
    for (const g of this.ghosts) {
      if (g.state !== "house") continue;
      const dotLimit = late ? 0 : Math.round(g.info.releaseDots * this.diff.release);
      const timeLimit = msToTicks(g.info.releaseMs * this.diff.release * (late ? 0.5 : 1));
      if (this.ticksSinceLife >= timeLimit || (dotLimit > 0 && this.dotsSinceLife >= dotLimit)) {
        g.state = "leaving";
        g.moving = true;
      }
    }
  }

  private canEnter(tile: DhTile, d: DhDir): boolean {
    const n = dhStep(tile, d);
    return dhWalkable(this.maze, n.col, n.row);
  }

  /**
   * Moves an actor along its lane by `speed` units; at every tile centre on the way `decide`
   * picks the direction (null = stop there). Returns the distance actually moved.
   */
  private moveActor(a: DhActor, speed: number, decide: (tile: DhTile) => DhDir | null): number {
    let rest = speed;
    let moved = 0;
    for (let guard = 0; rest > 0 && guard < 4; guard++) {
      if (atCentre(a)) {
        const d = decide(dhTileOf(a));
        if (d === null) { a.moving = false; break; }
        a.dir = d;
        a.moving = true;
      }
      const off = horizontal(a.dir) ? mod(a.x - HALF, T) : mod(a.y - HALF, T);
      const forward = a.dir === "right" || a.dir === "down";
      const toCentre = off === 0 ? T : forward ? T - off : off;
      const step = Math.min(rest, toCentre);
      const v = DH_DIR_VEC[a.dir];
      a.x = mod(a.x + v.dx * step, WIDTH);
      a.y += v.dy * step;
      rest -= step;
      moved += step;
    }
    return moved;
  }

  private movePlayer() {
    const p = this.player;
    const moved = this.moveActor(p, dhSpeedUnits(this.levelDef.pacSpeed), (tile) => {
      if (p.want && this.canEnter(tile, p.want)) {
        p.dir = p.want;
        p.want = null;
      }
      return this.canEnter(tile, p.dir) ? p.dir : null;
    });
    p.travelled += moved;
  }

  private eat() {
    const p = this.player;
    const tile = dhTileOf(p);
    const i = dhIndex(tile.col, tile.row);
    const item = this.items[i]!;
    if (item > 0) {
      this.items[i] = 0;
      this.dotsLeft--;
      this.levelDotsEaten++;
      this.dotsSinceLife++;
      const c = centreOf(tile);
      if (item === 1) {
        this.dotsCollected++;
        this.breakdown.dotPoints += DH_SCORING.dot;
        this.addScore(DH_SCORING.dot);
        this.emit({ type: "dot", ...c });
      } else {
        this.powerPelletsCollected++;
        this.levelPellets++;
        this.breakdown.pelletPoints += DH_SCORING.pellet;
        this.addScore(DH_SCORING.pellet);
        this.emit({ type: "pellet", ...c });
        this.startFright();
      }
      this.hudVersion++;
      if (this.dotsLeft === 0) { this.completeLevel(); return; }
    }
    const b = this.bonus;
    if (b && b.col === tile.col && b.row === tile.row) {
      const points = DH_BONUS_INFO[b.kind].points;
      this.bonusesCollected++;
      this.levelBonusesCollected++;
      this.breakdown.bonusPoints += points;
      this.addScore(points);
      this.emit({ type: "bonusEaten", kind: b.kind, points, ...centreOf(tile) });
      this.bonus = null;
      this.hudVersion++;
    }
  }

  private addScore(points: number) {
    this.score += points;
    if (!this.extraLifeAwarded && this.score >= DH_SCORING.extraLifeAt) {
      this.extraLifeAwarded = true;
      if (this.lives < DH_MAX_LIVES) this.lives++;
      this.emit({ type: "extraLife" });
    }
  }

  private collide() {
    const p = this.player;
    for (const g of this.ghosts) {
      if (g.state !== "active" || dhActorDistance(p, g) >= DH_COLLISION_DISTANCE) continue;
      if (g.frightened) {
        this.eatGhost(g);
      } else if (this.invulnerableTicks === 0) {
        this.die();
        return;
      }
    }
  }

  private eatGhost(g: DhGhost) {
    const points = dhGhostPoints(this.ghostChain);
    this.ghostChain++;
    this.maxGhostCombo = Math.max(this.maxGhostCombo, this.ghostChain);
    this.ghostsEaten++;
    this.levelGhostsEaten++;
    this.breakdown.ghostPoints += points;
    this.addScore(points);
    g.state = "eaten";
    g.frightened = false;
    g.reverse = false;
    g.target = dhNodeOf(this.table, DH_HOUSE_EXIT);
    this.freezeTicks = msToTicks(DH_TIMING.eatFreezeMs);
    this.emit({ type: "ghostEaten", x: g.x, y: g.y, points, chain: this.ghostChain, ghost: g.index });
    this.hudVersion++;
  }

  private die() {
    this.phase = "dying";
    this.phaseTicks = msToTicks(DH_TIMING.dyingMs);
    this.frightTicks = 0;
    for (const g of this.ghosts) g.frightened = false;
    this.bonus = null;
    this.emit({ type: "death", x: this.player.x, y: this.player.y });
    this.hudVersion++;
  }

  private afterDeath() {
    this.lives--;
    this.livesLost++;
    this.levelLivesLost++;
    this.emit({ type: "lifeLost" });
    if (this.lives <= 0) { this.finish(); return; }
    this.resetActors();
    this.phase = "respawn";
    this.phaseTicks = msToTicks(this.diff.readyMs);
    this.invulnerableTicks = msToTicks(this.diff.invulnerableMs);
    this.hudVersion++;
  }

  private completeLevel() {
    const def = this.levelDef;
    this.levelsCompleted++;
    this.frightTicks = 0;
    for (const g of this.ghosts) g.frightened = false;
    this.bonus = null;
    const perfect = this.levelLivesLost === 0;
    const allBonuses = this.levelBonusesCollected >= def.bonusAtDots.length;
    const clearBonus = DH_SCORING.levelClearBase + DH_SCORING.levelClearPerLevel * this.level;
    const perfectBonus = perfect ? DH_SCORING.perfectLevel : 0;
    const collectorBonus = allBonuses ? DH_SCORING.allBonuses : 0;
    const total = clearBonus + perfectBonus + collectorBonus;
    this.breakdown.levelPoints += total;
    this.addScore(total);
    if (perfect) this.perfectLevels++;
    if (allBonuses) this.perfectCollections++;
    this.lastLevel = {
      level: this.level, mazeName: this.maze.name, points: this.score - this.levelStartScore,
      dots: this.levelDotsTotal, pellets: this.levelPellets, ghostsEaten: this.levelGhostsEaten,
      bonusesCollected: this.levelBonusesCollected, bonusesTotal: def.bonusAtDots.length,
      durationMs: dhTicksToMs(this.levelTicks), clearBonus, perfectBonus, collectorBonus, perfect, allBonuses,
    };
    this.phase = "levelComplete";
    this.emit({ type: "levelComplete", level: this.level, perfect });
    if (this.levelsCompleted === DH_LEVEL_COUNT) {
      this.victory = true;
      this.emit({ type: "victory" });
    }
    this.hudVersion++;
  }

  private finish() {
    this.over = true;
    this.phase = "over";
    this.endedAt = this.t;
    this.emit({ type: "gameOver" });
    this.hudVersion++;
  }

  // --- ghosts ---

  private aiContext(): DhAiContext {
    const blaze = this.ghosts[0]!;
    return {
      table: this.table, pac: dhTileOf(this.player), pacDir: this.player.dir, blaze: dhTileOf(blaze),
      mode: this.mode, difficulty: this.diff, cruise: this.cruise > 0,
    };
  }

  private retarget(g: DhGhost, ctx: DhAiContext = this.aiContext()) {
    g.target = dhGhostTarget(g.info, dhTileOf(g), ctx);
  }

  /** Targets are re-evaluated every `DH_AI_INTERVAL_TICKS`, one ghost per tick (staggered). */
  private updateTargets() {
    const g = this.ghosts[this.tick % DH_AI_INTERVAL_TICKS];
    if (g && g.state === "active" && !g.frightened) this.retarget(g);
  }

  private ghostSpeed(g: DhGhost): number {
    switch (g.state) {
      case "eaten": return dhSpeedUnits(DH_SPEEDS.eyes);
      case "house":
      case "leaving":
      case "entering":
      case "respawning": return dhSpeedUnits(DH_SPEEDS.house);
      default: break;
    }
    const tile = dhTileOf(g);
    const inTunnel = this.maze.cells[dhIndex(tile.col, tile.row)] === DH_CELL.tunnel;
    if (g.frightened) return dhSpeedUnits(inTunnel ? Math.min(DH_SPEEDS.tunnel, DH_SPEEDS.frightened) : DH_SPEEDS.frightened);
    if (inTunnel) return dhSpeedUnits(DH_SPEEDS.tunnel);
    let pct = this.levelDef.ghostSpeed * this.diff.ghostSpeed;
    const cruise = g.index === 0 ? this.cruise : 0;
    if (cruise === 1) pct = (pct * DH_SPEEDS.elroy1) / 100;
    if (cruise === 2) pct = (pct * DH_SPEEDS.elroy2) / 100;
    return dhSpeedUnits(pct);
  }

  /** Straight scripted move towards (x, y) (inside / through the ghost house). True on arrival. */
  private glide(g: DhGhost, speed: number, x: number, y: number): boolean {
    let rest = speed;
    if (g.x !== x) {
      const step = Math.min(rest, Math.abs(x - g.x));
      g.dir = x < g.x ? "left" : "right";
      g.x += x < g.x ? -step : step;
      rest -= step;
    }
    if (rest > 0 && g.x === x && g.y !== y) {
      const step = Math.min(rest, Math.abs(y - g.y));
      g.dir = y < g.y ? "up" : "down";
      g.y += y < g.y ? -step : step;
    }
    return g.x === x && g.y === y;
  }

  private moveGhost(g: DhGhost) {
    const speed = this.ghostSpeed(g);
    switch (g.state) {
      case "house":
        return; // bobbing is drawn by the renderer
      case "leaving":
        if (this.glide(g, speed, EXIT_X, EXIT_Y)) {
          g.state = "active";
          g.dir = "left";
          g.reverse = false;
          this.retarget(g);
        }
        return;
      case "entering":
        if (this.glide(g, speed, EXIT_X, DH_HOUSE_Y)) {
          g.state = "respawning";
          g.stateTicks = msToTicks(DH_TIMING.respawnMs);
        }
        return;
      case "respawning":
        if (--g.stateTicks <= 0) g.state = "leaving";
        return;
      case "eaten":
        this.moveActor(g, speed, (tile) => {
          if (tile.col === DH_HOUSE_EXIT.col && tile.row === DH_HOUSE_EXIT.row) {
            g.state = "entering";
            return null;
          }
          return dhChooseDir(this.maze, this.table, tile, g.dir, g.target, { rnd: this.rng, randomChance: 0 });
        });
        return;
      default: {
        if (g.reverse) { g.dir = DH_OPPOSITE[g.dir]; g.reverse = false; }
        this.moveActor(g, speed, (tile) => {
          if (g.frightened) {
            return dhChooseDir(this.maze, this.table, tile, g.dir, -1, {
              fleeFrom: dhNodeOf(this.table, dhTileOf(this.player)), rnd: this.rng, randomChance: this.diff.panicChance,
            });
          }
          const randomChance = this.diff.mistakeChance + (g.info.personality === "wanderer" ? 0.12 : 0);
          return dhChooseDir(this.maze, this.table, tile, g.dir, g.target, { rnd: this.rng, randomChance });
        });
      }
    }
  }

  private emit(fx: DhFx) {
    if (this.fxOn) this.fxQueue.push(fx);
  }
}

/** Replays an input log on a fresh engine up to `untilMs` (server-side verification). */
export function replayDotHunter(settings: DotHunterSettings, events: readonly DhEvent[], untilMs: number): DotHunterStats {
  const game = new DotHunterGame(settings);
  for (const e of events) {
    if (e.t > untilMs) break;
    game.input(e.action, e.t);
  }
  game.advance(untilMs);
  return game.stats();
}
