/**
 * Pinball configuration: physics, scoring, combo, modes, bumper and target types. Everything that
 * is balance lives here (not in the engine), so it can be tuned without touching the simulation.
 * Units: pixels of the 600 × 900 table, seconds, radians.
 */

export const PB_WIDTH = 600;
export const PB_HEIGHT = 900;

/** Game time of one tick (ms): the simulation advances in fixed 1/60 s ticks. */
export const PB_TICK_MS = 50 / 3;
/** Collision sub-steps per tick: a ball never moves more than ~4 px per sub-step. */
export const PB_SUBSTEPS = 10;
export const PB_DT = 1 / 60 / PB_SUBSTEPS;

export const PB_PHYSICS = {
  /** Table slope expressed as downward acceleration (px/s²). */
  gravity: 1150,
  ballRadius: 10,
  /** The ball is the only moving mass; everything it hits is infinitely heavy. */
  ballMass: 1,
  /** Fraction of speed lost to air / rolling per second (very small). */
  airDrag: 0.04,
  /** Hard speed cap (px/s) — keeps sub-steps short and rendering readable. */
  maxSpeed: 2300,
  /** Normal approach speed (px/s) below which a contact is treated as resting (no bounce). */
  restingSpeed: 35,
  /** Collision passes per sub-step (several simultaneous contacts are all resolved). */
  solverIterations: 3,
  /** Surfaces: restitution (normal speed kept) and friction (tangential speed lost per impact). */
  surfaces: {
    wall: { restitution: 0.82, friction: 0.015 },
    post: { restitution: 0.75, friction: 0.02 },
    rubber: { restitution: 0.85, friction: 0.03 },
    flipper: { restitution: 0.42, friction: 0.06 },
    target: { restitution: 0.55, friction: 0.03 },
    plunger: { restitution: 0.2, friction: 0.1 },
  },
} as const;

export type PbSurface = keyof typeof PB_PHYSICS.surfaces;

export const PB_FLIPPER = {
  length: 78,
  /** Capsule radius at the pivot and at the tip (tapered). */
  pivotRadius: 11,
  tipRadius: 6,
  /** Angles measured from the horizontal towards the table centre; positive = down. */
  restAngle: 0.52,
  upAngle: -0.42,
  /** Angular acceleration while pressed / released (rad/s²) and speed limits (rad/s). */
  upAccel: 1000,
  upMaxSpeed: 25,
  downAccel: 520,
  downMaxSpeed: 15,
  /** Small rebound when the flipper hits its stop (fraction of speed). */
  stopBounce: 0.12,
} as const;

export const PB_PLUNGER = {
  /** Ball rest position in the shooter lane. */
  x: 560,
  restY: 859,
  /** Plunger tip surface at rest (y) and its travel when fully pulled. */
  tipY: 870,
  travel: 34,
  /** Launch speed (px/s) at zero and at full power. */
  minSpeed: 900,
  maxSpeed: 2150,
  /** Ticks of holding to reach full power. */
  fullPowerTicks: 60,
  /**
   * A real spring never fires exactly the same twice: the launch speed varies by up to ±this
   * fraction and gets a tiny sideways component, both from the session's seed. Pinball is
   * chaotic, so every server-issued seed plays a different game — an input log recorded in one
   * session can't be replayed in another.
   */
  speedJitter: 0.02,
  sideJitter: 12,
} as const;

export const PB_RULES = {
  /** A ball below this line is lost. */
  drainY: PB_HEIGHT + 24,
  /** Seconds of "Ball Save" after each launch (a drain then returns the ball). */
  ballSaveTicks: 6 * 60,
  /** The "ball lost" pause before the next ball is served (ticks, unless the player continues). */
  ballLostTicks: 4 * 60,
  /** A ball that barely moves this long (not cradled on a flipper) gets a gentle nudge. */
  stuckTicks: 3 * 60,
  stuckDistance: 4,
  /** Hard limit of one game (keeps the server replay bounded). */
  maxGameMs: 60 * 60_000,
  /** Drop targets pop back up this long after the whole bank went down. */
  dropResetTicks: 2 * 60,
  /** Frenzy (special target): double scoring for this long. */
  frenzyTicks: 20 * 60,
  /** A ramp completed within this window after the previous one is a repeat (more points). */
  rampRepeatTicks: 10 * 60,
  /** Bonus X from the multiplier bumper / missions is capped. */
  maxBonusX: 3,
  /** Multiplier-bumper hits needed per Bonus X step. */
  multiplierHitsPerStep: 4,
} as const;

/** Extra balls: by score thresholds and mission rewards, never unlimited. */
export const PB_EXTRA_BALL = {
  scoreThresholds: [60_000, 180_000, 450_000] as readonly number[],
  /** Extra balls one game can award at most. */
  maxPerGame: 3,
  /** Balls that can wait in reserve at most. */
  maxReserve: 5,
} as const;

/** Points per event, before the active multiplier. */
export const PB_SCORING = {
  standardBumper: 100,
  superBumper: 250,
  multiplierBumper: 200,
  explosiveBumper: 500,
  movingBumper: 300,
  slingshot: 10,
  standupTarget: 100,
  dropTarget: 150,
  targetGroup: 1000,
  laneTarget: 200,
  laneSequence: 1500,
  specialLit: 750,
  specialUnlit: 100,
  rollover: 50,
  inlane: 100,
  outlane: 250,
  rolloverGroup: 1000,
  ramp: 500,
  rampRepeat: 750,
  mission: 2000,
  comboRecord: 1000,
  /** Mission mode: per ball left when every mission is done. */
  missionVictoryBall: 5000,
} as const;

/** Combo: consecutive scoring actions without a pause longer than the window. */
export const PB_COMBO = {
  windowTicks: 3 * 60,
  /** Actions in a row → multiplier. */
  tiers: [
    { actions: 3, multiplier: 2, label: "NICE!" },
    { actions: 5, multiplier: 3, label: "GREAT!" },
    { actions: 8, multiplier: 4, label: "SUPER!" },
    { actions: 12, multiplier: 5, label: "AWESOME!" },
  ] as readonly { actions: number; multiplier: number; label: string }[],
  /** A chain this long earns the "MEGA COMBO!" call-out (multiplier stays ×5). */
  megaActions: 20,
  megaLabel: "MEGA COMBO!",
} as const;

export const pbComboMultiplier = (chain: number): number => {
  let m = 1;
  for (const tier of PB_COMBO.tiers) if (chain >= tier.actions) m = tier.multiplier;
  return m;
};

// --- Bumpers & targets ---------------------------------------------------------------------------

export const PB_BUMPER_TYPES = ["standard", "super", "multiplier", "explosive", "moving"] as const;
export type PbBumperType = (typeof PB_BUMPER_TYPES)[number];

export interface PbBumperInfo {
  title: string;
  description: string;
  radius: number;
  /** Minimum outgoing normal speed after a hit (px/s). */
  kick: number;
  points: number;
  /** Ticks after a scoring hit before the bumper scores (and kicks at full force) again. */
  cooldownTicks: number;
  /** Visual effect / sound family (the renderer and the AudioManager pick from these). */
  effect: "flash" | "bigFlash" | "ring" | "explosion" | "pulse";
  sound: "bumper" | "superBumper" | "multiplier" | "explosion" | "movingBumper";
  color: string;
}

export const PB_BUMPERS: Record<PbBumperType, PbBumperInfo> = {
  standard: {
    title: "Standard Bumper", description: "Відкидає кульку, 100 очок", radius: 24, kick: 640, points: PB_SCORING.standardBumper,
    cooldownTicks: 6, effect: "flash", sound: "bumper", color: "#38bdf8",
  },
  super: {
    title: "Super Bumper", description: "Сильніший імпульс, 250 очок", radius: 26, kick: 900, points: PB_SCORING.superBumper,
    cooldownTicks: 8, effect: "bigFlash", sound: "superBumper", color: "#f472b6",
  },
  multiplier: {
    title: "Multiplier Bumper", description: `Кожні ${PB_RULES.multiplierHitsPerStep} удари — Bonus ×+1, 200 очок`, radius: 21, kick: 600,
    points: PB_SCORING.multiplierBumper, cooldownTicks: 10, effect: "ring", sound: "multiplier", color: "#facc15",
  },
  explosive: {
    title: "Explosive Bumper", description: "Вибух і потужний імпульс, 500 очок (перезарядка 1,5 с)", radius: 20, kick: 1150,
    points: PB_SCORING.explosiveBumper, cooldownTicks: 90, effect: "explosion", sound: "explosion", color: "#fb923c",
  },
  moving: {
    title: "Moving Bumper", description: "Рухається в межах зони, 300 очок", radius: 18, kick: 700, points: PB_SCORING.movingBumper,
    cooldownTicks: 8, effect: "pulse", sound: "movingBumper", color: "#a78bfa",
  },
};

export const PB_SLINGSHOT = {
  /** Outgoing normal speed at the middle of the rubber; the ends kick weaker. */
  kick: 760,
  edgeFactor: 0.72,
  /** Tangential bias by contact point (−…+ along the rubber). */
  aimBias: 0.18,
  cooldownTicks: 6,
} as const;

/** Ramps: the ball rolls along the track with gravity and a little friction. */
export const PB_RAMP = {
  /** Uphill/downhill acceleration along the track = gravity × slope (px/s²). */
  friction: 160,
  /** Entry mouth width. */
  mouthWidth: 46,
  mouthDepth: 30,
} as const;

// --- Modes ------------------------------------------------------------------------------------------

export const PB_MODE_CODES = ["classic", "timeAttack", "mission"] as const;
export type PbMode = (typeof PB_MODE_CODES)[number];

export interface PbModeInfo {
  title: string;
  description: string;
  balls: number;
  /** Time Attack: game length (ms) and time added per completed mission. */
  timeLimitMs?: number;
  missionTimeBonusMs?: number;
}

export const PB_MODES: Record<PbMode, PbModeInfo> = {
  classic: {
    title: "Classic", balls: 3,
    description: "Три кульки, місії по колу зі зростаючими цілями — наберіть максимум очок.",
  },
  timeAttack: {
    title: "Time Attack", balls: 0, timeLimitMs: 150_000, missionTimeBonusMs: 15_000,
    description: "2,5 хвилини, кульки не закінчуються; кожна місія додає 15 с.",
  },
  mission: {
    title: "Mission Mode", balls: 3,
    description: "Виконайте всі місії столу по черзі трьома кульками — перемога та бонус за кульки.",
  },
};
