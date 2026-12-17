/**
 * DotHunter (game code `dot-hunter`) balance tables. Everything tunable — board geometry, speeds,
 * ghost personalities, scatter/chase schedule, difficulties, bonus items and scoring — lives
 * here, apart from the simulation (`engine.ts`), the maze layouts (`mazes.ts`) and the level table
 * (`levels.ts`).
 *
 * Determinism: positions and speeds are integers ("units", 1 tile = `DH_TILE` units) and every
 * timer counts whole ticks, so the browser and the server replay produce identical games.
 */

// --- Board & clock -------------------------------------------------------------------------

export const DH_COLS = 28;
export const DH_ROWS = 31;
/** The simulation runs at exactly 60 ticks per second of game time. */
export const DH_TICKS_PER_SECOND = 60;
/** Sub-tile resolution: positions are integers in these units (tile centre = TILE / 2). */
export const DH_TILE = 1200;
/** 100 % speed in units per tick (= 8 tiles per second). */
export const DH_SPEED_100 = 160;
/** Ghost targets are re-evaluated every this many ticks (staggered per ghost), not every frame. */
export const DH_AI_INTERVAL_TICKS = 6;
/** DotHunter and a ghost touch when their centres are closer than this (Manhattan, units). */
export const DH_COLLISION_DISTANCE = 600;

export const msToTicks = (ms: number): number => Math.round((ms * DH_TICKS_PER_SECOND) / 1000);

// --- Fixed maze anatomy (shared by every layout) ---------------------------------------------

/** Tile right above the ghost-house door: ghosts leave / re-enter the house through it. */
export const DH_HOUSE_EXIT = { col: 13, row: 11 } as const;
/** Ghost positions inside the house (units; the house is centred between columns 13 and 14). */
export const DH_HOUSE_Y = 14 * DH_TILE + DH_TILE / 2;
export const DH_HOUSE_SLOTS_X = [14 * DH_TILE, 14 * DH_TILE, 12 * DH_TILE, 16 * DH_TILE] as const;

// --- Speeds (percent of DH_SPEED_100) -----------------------------------------------------------

export const DH_SPEEDS = {
  frightened: 55,
  tunnel: 50,
  eyes: 200,
  house: 45,
  /** Blinky ("Blaze") speeds up when few dots are left ("Cruise" mode). */
  elroy1: 105,
  elroy2: 110,
} as const;

export const dhSpeedUnits = (percent: number): number => Math.max(1, Math.round((DH_SPEED_100 * percent) / 100));

// --- Ghosts ----------------------------------------------------------------------------------

export const DH_GHOST_IDS = ["blaze", "vexa", "jinx", "drift"] as const;
export type DhGhostId = (typeof DH_GHOST_IDS)[number];

export type DhPersonality = "chaser" | "ambusher" | "flanker" | "wanderer";

export interface DhGhostInfo {
  id: DhGhostId;
  name: string;
  personality: DhPersonality;
  role: string;
  description: string;
  color: string;
  /** Scatter-mode home corner (clamped into the board and snapped to the nearest corridor). */
  corner: { col: number; row: number };
  /** Released from the house after this many dots (since the level / life started)… */
  releaseDots: number;
  /** …or after this long without being released. */
  releaseMs: number;
}

export const DH_GHOSTS: readonly DhGhostInfo[] = [
  {
    id: "blaze", name: "Blaze", personality: "chaser", role: "Direct Chaser", color: "#ff3b5c",
    description: "Переслідує гравця найкоротшим шляхом і прискорюється, коли точок лишається мало",
    corner: { col: 26, row: 0 }, releaseDots: 0, releaseMs: 0,
  },
  {
    id: "vexa", name: "Vexa", personality: "ambusher", role: "Ambusher", color: "#d66bff",
    description: "Цілиться на кілька клітинок попереду гравця й заганяє в пастку",
    corner: { col: 1, row: 0 }, releaseDots: 0, releaseMs: 1000,
  },
  {
    id: "jinx", name: "Jinx", personality: "flanker", role: "Flanker", color: "#22d3ee",
    description: "Бере за орієнтир Blaze та напрямок гравця — заходить з флангу",
    corner: { col: 27, row: 30 }, releaseDots: 30, releaseMs: 6000,
  },
  {
    id: "drift", name: "Drift", personality: "wanderer", role: "Wanderer", color: "#ffa62b",
    description: "Здалеку переслідує, зблизька відступає у свій кут — непередбачуваний",
    corner: { col: 0, row: 30 }, releaseDots: 60, releaseMs: 11_000,
  },
];

// --- Difficulties ----------------------------------------------------------------------------

export const DH_MIN_DIFFICULTY = 1;
export const DH_MAX_DIFFICULTY = 3;

export interface DhDifficulty {
  level: number;
  code: "easy" | "normal" | "hard";
  name: string;
  description: string;
  lives: number;
  /** Multiplies the level's ghost speed. */
  ghostSpeed: number;
  /** Multiplies the level's frightened duration. */
  frightened: number;
  /** Scatter / chase phases in seconds: [scatter, chase, scatter, chase, …]; the last chase is endless. */
  schedule: readonly number[];
  /** How many tiles ahead of the player the Ambusher aims. */
  ambushAhead: number;
  /** The Wanderer retreats when closer than this many tiles (path distance). */
  wandererRadius: number;
  /** Chance that a ghost takes a random turn at a junction (fewer = more aggressive). */
  mistakeChance: number;
  /** Chance that a frightened ghost panics into a random corridor instead of fleeing smartly. */
  panicChance: number;
  /** "Ready!" countdown after a lost life or before the next level. */
  readyMs: number;
  /** Protection after a lost life. */
  invulnerableMs: number;
  /** How long a bonus item stays in the maze. */
  bonusMs: number;
  /** Multiplies the ghost-house release timers / dot limits. */
  release: number;
  /** Blaze's Cruise speed-up is active from this level on (0 = never). */
  elroyFromLevel: number;
}

export const DH_DIFFICULTIES: readonly DhDifficulty[] = [
  {
    level: 1, code: "easy", name: "Easy",
    description: "Повільніші привиди, довший frightened mode, більше часу на реакцію, 3 життя",
    lives: 3, ghostSpeed: 0.9, frightened: 1.5, schedule: [9, 15, 9, 15, 7, 20, 7],
    ambushAhead: 2, wandererRadius: 10, mistakeChance: 0.14, panicChance: 0.45,
    readyMs: 2500, invulnerableMs: 3000, bonusMs: 12_000, release: 1.5, elroyFromLevel: 0,
  },
  {
    level: 2, code: "normal", name: "Normal",
    description: "Стандартна швидкість, збалансований AI, 3 життя",
    lives: 3, ghostSpeed: 1, frightened: 1, schedule: [7, 20, 7, 20, 5, 20, 5],
    ambushAhead: 4, wandererRadius: 8, mistakeChance: 0.04, panicChance: 0.3,
    readyMs: 2000, invulnerableMs: 2000, bonusMs: 10_000, release: 1, elroyFromLevel: 3,
  },
  {
    level: 3, code: "hard", name: "Hard",
    description: "Швидкі агресивні привиди, короткий frightened mode, 2 життя",
    lives: 2, ghostSpeed: 1.08, frightened: 0.6, schedule: [5, 20, 5, 25, 3, 25, 1],
    ambushAhead: 4, wandererRadius: 6, mistakeChance: 0, panicChance: 0.15,
    readyMs: 1500, invulnerableMs: 1500, bonusMs: 8000, release: 0.7, elroyFromLevel: 1,
  },
];

export const dhDifficulty = (level: number): DhDifficulty =>
  DH_DIFFICULTIES[Math.min(DH_MAX_DIFFICULTY, Math.max(DH_MIN_DIFFICULTY, Math.trunc(level))) - 1]!;

export const DH_MAX_LIVES = 5;

/** Cruise speed-up thresholds (dots left in the level). */
export const DH_ELROY = { dots1: 24, dots2: 12 } as const;

// --- Modes -----------------------------------------------------------------------------------

export const DH_MODES = {
  classic: { title: "Classic", description: "10 рівнів, далі — нескінченне продовження зі зростанням складності" },
} as const;
export type DhMode = keyof typeof DH_MODES;
export const DH_MODE_CODES = Object.keys(DH_MODES) as DhMode[];

// --- Bonus items -----------------------------------------------------------------------------

export const DH_BONUS_KINDS = ["cherry", "strawberry", "orange", "apple", "melon", "star", "bell", "key"] as const;
export type DhBonusKind = (typeof DH_BONUS_KINDS)[number];

export interface DhBonusInfo {
  title: string;
  points: number;
  color: string;
}

export const DH_BONUS_INFO: Record<DhBonusKind, DhBonusInfo> = {
  cherry: { title: "Cherry", points: 100, color: "#ef4444" },
  strawberry: { title: "Strawberry", points: 300, color: "#f43f5e" },
  orange: { title: "Orange", points: 500, color: "#fb923c" },
  apple: { title: "Apple", points: 700, color: "#84cc16" },
  melon: { title: "Melon", points: 1000, color: "#22c55e" },
  star: { title: "Star", points: 2000, color: "#facc15" },
  bell: { title: "Bell", points: 3000, color: "#fde047" },
  key: { title: "Key", points: 5000, color: "#38bdf8" },
};

// --- Timing & scoring ------------------------------------------------------------------------

export const DH_TIMING = {
  /** Death animation before the life is taken. */
  dyingMs: 1600,
  /** Short freeze showing the points after a ghost is eaten. */
  eatFreezeMs: 450,
  /** An eaten ghost rests in the house this long before leaving again. */
  respawnMs: 900,
  /** The frightened ghosts flash during the last part of the effect (renderer only). */
  frightWarningMs: 2000,
} as const;

export const DH_SCORING = {
  dot: 10,
  pellet: 50,
  /** Ghosts eaten during one power pellet: 200, 400, 800, 1600. */
  ghostChain: [200, 400, 800, 1600] as readonly number[],
  /** Level complete: base + per level number. */
  levelClearBase: 500,
  levelClearPerLevel: 100,
  /** Level complete without losing a life. */
  perfectLevel: 1000,
  /** Every bonus item of the level collected. */
  allBonuses: 1000,
  /** One extra life at this score (once per game). */
  extraLifeAt: 10_000,
} as const;

export const dhGhostPoints = (chainIndex: number): number =>
  DH_SCORING.ghostChain[Math.min(chainIndex, DH_SCORING.ghostChain.length - 1)]!;
