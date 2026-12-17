/**
 * Deterministic Pinball engine shared by the browser (to play) and the backend (to verify).
 *
 * Time: the simulation advances in fixed ticks of exactly 1/60 s of game time (tick k runs at
 * ⌊k·50/3⌋ ms, pauses excluded), each split into `PB_SUBSTEPS` collision sub-steps, so it plays
 * the same at any frame rate. The only inputs are timestamped button changes (flippers, plunger,
 * continue), so the server replays the log from the server-issued seed and recomputes every
 * number the client claims. Only exact IEEE operations are used (see `math.ts`), so a replay in
 * Node matches the game played in any browser bit for bit.
 *
 * Physics (why it is hand-written rather than Matter.js): the ball is the only moving mass and
 * everything it touches is static or kinematic (flippers, moving bumpers), so a single-body
 * solver is all that is needed — and it has to be deterministic across JS engines, which a
 * general rigid-body library using `Math.sin/cos` is not. Per sub-step the ball moves at most
 * ~4 px (speed cap 2300 px/s ÷ 600 sub-steps/s), less than half of its radius, and the fastest
 * flipper tip moves ~3 px, so neither a thin wall nor a swinging flipper can be tunnelled.
 * Contacts are resolved in several passes per sub-step (push-out along the normal + impulse with
 * restitution/friction relative to the surface velocity), so simultaneous contacts are handled
 * and the ball cannot sink into geometry. Scoring only happens when a contact *begins* (the
 * collider was not touched in the previous sub-step) and a per-object cooldown has passed, so a
 * single collision never scores twice.
 */
import { createEventCodec, type TimedEvent } from "../events.js";
import { createRng } from "../cube-lines/engine.js";
import {
  PB_BUMPERS,
  PB_COMBO,
  PB_DT,
  PB_EXTRA_BALL,
  PB_FLIPPER,
  PB_HEIGHT,
  PB_MODES,
  PB_PHYSICS,
  PB_PLUNGER,
  PB_RAMP,
  PB_RULES,
  PB_SCORING,
  PB_SLINGSHOT,
  PB_SUBSTEPS,
  PB_WIDTH,
  pbComboMultiplier,
  type PbBumperType,
  type PbMode,
  type PbSurface,
} from "./config.js";
import { PB_MISSIONS, pbMissionTarget, type PbMissionDef, type PbMissionKind } from "./missions.js";
import {
  PB_BASE,
  PB_FLIPPER_PIVOTS,
  PB_SLING_LEFT,
  PB_SLING_RIGHT,
  pbTable,
  type PbRampDef,
  type PbRolloverDef,
  type PbSegmentDef,
  type PbTableDef,
} from "./tables.js";
import { clamp, closestOnSegment, dcos, dsin, len, unit, type Vec } from "./math.js";

/** Game time (ms) of tick `k`. */
export const pbTickTime = (k: number): number => Math.floor((k * 50) / 3);
/** The last tick that runs at or before game time `t` (ms). */
export const pbTicksAt = (t: number): number => Math.floor((3 * (Math.max(0, Math.floor(t)) + 1) - 1) / 50);

// --- Inputs -----------------------------------------------------------------------------------------

export type PbAction = "leftDown" | "leftUp" | "rightDown" | "rightUp" | "plungerDown" | "plungerUp" | "next";
export type PbEvent = TimedEvent<PbAction>;

export const pbEventCodec = createEventCodec<PbAction>({
  leftDown: "l", leftUp: "k", rightDown: "r", rightUp: "e", plungerDown: "p", plungerUp: "o", next: "n",
});

// --- Settings & stats -------------------------------------------------------------------------------

export interface PinballSettings {
  seed: number;
  /** Table id (1…5). */
  table: number;
  mode: PbMode;
}

export type PbEndReason = "balls" | "time" | "missions" | "limit";

export interface PinballStats {
  score: number;
  /** Mission cycle reached (Classic / Time Attack) or missions done + 1 (Mission Mode). */
  level: number;
  table: number;
  mode: PbMode;
  durationMs: number;
  over: boolean;
  /** Mission Mode: every mission completed. */
  victory: boolean;
  endReason: PbEndReason | null;
  ballsPlayed: number;
  ballsLost: number;
  ballSaves: number;
  bumpersHit: number;
  targetsHit: number;
  targetGroups: number;
  rampsCompleted: number;
  rolloverGroups: number;
  laneSequences: number;
  specialHits: number;
  slingHits: number;
  missionsCompleted: number;
  /** Highest combo multiplier reached (1…5) and longest action chain. */
  maxCombo: number;
  maxComboChain: number;
  maxBonusX: number;
  extraBalls: number;
  /** Score reached before the first lost ball (the final score when none was lost). */
  survivorScore: number;
  /** All missions of the table completed in this game. */
  perfectTable: boolean;
  explosions: number;
  nudges: number;
  flipperPresses: number;
}

// --- Entities -----------------------------------------------------------------------------------------

export interface PbBall {
  x: number;
  y: number;
  /** Position at the start of the tick (render interpolation). */
  px: number;
  py: number;
  vx: number;
  vy: number;
  r: number;
}

export interface PbFlipper {
  side: "left" | "right";
  pivot: Vec;
  angle: number;
  pangle: number;
  omega: number;
  pressed: boolean;
}

export interface PbBumper {
  id: number;
  type: PbBumperType;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  r: number;
  move: { dx: number; dy: number; speed: number } | null;
  /** Starting point of a moving bumper's cycle (0…1, from the seed). */
  phase: number;
  lastScoreTick: number;
  hitTick: number;
}

export interface PbTarget {
  id: number;
  seg: PbSegmentDef;
  down: boolean;
  lit: boolean;
  hitTick: number;
  lastScoreTick: number;
}

export interface PbRoundTarget {
  id: number;
  x: number;
  y: number;
  r: number;
  hitTick: number;
  lastScoreTick: number;
}

export interface PbRollover extends PbRolloverDef {
  lit: boolean;
  inside: boolean;
  hitTick: number;
}

export interface PbRampState {
  def: PbRampDef;
  /** Cumulative length at each path point. */
  cum: number[];
  total: number;
  hitTick: number;
}

export type PbPhase = "ready" | "playing" | "ballLost" | "over";

export interface PbBanner {
  text: string;
  sub: string;
  until: number;
  tone: "info" | "good" | "great" | "bad";
}

export type PbFx =
  | { type: "launch"; power: number }
  | { type: "plunger" }
  | { type: "wallHit"; x: number; y: number; speed: number }
  | { type: "flipper"; side: "left" | "right"; up: boolean }
  | { type: "flipperHit"; x: number; y: number; speed: number }
  | { type: "bumper"; x: number; y: number; kind: PbBumperType; scored: boolean }
  | { type: "explosion"; x: number; y: number }
  | { type: "sling"; x: number; y: number; side: "left" | "right" }
  | { type: "target"; x: number; y: number; kind: "drop" | "standup" | "lane" | "special" }
  | { type: "targetGroup"; kind: "drop" | "standup" }
  | { type: "rollover"; x: number; y: number }
  | { type: "rolloverGroup" }
  | { type: "laneSequence" }
  | { type: "rampEnter"; side: "left" | "right" }
  | { type: "rampFail"; side: "left" | "right" }
  | { type: "rampComplete"; side: "left" | "right"; repeat: boolean }
  | { type: "points"; x: number; y: number; value: number }
  | { type: "combo"; multiplier: number; label: string }
  | { type: "comboRecord"; multiplier: number }
  | { type: "bonusX"; value: number }
  | { type: "frenzy" }
  | { type: "extraBall" }
  | { type: "ballSave" }
  | { type: "ballLost" }
  | { type: "missionComplete"; title: string }
  | { type: "missionStart"; title: string }
  | { type: "cycle"; level: number }
  | { type: "timeBonus"; ms: number }
  | { type: "nudge" }
  | { type: "victory" }
  | { type: "gameOver" };

export interface PbEngineOptions {
  /** Record visual/audio effects for the renderer (the server leaves this off). */
  fx?: boolean;
}

// --- Colliders --------------------------------------------------------------------------------------

type ColliderRole = "wall" | "sling" | "drop" | "standup" | "bumper" | "lane" | "special" | "post";

interface SegCollider {
  shape: "seg";
  id: number;
  ax: number; ay: number; bx: number; by: number;
  r: number;
  surface: PbSurface;
  solid: Vec | null;
  role: ColliderRole;
  /** Index into the role's list (sling side 0/1, drop / standup index). */
  ref: number;
}

interface CircleCollider {
  shape: "circle";
  id: number;
  x: number; y: number; r: number;
  surface: PbSurface;
  role: ColliderRole;
  ref: number;
}

type Collider = SegCollider | CircleCollider;

const CELL = 40;
const GRID_COLS = Math.ceil(PB_WIDTH / CELL);
const GRID_ROWS = Math.ceil((PB_HEIGHT + 40) / CELL);

const R = PB_PHYSICS.ballRadius;
const MODE_CODES = Object.keys(PB_MODES);

/** Extra-ball reasons are just for the effect text. */
type ExtraReason = "score" | "mission";

export class PinballGame {
  readonly settings: PinballSettings;
  readonly table: PbTableDef;
  readonly events: PbEvent[] = [];

  tick = 0;
  /** Game time of the last processed tick (ms). */
  t = 0;
  over = false;
  victory = false;
  endReason: PbEndReason | null = null;
  endedAt: number | null = null;
  phase: PbPhase = "ready";

  ball: PbBall;
  /** The ball is rolling on a ramp (not on the playfield). */
  onRamp: { index: number; s: number; speed: number } | null = null;
  flippers: [PbFlipper, PbFlipper];
  bumpers: PbBumper[] = [];
  dropTargets: PbTarget[] = [];
  standups: PbTarget[] = [];
  laneTargets: PbRoundTarget[] = [];
  special: PbRoundTarget;
  rollovers: PbRollover[] = [];
  ramps: PbRampState[] = [];
  /** Kicking-rubber flash ticks per side. */
  slingHit: [number, number] = [-100, -100];

  /** Plunger pull (0…1) and whether it is held. */
  plungerHeld = false;
  plungerTicks = 0;
  plungerPower = 0;
  lastLaunchPower = 0;

  /** Balls left including the one in play (Time Attack: unlimited, shown as ∞). */
  balls: number;
  score = 0;
  bonusX = 1;
  multiplierHits = 0;
  frenzyTicks = 0;
  ballSaveTicks = 0;
  ballLostTicks = 0;
  /** Time Attack: extra time earned by missions (ms). */
  bonusTimeMs = 0;
  banner: PbBanner | null = null;

  // Combo
  chain = 0;
  lastActionTick = -100_000;

  // Lane sequence / special
  laneNext = 0;
  specialLit = false;

  // Missions
  missionIndex = 0;
  missionCycle = 1;
  missionProgress = 0;

  // Stats
  ballsPlayed = 1;
  ballsLost = 0;
  ballSaves = 0;
  bumpersHit = 0;
  targetsHit = 0;
  targetGroups = 0;
  rampsCompleted = 0;
  rolloverGroups = 0;
  laneSequences = 0;
  specialHits = 0;
  slingHits = 0;
  missionsCompleted = 0;
  maxCombo = 1;
  maxComboChain = 0;
  maxBonusX = 1;
  extraBalls = 0;
  survivorScore: number | null = null;
  explosions = 0;
  nudges = 0;
  flipperPresses = 0;

  /** Bumped whenever something the HUD shows changes (and ~10×/s while timers run). */
  hudVersion = 0;

  private readonly rng: () => number;
  private readonly fxOn: boolean;
  private fxQueue: PbFx[] = [];
  private readonly colliders: Collider[] = [];
  private readonly grid: Collider[][] = [];
  private touching = new Set<number>();
  private touchingNow = new Set<number>();
  private flipperTouched = false;
  private nextId = 1;
  private ballSaveArmed = true;
  private dropResetAt = -1;
  private lastRampTick = -100_000;
  private nextExtraThreshold = 0;
  private stuckX = 0;
  private stuckY = 0;
  private stuckTick = 0;
  private lastComboShown = 1;

  constructor(settings: PinballSettings, options: PbEngineOptions = {}) {
    if (!MODE_CODES.includes(settings.mode)) throw new Error(`Pinball mode "${settings.mode}" is not available`);
    this.table = pbTable(settings.table);
    this.settings = { ...settings, table: this.table.id };
    this.rng = createRng(settings.seed);
    this.fxOn = options.fx === true;
    this.balls = PB_MODES[settings.mode].balls;

    const flipper = (side: "left" | "right"): PbFlipper => ({
      side, pivot: PB_FLIPPER_PIVOTS[side], angle: PB_FLIPPER.restAngle, pangle: PB_FLIPPER.restAngle, omega: 0, pressed: false,
    });
    this.flippers = [flipper("left"), flipper("right")];
    this.ball = { x: PB_PLUNGER.x, y: PB_PLUNGER.restY, px: PB_PLUNGER.x, py: PB_PLUNGER.restY, vx: 0, vy: 0, r: R };

    this.special = { id: 0, x: this.table.special.x, y: this.table.special.y, r: 11, hitTick: -100, lastScoreTick: -100 };
    this.buildTable();
    this.showBanner(this.table.name, "Утримуйте пуск і відпустіть, щоб запустити кульку", 240, "info");
  }

  // --- public API -----------------------------------------------------------------------------------

  /** Combo multiplier currently active (1 when the chain has lapsed). */
  get combo(): number {
    return this.tick - this.lastActionTick <= PB_COMBO.windowTicks ? pbComboMultiplier(this.chain) : 1;
  }

  /** Total multiplier applied to points right now. */
  get multiplier(): number {
    return this.combo * this.bonusX * (this.frenzyTicks > 0 ? 2 : 1);
  }

  get mission(): PbMissionDef {
    return PB_MISSIONS[this.table.missions[this.missionIndex % this.table.missions.length]!]!;
  }

  get missionTarget(): number {
    return pbMissionTarget(this.mission, this.settings.mode === "mission" ? 1 : this.missionCycle);
  }

  /** Time Attack: game time left (ms); null in other modes. */
  get timeLeftMs(): number | null {
    const limit = PB_MODES[this.settings.mode].timeLimitMs;
    return limit === undefined ? null : Math.max(0, limit + this.bonusTimeMs - (this.endedAt ?? this.t));
  }

  get unlimitedBalls(): boolean {
    return PB_MODES[this.settings.mode].balls === 0;
  }

  get dropTargetsDown(): number {
    return this.dropTargets.filter((d) => d.down).length;
  }

  /** Runs the simulation up to game time `t`. Returns true when the HUD should refresh. */
  advance(t: number): boolean {
    const target = pbTicksAt(t);
    const before = this.hudVersion;
    while (!this.over && this.tick < target) this.step();
    return this.hudVersion !== before;
  }

  /** Applies an input at game time `t`. Returns false when it changes nothing (not recorded). */
  input(action: PbAction, t: number): boolean {
    const at = Math.max(Math.floor(t), this.t, this.events.at(-1)?.t ?? 0);
    this.advance(at);
    if (this.over) return false;
    if (!this.apply(action)) return false;
    this.events.push({ t: at, action });
    this.hudVersion++;
    return true;
  }

  /** Effects produced since the last call (client only). */
  drainFx(): PbFx[] {
    const out = this.fxQueue;
    this.fxQueue = [];
    return out;
  }

  stats(): PinballStats {
    return {
      score: this.score,
      level: this.settings.mode === "mission" ? Math.min(this.missionsCompleted + 1, this.table.missions.length) : this.missionCycle,
      table: this.table.id,
      mode: this.settings.mode,
      durationMs: this.endedAt ?? this.t,
      over: this.over,
      victory: this.victory,
      endReason: this.endReason,
      ballsPlayed: this.ballsPlayed,
      ballsLost: this.ballsLost,
      ballSaves: this.ballSaves,
      bumpersHit: this.bumpersHit,
      targetsHit: this.targetsHit,
      targetGroups: this.targetGroups,
      rampsCompleted: this.rampsCompleted,
      rolloverGroups: this.rolloverGroups,
      laneSequences: this.laneSequences,
      specialHits: this.specialHits,
      slingHits: this.slingHits,
      missionsCompleted: this.missionsCompleted,
      maxCombo: this.maxCombo,
      maxComboChain: this.maxComboChain,
      maxBonusX: this.maxBonusX,
      extraBalls: this.extraBalls,
      survivorScore: this.survivorScore ?? this.score,
      perfectTable: this.missionsCompleted >= this.table.missions.length,
      explosions: this.explosions,
      nudges: this.nudges,
      flipperPresses: this.flipperPresses,
    };
  }

  /** Flipper tip in table coordinates (rendering, tests). */
  flipperTip(f: PbFlipper, angle = f.angle): Vec {
    const dir = this.flipperDir(f, angle);
    return { x: f.pivot.x + dir.x * PB_FLIPPER.length, y: f.pivot.y + dir.y * PB_FLIPPER.length };
  }

  /** Point at distance `s` along a ramp track (rendering). */
  rampPoint(index: number, s: number): Vec {
    const ramp = this.ramps[index]!;
    const path = ramp.def.path;
    const d = clamp(s, 0, ramp.total);
    let i = 0;
    while (i < path.length - 2 && ramp.cum[i + 1]! < d) i++;
    const a = path[i]!;
    const b = path[i + 1]!;
    const segLen = ramp.cum[i + 1]! - ramp.cum[i]!;
    const u = segLen > 0 ? (d - ramp.cum[i]!) / segLen : 0;
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
  }

  // --- inputs ---------------------------------------------------------------------------------------

  private apply(action: PbAction): boolean {
    switch (action) {
      case "leftDown": case "rightDown": case "leftUp": case "rightUp": {
        const f = this.flippers[action.startsWith("left") ? 0 : 1];
        const down = action.endsWith("Down");
        if (f.pressed === down) return false;
        f.pressed = down;
        if (down) this.flipperPresses++;
        this.emit({ type: "flipper", side: f.side, up: down });
        return true;
      }
      case "plungerDown":
        if (this.plungerHeld) return false;
        this.plungerHeld = true;
        this.plungerTicks = 0;
        this.emit({ type: "plunger" });
        return true;
      case "plungerUp":
        if (!this.plungerHeld) return false;
        this.plungerHeld = false;
        if (this.phase === "ready") this.launch(this.plungerPower);
        this.plungerTicks = 0;
        this.plungerPower = 0;
        return true;
      case "next":
        if (this.phase !== "ballLost") return false;
        this.serve();
        return true;
      default:
        return false;
    }
  }

  // --- table construction ---------------------------------------------------------------------------

  private buildTable() {
    for (let i = 0; i < GRID_COLS * GRID_ROWS; i++) this.grid.push([]);
    for (const w of PB_BASE.walls) this.addSeg(w, "wall", 0);
    // Slingshot rubbers A→C (kicking side faces the table centre).
    this.addSeg({ a: PB_SLING_LEFT.a, b: PB_SLING_LEFT.c, r: 3, surface: "rubber" }, "sling", 0);
    this.addSeg({ a: PB_SLING_RIGHT.c, b: PB_SLING_RIGHT.a, r: 3, surface: "rubber" }, "sling", 1);
    // Plunger tip (the floor of the shooter lane).
    this.addSeg({ a: { x: 541, y: PB_PLUNGER.tipY }, b: { x: 579, y: PB_PLUNGER.tipY }, surface: "plunger" }, "wall", 0);

    for (const def of PB_BASE.ramps) {
      const cum = [0];
      for (let i = 1; i < def.path.length; i++) {
        cum.push(cum[i - 1]! + len(def.path[i]!.x - def.path[i - 1]!.x, def.path[i]!.y - def.path[i - 1]!.y));
      }
      this.ramps.push({ def, cum, total: cum.at(-1)!, hitTick: -100 });
      // Mouth rails.
      const e = def.path[0]!;
      const d = unit(def.path[1]!.x - e.x, def.path[1]!.y - e.y);
      const n = { x: -d.y, y: d.x };
      const hw = PB_RAMP.mouthWidth / 2;
      for (const s of [1, -1]) {
        const tip = { x: e.x + n.x * hw * s, y: e.y + n.y * hw * s };
        const back = { x: tip.x - d.x * PB_RAMP.mouthDepth, y: tip.y - d.y * PB_RAMP.mouthDepth };
        this.addSeg({ a: back, b: tip, r: 3, surface: "post" }, "wall", 0);
      }
    }

    this.table.dropTargets.forEach((seg, i) => {
      this.dropTargets.push({ id: this.nextId, seg, down: false, lit: false, hitTick: -100, lastScoreTick: -100 });
      this.addSeg(seg, "drop", i);
    });
    this.table.standups.forEach((seg, i) => {
      this.standups.push({ id: this.nextId, seg, down: false, lit: false, hitTick: -100, lastScoreTick: -100 });
      this.addSeg(seg, "standup", i);
    });
    this.table.laneTargets.forEach((p, i) => {
      const id = this.addCircle(p.x, p.y, 10, "target", "lane", i);
      this.laneTargets.push({ id, x: p.x, y: p.y, r: 10, hitTick: -100, lastScoreTick: -100 });
    });
    this.special.id = this.addCircle(this.special.x, this.special.y, this.special.r, "target", "special", 0);
    for (const p of this.table.posts) this.addCircle(p.x, p.y, p.r, "rubber", "post", 0);

    this.table.bumpers.forEach((b) => {
      const info = PB_BUMPERS[b.type];
      const bumper: PbBumper = {
        id: this.nextId++, type: b.type, baseX: b.x, baseY: b.y, x: b.x, y: b.y, px: b.x, py: b.y, vx: 0, vy: 0, r: info.radius,
        move: b.move ?? null, phase: b.move ? this.rng() : 0, lastScoreTick: -1000, hitTick: -100,
      };
      this.bumpers.push(bumper);
      // Static bumpers live in the grid; moving ones are tested every sub-step.
      if (!bumper.move) this.addCircle(b.x, b.y, info.radius, "rubber", "bumper", this.bumpers.length - 1, bumper.id);
    });

    for (const r of PB_BASE.rollovers) this.rollovers.push({ ...r, lit: false, inside: false, hitTick: -100 });
  }

  private addSeg(def: PbSegmentDef, role: ColliderRole, ref: number): number {
    const c: SegCollider = {
      shape: "seg", id: this.nextId++, ax: def.a.x, ay: def.a.y, bx: def.b.x, by: def.b.y, r: def.r ?? 0,
      surface: def.surface ?? "wall", solid: def.solidNormal ?? null, role, ref,
    };
    this.register(c, Math.min(c.ax, c.bx) - c.r, Math.min(c.ay, c.by) - c.r, Math.max(c.ax, c.bx) + c.r, Math.max(c.ay, c.by) + c.r);
    return c.id;
  }

  private addCircle(x: number, y: number, r: number, surface: PbSurface, role: ColliderRole, ref: number, id = this.nextId++): number {
    const c: CircleCollider = { shape: "circle", id, x, y, r, surface, role, ref };
    this.register(c, x - r, y - r, x + r, y + r);
    return id;
  }

  /** Adds a collider to every grid cell its box (grown by the ball radius + margin) overlaps. */
  private register(c: Collider, x0: number, y0: number, x1: number, y1: number) {
    this.colliders.push(c);
    const m = R + 8;
    const c0 = clamp(Math.floor((x0 - m) / CELL), 0, GRID_COLS - 1);
    const c1 = clamp(Math.floor((x1 + m) / CELL), 0, GRID_COLS - 1);
    const r0 = clamp(Math.floor((y0 - m) / CELL), 0, GRID_ROWS - 1);
    const r1 = clamp(Math.floor((y1 + m) / CELL), 0, GRID_ROWS - 1);
    for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) this.grid[row * GRID_COLS + col]!.push(c);
  }

  // --- simulation -----------------------------------------------------------------------------------

  private step() {
    this.tick++;
    this.t = pbTickTime(this.tick);
    const b = this.ball;
    b.px = b.x;
    b.py = b.y;
    for (const f of this.flippers) f.pangle = f.angle;
    for (const bm of this.bumpers) { bm.px = bm.x; bm.py = bm.y; }

    // Plunger charge.
    if (this.plungerHeld) {
      this.plungerTicks++;
      this.plungerPower = Math.min(1, this.plungerTicks / PB_PLUNGER.fullPowerTicks);
      if (this.phase === "ready") b.y = PB_PLUNGER.restY + this.plungerPower * PB_PLUNGER.travel;
      if (this.plungerTicks % 6 === 0) this.hudVersion++;
    }

    this.flipperTouched = false;
    for (let s = 0; s < PB_SUBSTEPS; s++) {
      this.updateKinematics(s);
      if (this.phase === "playing") {
        if (this.onRamp) this.stepRamp();
        else this.stepBall();
        if (this.over) return;
      }
    }

    this.tickTimers();
    if (this.phase === "playing" && !this.onRamp) {
      this.checkHold();
      this.checkStuck();
    }
    if (!this.over) this.checkEnd();
  }

  /** Flippers and moving bumpers advance one sub-step. */
  private updateKinematics(sub: number) {
    const dt = PB_DT;
    for (const f of this.flippers) {
      const F = PB_FLIPPER;
      if (f.pressed) {
        f.omega = Math.max(-F.upMaxSpeed, f.omega - F.upAccel * dt);
        f.angle += f.omega * dt;
        if (f.angle <= F.upAngle) { f.angle = F.upAngle; f.omega = 0; }
      } else {
        f.omega = Math.min(F.downMaxSpeed, f.omega + F.downAccel * dt);
        f.angle += f.omega * dt;
        if (f.angle >= F.restAngle) { f.angle = F.restAngle; f.omega = -f.omega * F.stopBounce; if (f.omega > -0.5) f.omega = 0; }
      }
    }
    const time = (this.tick - 1 + (sub + 1) / PB_SUBSTEPS) / 60;
    for (const bm of this.bumpers) {
      if (!bm.move) continue;
      const span = len(bm.move.dx, bm.move.dy);
      if (span <= 0) continue;
      // Triangle wave between −1 and 1, period 4·span / speed.
      const period = 4 * span;
      const p = (time * bm.move.speed + bm.phase * period) % period;
      const f = p < 2 * span ? p / span - 1 : 3 - p / span;
      const df = (p < 2 * span ? 1 : -1) * (bm.move.speed / span);
      bm.x = bm.baseX + bm.move.dx * f;
      bm.y = bm.baseY + bm.move.dy * f;
      bm.vx = bm.move.dx * df;
      bm.vy = bm.move.dy * df;
    }
  }

  private stepBall() {
    const b = this.ball;
    const dt = PB_DT;
    b.vy += PB_PHYSICS.gravity * dt;
    const drag = 1 - PB_PHYSICS.airDrag * dt;
    b.vx *= drag;
    b.vy *= drag;
    this.capSpeed();
    const ox = b.x;
    const oy = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    this.touchingNow = new Set();
    for (let iter = 0; iter < PB_PHYSICS.solverIterations; iter++) {
      let hit = false;
      const col = clamp(Math.floor(b.x / CELL), 0, GRID_COLS - 1);
      const row = clamp(Math.floor(b.y / CELL), 0, GRID_ROWS - 1);
      for (const c of this.grid[row * GRID_COLS + col]!) {
        if (c.shape === "seg" ? this.collideSeg(c) : this.collideCircle(c)) hit = true;
      }
      for (const bm of this.bumpers) if (bm.move && this.collideMovingBumper(bm)) hit = true;
      for (const f of this.flippers) if (this.collideFlipper(f)) hit = true;
      if (!hit) break;
    }
    this.touching = this.touchingNow;
    this.capSpeed();

    this.checkRollovers();
    this.checkRampEntry(ox, oy);
    if (b.y > PB_RULES.drainY) this.drain();
  }

  private capSpeed() {
    const b = this.ball;
    const s = len(b.vx, b.vy);
    if (s > PB_PHYSICS.maxSpeed) {
      const k = PB_PHYSICS.maxSpeed / s;
      b.vx *= k;
      b.vy *= k;
    }
  }

  /**
   * Pushes the ball out along `n` by `pen` and applies the bounce relative to the surface
   * velocity. Returns the approach speed (0 when the ball was already separating).
   */
  private resolve(nx: number, ny: number, pen: number, svx: number, svy: number, surface: PbSurface): number {
    const b = this.ball;
    b.x += nx * pen;
    b.y += ny * pen;
    const rvx = b.vx - svx;
    const rvy = b.vy - svy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return 0;
    const tvx = rvx - vn * nx;
    const tvy = rvy - vn * ny;
    if (-vn < PB_PHYSICS.restingSpeed) {
      // Resting / rolling contact: only the approach is removed — the ball keeps rolling along
      // the surface (friction per sub-step would glue it to every wall it touches).
      b.vx = svx + tvx;
      b.vy = svy + tvy;
      return -vn;
    }
    const { restitution, friction } = PB_PHYSICS.surfaces[surface];
    b.vx = svx + tvx * (1 - friction) - restitution * vn * nx;
    b.vy = svy + tvy * (1 - friction) - restitution * vn * ny;
    return -vn;
  }

  /** Makes sure the ball leaves along `n` at least at `speed` (bumper / slingshot kick). */
  private kick(nx: number, ny: number, speed: number) {
    const b = this.ball;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < speed) {
      b.vx += (speed - vn) * nx;
      b.vy += (speed - vn) * ny;
    }
  }

  private collideSeg(c: SegCollider): boolean {
    if (c.role === "drop" && this.dropTargets[c.ref]!.down) return false;
    const b = this.ball;
    if (c.solid && (b.x - c.ax) * c.solid.x + (b.y - c.ay) * c.solid.y < 0) return false;
    const q = closestOnSegment(b.x, b.y, c.ax, c.ay, c.bx, c.by);
    const dx = b.x - q.x;
    const dy = b.y - q.y;
    const d = len(dx, dy);
    const reach = c.r + R;
    if (d >= reach) return false;
    let nx: number;
    let ny: number;
    if (d > 1e-9) { nx = dx / d; ny = dy / d; }
    else if (c.solid) { nx = c.solid.x; ny = c.solid.y; }
    else { const s = unit(-(c.by - c.ay), c.bx - c.ax); nx = s.x; ny = s.y; }
    const approach = this.resolve(nx, ny, reach - d, 0, 0, c.surface);
    this.contact(c, nx, ny, approach, q.u);
    return true;
  }

  private collideCircle(c: CircleCollider): boolean {
    const b = this.ball;
    const dx = b.x - c.x;
    const dy = b.y - c.y;
    const d = len(dx, dy);
    const reach = c.r + R;
    if (d >= reach) return false;
    const nx = d > 1e-9 ? dx / d : 0;
    const ny = d > 1e-9 ? dy / d : -1;
    const approach = this.resolve(nx, ny, reach - d, 0, 0, c.surface);
    this.contact(c, nx, ny, approach, 0);
    return true;
  }

  private collideMovingBumper(bm: PbBumper): boolean {
    const b = this.ball;
    const dx = b.x - bm.x;
    const dy = b.y - bm.y;
    const d = len(dx, dy);
    const reach = bm.r + R;
    if (d >= reach) return false;
    const nx = d > 1e-9 ? dx / d : 0;
    const ny = d > 1e-9 ? dy / d : -1;
    this.resolve(nx, ny, reach - d, bm.vx, bm.vy, "rubber");
    this.bumperContact(bm, bm.id, nx, ny);
    return true;
  }

  private flipperDir(f: PbFlipper, angle = f.angle): Vec {
    const c = dcos(angle);
    const s = dsin(angle);
    return f.side === "left" ? { x: c, y: s } : { x: -c, y: s };
  }

  private collideFlipper(f: PbFlipper): boolean {
    const b = this.ball;
    const F = PB_FLIPPER;
    const dir = this.flipperDir(f);
    const tx = f.pivot.x + dir.x * F.length;
    const ty = f.pivot.y + dir.y * F.length;
    const q = closestOnSegment(b.x, b.y, f.pivot.x, f.pivot.y, tx, ty);
    const rf = F.pivotRadius + (F.tipRadius - F.pivotRadius) * q.u;
    const dx = b.x - q.x;
    const dy = b.y - q.y;
    const d = len(dx, dy);
    const reach = rf + R;
    if (d >= reach) return false;
    const nx = d > 1e-9 ? dx / d : 0;
    const ny = d > 1e-9 ? dy / d : -1;
    // Surface velocity at the contact point: ω × (contact − pivot).
    const kx = q.x + nx * rf - f.pivot.x;
    const ky = q.y + ny * rf - f.pivot.y;
    const svx = f.side === "left" ? -f.omega * ky : f.omega * ky;
    const svy = f.side === "left" ? f.omega * kx : -f.omega * kx;
    const approach = this.resolve(nx, ny, reach - d, svx, svy, "flipper");
    this.flipperTouched = true;
    const id = f.side === "left" ? -1 : -2;
    this.touchingNow.add(id);
    if (approach > 300 && !this.touching.has(id)) this.emit({ type: "flipperHit", x: b.x, y: b.y, speed: approach });
    return true;
  }

  // --- contact events (scoring) ---------------------------------------------------------------------

  private contact(c: Collider, nx: number, ny: number, approach: number, u: number) {
    this.touchingNow.add(c.id);
    const fresh = !this.touching.has(c.id);
    const b = this.ball;
    switch (c.role) {
      case "wall":
      case "post":
        if (fresh && approach > 260) this.emit({ type: "wallHit", x: b.x, y: b.y, speed: approach });
        break;
      case "sling": {
        if (!fresh || this.tick - this.slingHit[c.ref]! < PB_SLINGSHOT.cooldownTicks) break;
        if (approach < 40 && len(b.vx, b.vy) < 120) break; // a ball barely touching doesn't fire the rubber
        const seg = c as SegCollider;
        // Strongest in the middle of the rubber, aimed slightly by where it was hit.
        const centre = 1 - Math.abs(2 * u - 1);
        const strength = PB_SLINGSHOT.kick * (PB_SLINGSHOT.edgeFactor + (1 - PB_SLINGSHOT.edgeFactor) * centre);
        const t = unit(seg.bx - seg.ax, seg.by - seg.ay);
        const bias = PB_SLINGSHOT.aimBias * (2 * u - 1);
        this.kick(nx, ny, strength);
        b.vx += t.x * strength * bias;
        b.vy += t.y * strength * bias;
        this.slingHit[c.ref] = this.tick;
        this.slingHits++;
        this.award(PB_SCORING.slingshot, b.x, b.y, false);
        this.progress("slings", 1);
        this.emit({ type: "sling", x: b.x, y: b.y, side: c.ref === 0 ? "left" : "right" });
        break;
      }
      case "bumper":
        this.bumperContact(this.bumpers[c.ref]!, c.id, nx, ny);
        break;
      case "drop": {
        const target = this.dropTargets[c.ref]!;
        if (target.down) break;
        target.down = true;
        target.hitTick = this.tick;
        this.targetsHit++;
        this.action(PB_SCORING.dropTarget, b.x, b.y);
        this.emit({ type: "target", x: b.x, y: b.y, kind: "drop" });
        if (this.dropTargets.every((d) => d.down)) {
          this.targetGroups++;
          this.dropResetAt = this.tick + PB_RULES.dropResetTicks;
          this.action(PB_SCORING.targetGroup, 280, this.dropTargets[0]!.seg.a.y - 30);
          this.emit({ type: "targetGroup", kind: "drop" });
          this.showBanner("TARGETS COMPLETE", `+${PB_SCORING.targetGroup.toLocaleString("en-US")} × множник`, 120, "good");
          this.progress("targetGroups", 1);
        }
        break;
      }
      case "standup": {
        const target = this.standups[c.ref]!;
        if (!fresh || this.tick - target.lastScoreTick < 10) break;
        target.lastScoreTick = this.tick;
        target.hitTick = this.tick;
        target.lit = true;
        this.targetsHit++;
        this.action(PB_SCORING.standupTarget, b.x, b.y);
        this.emit({ type: "target", x: b.x, y: b.y, kind: "standup" });
        if (this.standups.every((s) => s.lit)) {
          for (const s of this.standups) s.lit = false;
          this.targetGroups++;
          this.action(PB_SCORING.targetGroup, b.x, b.y);
          this.emit({ type: "targetGroup", kind: "standup" });
          this.showBanner("STANDUPS COMPLETE", "Усі бічні мішені засвічено", 120, "good");
          this.progress("targetGroups", 1);
        }
        break;
      }
      case "lane": {
        const target = this.laneTargets[c.ref]!;
        if (!fresh || this.tick - target.lastScoreTick < 10) break;
        target.lastScoreTick = this.tick;
        target.hitTick = this.tick;
        this.targetsHit++;
        this.emit({ type: "target", x: target.x, y: target.y, kind: "lane" });
        if (c.ref === this.laneNext) {
          this.laneNext++;
          this.action(PB_SCORING.laneTarget, target.x, target.y);
          if (this.laneNext >= this.laneTargets.length) {
            this.laneNext = 0;
            this.laneSequences++;
            this.specialLit = true;
            this.action(PB_SCORING.laneSequence, target.x, target.y);
            this.emit({ type: "laneSequence" });
            this.showBanner("SEQUENCE COMPLETE", "Special засвічено — влучте в зірку!", 150, "good");
            this.progress("laneSequence", 1);
          }
        } else {
          this.award(PB_SCORING.rollover, target.x, target.y, false);
        }
        break;
      }
      case "special": {
        const sp = this.special;
        if (!fresh || this.tick - sp.lastScoreTick < 15) break;
        sp.lastScoreTick = this.tick;
        sp.hitTick = this.tick;
        this.targetsHit++;
        this.emit({ type: "target", x: sp.x, y: sp.y, kind: "special" });
        if (this.specialLit) {
          this.specialLit = false;
          this.specialHits++;
          this.action(PB_SCORING.specialLit, sp.x, sp.y);
          this.startFrenzy();
          this.progress("special", 1);
        } else {
          this.action(PB_SCORING.specialUnlit, sp.x, sp.y);
        }
        break;
      }
      default:
        break;
    }
  }

  private bumperContact(bm: PbBumper, id: number, nx: number, ny: number) {
    this.touchingNow.add(id);
    if (this.touching.has(id)) return;
    const info = PB_BUMPERS[bm.type];
    const ready = this.tick - bm.lastScoreTick >= info.cooldownTicks;
    // A bumper still recharging pushes back softly and scores nothing.
    this.kick(nx, ny, ready ? info.kick : info.kick * 0.55);
    bm.hitTick = this.tick;
    const b = this.ball;
    this.emit({ type: "bumper", x: bm.x, y: bm.y, kind: bm.type, scored: ready });
    if (!ready) return;
    bm.lastScoreTick = this.tick;
    this.bumpersHit++;
    this.action(info.points, b.x, b.y);
    this.progress("bumpers", 1);
    if (bm.type === "explosive") {
      this.explosions++;
      this.emit({ type: "explosion", x: bm.x, y: bm.y });
    }
    if (bm.type === "multiplier") {
      this.multiplierHits++;
      if (this.multiplierHits % PB_RULES.multiplierHitsPerStep === 0) this.raiseBonusX();
    }
  }

  // --- rollovers & ramps ----------------------------------------------------------------------------

  private checkRollovers() {
    const b = this.ball;
    for (const r of this.rollovers) {
      const inside = len(b.x - r.x, b.y - r.y) < 14;
      if (inside && !r.inside) {
        r.hitTick = this.tick;
        this.emit({ type: "rollover", x: r.x, y: r.y });
        if (r.kind === "inlane") this.award(PB_SCORING.inlane, r.x, r.y, false);
        else if (r.kind === "outlane") this.award(PB_SCORING.outlane, r.x, r.y, false);
        else {
          r.lit = true;
          this.action(PB_SCORING.rollover, r.x, r.y);
          const top = this.rollovers.filter((x) => x.kind === "top");
          if (top.every((x) => x.lit)) {
            for (const x of top) x.lit = false;
            this.rolloverGroups++;
            this.action(PB_SCORING.rolloverGroup, 290, 120);
            this.emit({ type: "rolloverGroup" });
            this.showBanner("LANES COMPLETE", "Усі верхні доріжки засвічено", 120, "good");
            this.progress("rollovers", 1);
          }
        }
      }
      r.inside = inside;
    }
  }

  /** Captures the ball when it crosses a ramp mouth heading up the track. */
  private checkRampEntry(ox: number, oy: number) {
    const b = this.ball;
    for (let i = 0; i < this.ramps.length; i++) {
      const path = this.ramps[i]!.def.path;
      const e = path[0]!;
      const d = unit(path[1]!.x - e.x, path[1]!.y - e.y);
      const before = (ox - e.x) * d.x + (oy - e.y) * d.y;
      const after = (b.x - e.x) * d.x + (b.y - e.y) * d.y;
      if (before >= 0 || after < 0) continue;
      const lateral = (b.x - e.x) * -d.y + (b.y - e.y) * d.x;
      if (Math.abs(lateral) > PB_RAMP.mouthWidth / 2) continue;
      const speed = b.vx * d.x + b.vy * d.y;
      if (speed <= 0) continue;
      this.onRamp = { index: i, s: after, speed };
      this.ramps[i]!.hitTick = this.tick;
      this.touching = new Set();
      this.emit({ type: "rampEnter", side: this.ramps[i]!.def.side });
      return;
    }
  }

  /** The ball rolls along the track: gravity along the slope, a little friction. */
  private stepRamp() {
    const r = this.onRamp!;
    const ramp = this.ramps[r.index]!;
    const path = ramp.def.path;
    let i = 0;
    while (i < path.length - 2 && ramp.cum[i + 1]! < r.s) i++;
    const dir = unit(path[i + 1]!.x - path[i]!.x, path[i + 1]!.y - path[i]!.y);
    const accel = PB_PHYSICS.gravity * dir.y - (r.speed >= 0 ? PB_RAMP.friction : -PB_RAMP.friction);
    r.speed = clamp(r.speed + accel * PB_DT, -PB_PHYSICS.maxSpeed, PB_PHYSICS.maxSpeed);
    r.s += r.speed * PB_DT;
    const b = this.ball;
    if (r.s >= ramp.total) {
      // Released at the end of the track, rolling on along its last direction.
      const last = unit(path.at(-1)!.x - path.at(-2)!.x, path.at(-1)!.y - path.at(-2)!.y);
      b.x = path.at(-1)!.x;
      b.y = path.at(-1)!.y;
      b.vx = last.x * r.speed;
      b.vy = last.y * r.speed;
      this.onRamp = null;
      this.completeRamp(ramp);
      return;
    }
    if (r.s <= 0) {
      // Not enough speed: it rolled back out of the mouth.
      const d = unit(path[1]!.x - path[0]!.x, path[1]!.y - path[0]!.y);
      b.x = path[0]!.x - d.x * 2;
      b.y = path[0]!.y - d.y * 2;
      b.vx = d.x * r.speed;
      b.vy = d.y * r.speed;
      this.onRamp = null;
      this.emit({ type: "rampFail", side: ramp.def.side });
      return;
    }
    const p = this.rampPoint(r.index, r.s);
    b.x = p.x;
    b.y = p.y;
    b.vx = dir.x * r.speed;
    b.vy = dir.y * r.speed;
  }

  private completeRamp(ramp: PbRampState) {
    const repeat = this.tick - this.lastRampTick <= PB_RULES.rampRepeatTicks;
    this.lastRampTick = this.tick;
    this.rampsCompleted++;
    ramp.hitTick = this.tick;
    const end = ramp.def.path.at(-1)!;
    this.action(repeat ? PB_SCORING.rampRepeat : PB_SCORING.ramp, end.x, end.y - 30);
    this.emit({ type: "rampComplete", side: ramp.def.side, repeat });
    this.showBanner(repeat ? "RAMP COMBO!" : "RAMP BONUS", ramp.def.name, 110, "good");
    this.progress("ramps", 1);
  }

  // --- scoring, combo, missions ---------------------------------------------------------------------

  /** A successful action: extends the combo chain, then scores with the multiplier. */
  private action(base: number, x: number, y: number) {
    if (this.tick - this.lastActionTick > PB_COMBO.windowTicks) this.chain = 0;
    this.chain++;
    this.lastActionTick = this.tick;
    this.maxComboChain = Math.max(this.maxComboChain, this.chain);
    const mult = pbComboMultiplier(this.chain);
    if (mult > this.lastComboShown) {
      this.emit({ type: "combo", multiplier: mult, label: PB_COMBO.tiers.find((t) => t.multiplier === mult)?.label ?? "" });
      this.hudVersion++;
    }
    if (this.chain === PB_COMBO.megaActions) this.emit({ type: "combo", multiplier: mult, label: PB_COMBO.megaLabel });
    this.lastComboShown = mult;
    this.award(base, x, y, true);
    if (mult > this.maxCombo) {
      // A new combo record of this game.
      this.maxCombo = mult;
      this.emit({ type: "comboRecord", multiplier: mult });
      this.award(PB_SCORING.comboRecord, x, y - 24, false);
    }
    this.progress("combo", 0);
  }

  /** Adds points (× the active multiplier). */
  private award(base: number, x: number, y: number, withCombo: boolean) {
    const mult = (withCombo ? this.combo : 1) * this.bonusX * (this.frenzyTicks > 0 ? 2 : 1);
    const pts = base * mult;
    this.score += pts;
    this.hudVersion++;
    if (pts >= 100) this.emit({ type: "points", x, y, value: pts });
    while (this.nextExtraThreshold < PB_EXTRA_BALL.scoreThresholds.length && this.score >= PB_EXTRA_BALL.scoreThresholds[this.nextExtraThreshold]!) {
      this.nextExtraThreshold++;
      this.awardExtraBall("score");
    }
  }

  private raiseBonusX() {
    if (this.bonusX >= PB_RULES.maxBonusX) return;
    this.bonusX++;
    this.maxBonusX = Math.max(this.maxBonusX, this.bonusX);
    this.emit({ type: "bonusX", value: this.bonusX });
    this.showBanner(`BONUS ×${this.bonusX}`, "Множник очок до втрати кульки", 110, "great");
    this.progress("bonusX", 0);
  }

  private startFrenzy() {
    this.frenzyTicks = PB_RULES.frenzyTicks;
    this.emit({ type: "frenzy" });
    this.showBanner("FRENZY!", "Подвійні очки 20 секунд", 130, "great");
  }

  private awardExtraBall(reason: ExtraReason) {
    if (this.unlimitedBalls || this.extraBalls >= PB_EXTRA_BALL.maxPerGame) return;
    if (this.balls >= PB_EXTRA_BALL.maxReserve + 1) return;
    this.extraBalls++;
    this.balls++;
    this.emit({ type: "extraBall" });
    this.showBanner("EXTRA BALL!", reason === "score" ? "За рахунок" : "Нагорода за місію", 150, "great");
  }

  /**
   * Mission progress: counted kinds add `amount`; "reach" kinds (combo, bonusX) read the
   * current value. Completes the mission when the goal is met.
   */
  private progress(kind: PbMissionKind, amount: number) {
    if (this.over || this.mission.kind !== kind) return;
    if (kind === "combo") this.missionProgress = Math.max(this.missionProgress, this.combo);
    else if (kind === "bonusX") this.missionProgress = Math.max(this.missionProgress, this.bonusX);
    else this.missionProgress += amount;
    this.hudVersion++;
    if (this.missionProgress >= this.missionTarget) this.completeMission();
  }

  private completeMission() {
    const def = this.mission;
    this.missionsCompleted++;
    this.emit({ type: "missionComplete", title: def.title });
    this.showBanner("MISSION COMPLETE", def.title, 170, "great");
    // The next mission starts before the rewards are paid, so a reward (points, Bonus X) can
    // never count towards the mission that was just completed.
    this.missionProgress = 0;
    this.missionIndex++;
    const allDone = this.missionIndex >= this.table.missions.length;
    if (allDone && this.settings.mode === "mission") {
      this.missionIndex = this.table.missions.length - 1;
      this.missionProgress = this.missionTarget;
      this.award(PB_SCORING.mission, 280, 500, true);
      this.score += PB_SCORING.missionVictoryBall * Math.max(1, this.balls);
      this.victory = true;
      this.end("missions");
      return;
    }
    if (allDone) {
      this.missionIndex = 0;
      this.missionCycle++;
      this.emit({ type: "cycle", level: this.missionCycle });
    }
    const timeBonus = PB_MODES[this.settings.mode].missionTimeBonusMs;
    if (timeBonus) {
      this.bonusTimeMs += timeBonus;
      this.emit({ type: "timeBonus", ms: timeBonus });
    }
    this.emit({ type: "missionStart", title: this.mission.title });
    this.action(PB_SCORING.mission, 280, 500);
    switch (def.reward) {
      case "extraBall": this.awardExtraBall("mission"); break;
      case "bonusX": this.raiseBonusX(); break;
      case "frenzy": this.startFrenzy(); break;
      default: break;
    }
  }

  // --- ball life cycle ------------------------------------------------------------------------------

  private launch(power: number) {
    const b = this.ball;
    const P = PB_PLUNGER;
    b.x = P.x;
    b.y = P.restY;
    const jitter = 1 + (this.rng() * 2 - 1) * P.speedJitter;
    b.vx = (this.rng() * 2 - 1) * P.sideJitter;
    b.vy = -(P.minSpeed + (P.maxSpeed - P.minSpeed) * power) * jitter;
    this.phase = "playing";
    this.lastLaunchPower = power;
    if (this.ballSaveArmed) {
      this.ballSaveTicks = PB_RULES.ballSaveTicks;
      this.ballSaveArmed = false;
    }
    this.stuckX = b.x;
    this.stuckY = b.y;
    this.stuckTick = this.tick;
    this.banner = null;
    this.emit({ type: "launch", power });
  }

  /** A ball that rolled back down the shooter lane rests on the plunger again. */
  private checkHold() {
    const b = this.ball;
    if (b.x > 541 && b.y >= PB_PLUNGER.restY - 6 && len(b.vx, b.vy) < 60) this.holdInLane();
  }

  private holdInLane() {
    const b = this.ball;
    b.x = PB_PLUNGER.x;
    b.y = PB_PLUNGER.restY;
    b.vx = 0;
    b.vy = 0;
    this.phase = "ready";
    this.hudVersion++;
  }

  private drain() {
    const b = this.ball;
    if (this.ballSaveTicks > 0) {
      this.ballSaveTicks = 0;
      this.ballSaves++;
      this.emit({ type: "ballSave" });
      this.showBanner("BALL SAVED", "Кулька повертається в пускач", 120, "good");
      this.holdInLane();
      return;
    }
    this.ballsLost++;
    this.survivorScore ??= this.score;
    b.vx = 0;
    b.vy = 0;
    this.onRamp = null;
    this.bonusX = 1;
    this.multiplierHits = 0;
    this.chain = 0;
    this.lastComboShown = 1;
    this.emit({ type: "ballLost" });
    if (!this.unlimitedBalls) {
      this.balls--;
      if (this.balls <= 0) {
        this.balls = 0;
        this.end("balls");
        return;
      }
    }
    this.phase = "ballLost";
    this.ballLostTicks = this.unlimitedBalls ? 60 : PB_RULES.ballLostTicks;
    this.showBanner("BALL LOST", this.unlimitedBalls ? "Нова кулька вже в пускачі" : `Залишилось кульок: ${this.balls}`, 120, "bad");
  }

  /** The next ball waits on the plunger. */
  private serve() {
    const b = this.ball;
    b.x = PB_PLUNGER.x;
    b.y = PB_PLUNGER.restY;
    b.px = b.x;
    b.py = b.y;
    b.vx = 0;
    b.vy = 0;
    this.phase = "ready";
    this.ballSaveArmed = true;
    this.ballsPlayed++;
    this.touching = new Set();
    this.hudVersion++;
  }

  /** A ball that barely moved for a while (not cradled on a flipper) gets a gentle nudge. */
  private checkStuck() {
    const b = this.ball;
    if (this.flipperTouched || len(b.x - this.stuckX, b.y - this.stuckY) > PB_RULES.stuckDistance) {
      this.stuckX = b.x;
      this.stuckY = b.y;
      this.stuckTick = this.tick;
      return;
    }
    if (this.tick - this.stuckTick < PB_RULES.stuckTicks) return;
    b.vx += (this.rng() - 0.5) * 500;
    b.vy -= 300 + this.rng() * 200;
    this.nudges++;
    this.stuckTick = this.tick;
    this.emit({ type: "nudge" });
  }

  private tickTimers() {
    if (this.ballSaveTicks > 0) this.ballSaveTicks--;
    if (this.frenzyTicks > 0) this.frenzyTicks--;
    if (this.phase === "ballLost" && --this.ballLostTicks <= 0) this.serve();
    if (this.dropResetAt >= 0 && this.tick >= this.dropResetAt) {
      // Targets pop back up — except one the ball is resting against (it waits a tick).
      let pending = false;
      for (const d of this.dropTargets) {
        if (!d.down) continue;
        const q = closestOnSegment(this.ball.x, this.ball.y, d.seg.a.x, d.seg.a.y, d.seg.b.x, d.seg.b.y);
        if (this.phase === "playing" && len(this.ball.x - q.x, this.ball.y - q.y) < (d.seg.r ?? 0) + R + 2) pending = true;
        else d.down = false;
      }
      this.dropResetAt = pending ? this.tick + 1 : -1;
    }
    if (this.banner && this.tick >= this.banner.until) { this.banner = null; this.hudVersion++; }
    if (this.tick % 6 === 0 && (this.ballSaveTicks > 0 || this.frenzyTicks > 0 || this.timeLeftMs !== null)) this.hudVersion++;
    if (this.combo === 1 && this.lastComboShown !== 1 && this.tick - this.lastActionTick === PB_COMBO.windowTicks + 1) {
      this.lastComboShown = 1;
      this.hudVersion++;
    }
  }

  private checkEnd() {
    const left = this.timeLeftMs;
    if (left !== null && left <= 0) { this.end("time"); return; }
    if (this.t >= PB_RULES.maxGameMs) this.end("limit");
  }

  private end(reason: PbEndReason) {
    if (this.over) return;
    this.over = true;
    this.endReason = reason;
    this.endedAt = this.t;
    this.survivorScore ??= this.score;
    this.phase = "over";
    this.plungerHeld = false;
    this.hudVersion++;
    this.emit(this.victory ? { type: "victory" } : { type: "gameOver" });
  }

  private showBanner(text: string, sub: string, ticks: number, tone: PbBanner["tone"]) {
    this.banner = { text, sub, until: this.tick + ticks, tone };
    this.hudVersion++;
  }

  private emit(fx: PbFx) {
    if (this.fxOn) this.fxQueue.push(fx);
  }
}

/** Server-side replay: the same engine fed the same inputs (no effects recorded). */
export function replayPinball(settings: PinballSettings, events: readonly PbEvent[], untilMs: number): PinballStats {
  const game = new PinballGame(settings);
  for (const e of events) {
    if (e.t > untilMs) break;
    game.input(e.action, e.t);
  }
  game.advance(untilMs);
  return game.stats();
}
