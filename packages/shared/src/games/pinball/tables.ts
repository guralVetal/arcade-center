/**
 * Pinball tables. Every table shares the cabinet (outer walls, shooter lane, flippers,
 * slingshots, in/outlanes, top lanes and the two ramps — `PB_BASE`) and defines its own
 * playfield: bumpers, targets, posts, missions, colours and music. Adding a table = adding an
 * entry to `PB_TABLES` (geometry is validated by the engine tests: every round object leaves
 * room for the ball).
 */
import type { PbBumperType, PbSurface } from "./config.js";
import { PB_HEIGHT } from "./config.js";
import { dcos, dsin, PI, type Vec } from "./math.js";

export interface PbSegmentDef {
  a: Vec;
  b: Vec;
  /** Capsule radius (0 = thin wall). */
  r?: number;
  surface?: PbSurface;
  /** One-way gate: solid only for a ball on the side of this normal. */
  solidNormal?: Vec;
}

export interface PbBumperDef {
  type: PbBumperType;
  x: number;
  y: number;
  /** Moving bumpers: travel (± px) along x / y and speed (px/s). */
  move?: { dx: number; dy: number; speed: number };
}

export interface PbPostDef {
  x: number;
  y: number;
  r: number;
}

export interface PbRolloverDef {
  x: number;
  y: number;
  kind: "top" | "inlane" | "outlane";
}

export interface PbRampDef {
  side: "left" | "right";
  name: string;
  /** Track centre line: path[0] is the mouth, the last point is where the ball is released. */
  path: Vec[];
}

export type PbMusicStyle = "synthwave" | "space" | "western" | "cyber" | "island";

export interface PbTheme {
  /** Playfield gradient. */
  bg: string;
  bg2: string;
  wall: string;
  accent: string;
  accent2: string;
  /** Ramp tracks. */
  ramp: string;
  flipper: string;
  music: PbMusicStyle;
  emoji: string;
}

export interface PbTableDef {
  /** 1-based; stored as the result's `difficulty` so records / leaderboards are per table. */
  id: number;
  code: string;
  name: string;
  description: string;
  /** Arcade player level needed to play this table (never a paid unlock). */
  unlockLevel: number;
  theme: PbTheme;
  bumpers: PbBumperDef[];
  /** Drop-target bank (one group): each target is a short capsule. */
  dropTargets: PbSegmentDef[];
  /** Standup targets (one group). */
  standups: PbSegmentDef[];
  /** Lane targets A → B → C, hit in order (round targets). */
  laneTargets: Vec[];
  /** Special target (star): lit by the lane sequence, starts Frenzy. */
  special: Vec;
  posts: PbPostDef[];
  /** Mission codes (see `PB_MISSIONS`) in play order. */
  missions: string[];
}

// --- Shared cabinet ---------------------------------------------------------------------------

/** Mirror across the playfield centre (x = 280; field spans 20…540). */
const mx = (x: number) => 560 - x;
const P = (x: number, y: number): Vec => ({ x, y });
const seg = (ax: number, ay: number, bx: number, by: number, extra: Partial<PbSegmentDef> = {}): PbSegmentDef => ({
  a: P(ax, ay), b: P(bx, by), ...extra,
});
const mirrorSeg = (s: PbSegmentDef): PbSegmentDef => ({
  ...s, a: P(mx(s.b.x), s.b.y), b: P(mx(s.a.x), s.a.y),
  ...(s.solidNormal ? { solidNormal: P(-s.solidNormal.x, s.solidNormal.y) } : {}),
});

/** Top arc: centre (300, 300), radius 280, from the left wall over the top to the right wall. */
const ARC_SEGMENTS = 28;
const arc: PbSegmentDef[] = Array.from({ length: ARC_SEGMENTS }, (_, i) => {
  const a0 = PI + (PI * i) / ARC_SEGMENTS;
  const a1 = PI + (PI * (i + 1)) / ARC_SEGMENTS;
  return seg(300 + 280 * dcos(a0), 300 + 280 * dsin(a0), 300 + 280 * dcos(a1), 300 + 280 * dsin(a1));
});

/**
 * The flipper guide ends just above the top of the flipper pivot, so a ball rolling down the
 * inlane passes smoothly onto the flipper (no notch between guide and pivot to rest in).
 */
const leftSeparator = [seg(52, 610, 52, 720, { r: 3, surface: "post" }), seg(52, 720, 191, 774, { r: 2 })];
/** Slingshot triangle: A (top), B (bottom outer), C (bottom inner); A→C is the kicking rubber. */
export const PB_SLING_LEFT = { a: P(92, 610), b: P(92, 700), c: P(150, 728) };
export const PB_SLING_RIGHT = { a: P(mx(92), 610), b: P(mx(92), 700), c: P(mx(150), 728) };

export const PB_FLIPPER_PIVOTS = { left: P(195, 790), right: P(mx(195), 790) };

/** Up from the mouth, over the top-left corner and down the side rail into the inlane. */
const leftRampPath: Vec[] = [
  P(165, 455), P(125, 300), P(105, 205), P(82, 158), P(52, 165), P(38, 215), P(38, 500), P(72, 545), P(72, 590),
];

export const PB_BASE = {
  walls: [
    seg(20, 300, 20, PB_HEIGHT),
    ...arc,
    seg(580, 300, 580, PB_HEIGHT),
    // Shooter lane: inner wall and the one-way gate the launched ball passes upwards.
    seg(540, 330, 540, PB_HEIGHT, { r: 1 }),
    seg(540, 330, 580, 330, { solidNormal: P(0, -1), surface: "post" }),
    // Top lane posts.
    ...[215, 265, 315, 365].map((x) => seg(x, 68, x, 112, { r: 3, surface: "post" })),
    // Inlane / outlane separators and flipper guides.
    ...leftSeparator,
    ...leftSeparator.map(mirrorSeg),
    // Slingshot frames (the kicking rubber A→C is separate).
    seg(PB_SLING_LEFT.a.x, PB_SLING_LEFT.a.y, PB_SLING_LEFT.b.x, PB_SLING_LEFT.b.y, { r: 3, surface: "post" }),
    seg(PB_SLING_LEFT.b.x, PB_SLING_LEFT.b.y, PB_SLING_LEFT.c.x, PB_SLING_LEFT.c.y, { r: 3, surface: "post" }),
    seg(PB_SLING_RIGHT.a.x, PB_SLING_RIGHT.a.y, PB_SLING_RIGHT.b.x, PB_SLING_RIGHT.b.y, { r: 3, surface: "post" }),
    seg(PB_SLING_RIGHT.b.x, PB_SLING_RIGHT.b.y, PB_SLING_RIGHT.c.x, PB_SLING_RIGHT.c.y, { r: 3, surface: "post" }),
  ] as PbSegmentDef[],
  rollovers: [
    { x: 240, y: 92, kind: "top" }, { x: 290, y: 92, kind: "top" }, { x: 340, y: 92, kind: "top" },
    { x: 72, y: 662, kind: "inlane" }, { x: mx(72), y: 662, kind: "inlane" },
    { x: 36, y: 662, kind: "outlane" }, { x: mx(36), y: 662, kind: "outlane" },
  ] as PbRolloverDef[],
  ramps: [
    { side: "left", name: "Left Ramp", path: leftRampPath },
    { side: "right", name: "Right Ramp", path: leftRampPath.map((p) => P(mx(p.x), p.y)) },
  ] as PbRampDef[],
  /** Standups mounted on the side walls (shared position, every table uses them). */
  standups: [
    seg(26, 350, 26, 390, { r: 4, surface: "target" }), seg(26, 410, 26, 450, { r: 4, surface: "target" }),
    seg(534, 350, 534, 390, { r: 4, surface: "target" }), seg(534, 410, 534, 450, { r: 4, surface: "target" }),
  ] as PbSegmentDef[],
} as const;

/** A row of drop targets centred on x = 280 at height y. */
const dropRow = (count: number, y: number, width = 24, gap = 5): PbSegmentDef[] => {
  const total = count * width + (count - 1) * gap;
  const left = 280 - total / 2;
  return Array.from({ length: count }, (_, i) => {
    const x0 = left + i * (width + gap);
    return seg(x0 + 4, y, x0 + width - 4, y, { r: 4, surface: "target" });
  });
};

const LANE_TARGETS = (y: number, centreY = 428): Vec[] => [P(92, y), P(mx(92), y), P(280, centreY)];
const SPECIAL = P(280, 150);

export const PB_TABLES: readonly PbTableDef[] = [
  {
    id: 1, code: "neon-city", name: "Neon City", unlockLevel: 1,
    description: "Нічне неонове місто: класичний трикутник бамперів, рухомий бампер і банк із трьох мішеней.",
    theme: {
      bg: "#0b1026", bg2: "#1e1b4b", wall: "#22d3ee", accent: "#f472b6", accent2: "#a78bfa", ramp: "#22d3ee",
      flipper: "#f0abfc", music: "synthwave", emoji: "🌃",
    },
    bumpers: [
      { type: "standard", x: 225, y: 210 }, { type: "standard", x: 335, y: 210 }, { type: "super", x: 280, y: 280 },
      { type: "multiplier", x: 430, y: 165 }, { type: "explosive", x: 130, y: 172 },
      { type: "moving", x: 280, y: 368, move: { dx: 70, dy: 0, speed: 55 } },
    ],
    dropTargets: dropRow(3, 472),
    standups: [...PB_BASE.standups],
    laneTargets: LANE_TARGETS(262),
    special: SPECIAL,
    posts: [],
    missions: ["bumper", "ramp", "target", "multiplier", "combo", "lanes"],
  },
  {
    id: 2, code: "space-adventure", name: "Space Adventure", unlockLevel: 3,
    description: "Космічна станція: орбітальний бампер рухається вертикально, банк із чотирьох мішеней.",
    theme: {
      bg: "#020617", bg2: "#172554", wall: "#60a5fa", accent: "#facc15", accent2: "#34d399", ramp: "#93c5fd",
      flipper: "#bfdbfe", music: "space", emoji: "🚀",
    },
    bumpers: [
      { type: "standard", x: 210, y: 205 }, { type: "standard", x: 350, y: 205 }, { type: "explosive", x: 280, y: 222 },
      { type: "super", x: 280, y: 310 }, { type: "multiplier", x: 122, y: 182 },
      { type: "moving", x: 432, y: 200, move: { dx: 0, dy: 50, speed: 45 } },
    ],
    dropTargets: dropRow(4, 472),
    standups: [...PB_BASE.standups],
    laneTargets: LANE_TARGETS(312),
    special: SPECIAL,
    posts: [],
    missions: ["ramp", "bumper", "sequence", "multiplier", "target", "special"],
  },
  {
    id: 3, code: "wild-west", name: "Wild West", unlockLevel: 5,
    description: "Салун Дикого Заходу: два гумові стовпчики, вибуховий бампер-динаміт і довгі рампи.",
    theme: {
      bg: "#1c0f06", bg2: "#451a03", wall: "#f59e0b", accent: "#ef4444", accent2: "#fde68a", ramp: "#fbbf24",
      flipper: "#fed7aa", music: "western", emoji: "🤠",
    },
    bumpers: [
      { type: "standard", x: 200, y: 232 }, { type: "standard", x: 360, y: 232 }, { type: "explosive", x: 280, y: 216 },
      { type: "super", x: 280, y: 312 }, { type: "multiplier", x: 122, y: 188 },
      { type: "moving", x: 432, y: 196, move: { dx: 0, dy: 46, speed: 50 } },
    ],
    dropTargets: dropRow(3, 472),
    standups: [...PB_BASE.standups],
    laneTargets: LANE_TARGETS(318),
    special: SPECIAL,
    posts: [{ x: 196, y: 390, r: 8 }, { x: mx(196), y: 390, r: 8 }],
    missions: ["target", "sling", "ramp", "combo", "special", "bumper"],
  },
  {
    id: 4, code: "cyber-arena", name: "Cyber Arena", unlockLevel: 8,
    description: "Футуристична арена: два супер-бампери, банк із п'яти мішеней і рухома платформа.",
    theme: {
      bg: "#030712", bg2: "#064e3b", wall: "#4ade80", accent: "#22d3ee", accent2: "#e879f9", ramp: "#86efac",
      flipper: "#bbf7d0", music: "cyber", emoji: "🤖",
    },
    bumpers: [
      { type: "standard", x: 180, y: 222 }, { type: "standard", x: 380, y: 222 }, { type: "explosive", x: 280, y: 222 },
      { type: "super", x: 230, y: 302 }, { type: "super", x: 330, y: 302 }, { type: "multiplier", x: 440, y: 160 },
      { type: "moving", x: 280, y: 382, move: { dx: 78, dy: 0, speed: 70 } },
    ],
    dropTargets: dropRow(5, 474, 22, 4),
    standups: [...PB_BASE.standups],
    laneTargets: LANE_TARGETS(322, 434),
    special: SPECIAL,
    posts: [],
    missions: ["combo", "target", "ramp", "sequence", "multiplier", "bumper", "special"],
  },
  {
    id: 5, code: "treasure-island", name: "Treasure Island", unlockLevel: 12,
    description: "Острів скарбів: розкидані бампери-скелі, піратський вибух і повний набір місій.",
    theme: {
      bg: "#042f2e", bg2: "#134e4a", wall: "#2dd4bf", accent: "#fbbf24", accent2: "#fb7185", ramp: "#5eead4",
      flipper: "#fef3c7", music: "island", emoji: "🏝️",
    },
    bumpers: [
      { type: "standard", x: 210, y: 192 }, { type: "standard", x: 350, y: 192 }, { type: "standard", x: 280, y: 252 },
      { type: "explosive", x: 150, y: 302 }, { type: "super", x: 410, y: 302 }, { type: "multiplier", x: 122, y: 170 },
      { type: "moving", x: 280, y: 352, move: { dx: 60, dy: 0, speed: 60 } },
    ],
    dropTargets: dropRow(4, 472),
    standups: [...PB_BASE.standups],
    laneTargets: LANE_TARGETS(252),
    special: SPECIAL,
    posts: [],
    missions: ["lanes", "bumper", "ramp", "target", "sequence", "multiplier", "combo", "special"],
  },
];

export const PB_TABLE_COUNT = PB_TABLES.length;
export const PB_MIN_TABLE = 1;
export const PB_MAX_TABLE = PB_TABLES.length;

export const pbTable = (id: number): PbTableDef => PB_TABLES.find((t) => t.id === id) ?? PB_TABLES[0]!;

/** Tables a player of this Arcade level can play. */
export const pbTableUnlocked = (table: PbTableDef, playerLevel: number): boolean => playerLevel >= table.unlockLevel;
