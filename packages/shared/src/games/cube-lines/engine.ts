/**
 * Deterministic CubeLines engine shared by the browser (to play) and the backend (to verify).
 *
 * Everything that affects the outcome is a pure function of:
 *   - the seed (7-bag randomizer),
 *   - the settings (start level, auto level-up),
 *   - the timestamped list of player inputs (game time in integer ms, pauses excluded).
 * Gravity is derived from time, so the server can replay the input log and recompute the
 * exact score/lines/level the client claims.
 */

import { createEventCodec, type TimedEvent } from "../events.js";

export const BOARD_WIDTH = 10;
export const VISIBLE_ROWS = 20;
export const HIDDEN_ROWS = 2;
export const BOARD_HEIGHT = VISIBLE_ROWS + HIDDEN_ROWS;

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 5;
/** Gravity interval (ms) per level, index = level - 1. */
export const LEVEL_INTERVALS_MS = [1000, 750, 500, 350, 200] as const;
export const LINES_PER_LEVEL = 10;
/** Base points per number of simultaneously cleared lines, multiplied by the current level. */
export const LINE_CLEAR_POINTS = [0, 100, 300, 500, 800] as const;
export const SOFT_DROP_POINTS = 1;
export const HARD_DROP_POINTS = 2;

export const PIECE_TYPES = ["I", "O", "T", "S", "Z", "J", "L"] as const;
export type PieceType = (typeof PIECE_TYPES)[number];

export const CUBE_LINES_ACTIONS = ["left", "right", "soft", "cw", "ccw", "hard"] as const;
export type CubeLinesAction = (typeof CUBE_LINES_ACTIONS)[number];

export type Cell = PieceType | null;
export type Point = { x: number; y: number };
type Rotation = 0 | 1 | 2 | 3;

export interface CubeLinesSettings {
  seed: number;
  startLevel: number;
  autoLevel: boolean;
}

export type CubeLinesEvent = TimedEvent<CubeLinesAction>;

export interface CubeLinesStats {
  score: number;
  lines: number;
  level: number;
  durationMs: number;
  piecesPlaced: number;
  quads: number;
  over: boolean;
}

export interface ActivePiece {
  id: number;
  type: PieceType;
  rotation: Rotation;
  x: number;
  y: number;
}

// --- Shapes (SRS) -----------------------------------------------------------------------

const BASE_SHAPES: Record<PieceType, { size: number; cells: Point[] }> = {
  I: { size: 4, cells: [{ x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }] },
  O: { size: 2, cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }] },
  T: { size: 3, cells: [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }] },
  S: { size: 3, cells: [{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }] },
  Z: { size: 3, cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 1 }] },
  J: { size: 3, cells: [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }] },
  L: { size: 3, cells: [{ x: 2, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }] },
};

const rotateCw = (cells: Point[], size: number): Point[] =>
  cells.map(({ x, y }) => ({ x: size - 1 - y, y: x }));

/** SHAPES[type][rotation] — cell offsets inside the piece's bounding box (y grows downward). */
export const SHAPES: Record<PieceType, Point[][]> = Object.fromEntries(
  PIECE_TYPES.map((type) => {
    const { size, cells } = BASE_SHAPES[type];
    const rotations: Point[][] = [cells];
    for (let i = 1; i < 4; i++) {
      rotations.push(type === "O" ? cells : rotateCw(rotations[i - 1]!, size));
    }
    return [type, rotations];
  }),
) as Record<PieceType, Point[][]>;

// SRS wall kicks, written with y pointing UP as in the guideline; converted on use.
type Kick = [number, number];
const JLSTZ_KICKS: Record<string, Kick[]> = {
  "0>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "1>0": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "1>2": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "2>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "2>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "3>2": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "3>0": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "0>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
};
const I_KICKS: Record<string, Kick[]> = {
  "0>1": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  "1>0": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  "1>2": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  "2>1": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  "2>3": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  "3>2": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  "3>0": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  "0>3": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
};

// --- Helpers ----------------------------------------------------------------------------

/** mulberry32 — tiny, fast, deterministic 32-bit PRNG. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clampLevel = (level: number): number =>
  Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.trunc(level)));

export const gravityIntervalMs = (level: number): number => LEVEL_INTERVALS_MS[clampLevel(level) - 1]!;

export const lineClearScore = (cleared: number, level: number): number =>
  (LINE_CLEAR_POINTS[cleared] ?? 0) * level;

export const levelForLines = (startLevel: number, lines: number, autoLevel: boolean): number =>
  autoLevel ? clampLevel(startLevel + Math.floor(lines / LINES_PER_LEVEL)) : clampLevel(startLevel);

export const createEmptyBoard = (): Cell[][] =>
  Array.from({ length: BOARD_HEIGHT }, () => Array<Cell>(BOARD_WIDTH).fill(null));

// --- Engine -----------------------------------------------------------------------------

export class CubeLinesGame {
  readonly settings: CubeLinesSettings;
  board: Cell[][] = createEmptyBoard();
  active: ActivePiece | null = null;
  /** Upcoming pieces; [0] is the "next" piece. */
  queue: PieceType[] = [];
  score = 0;
  lines = 0;
  level: number;
  piecesPlaced = 0;
  quads = 0;
  over = false;
  /** Current game time (ms). */
  t = 0;
  endedAt: number | null = null;
  /** Inputs that were actually applied — the replay log sent to the server. */
  readonly events: CubeLinesEvent[] = [];
  /** Info about the most recent line clear / lock, for UI animations. */
  lastClear: { id: number; rows: number[]; count: number; at: number } | null = null;
  lastLock: { id: number; cells: Point[]; at: number } | null = null;

  private readonly rng: () => number;
  private nextGravityAt = 0;
  private pieceSeq = 0;
  private clearSeq = 0;

  constructor(settings: CubeLinesSettings) {
    this.settings = { ...settings, startLevel: clampLevel(settings.startLevel) };
    this.level = this.settings.startLevel;
    this.rng = createRng(settings.seed);
    this.refillQueue();
    this.spawn();
  }

  get intervalMs(): number {
    return gravityIntervalMs(this.level);
  }

  /** Runs gravity up to game time `t`. Returns true when the visible state changed. */
  advance(t: number): boolean {
    const target = Math.floor(t);
    let changed = false;
    while (!this.over && this.nextGravityAt <= target) {
      this.t = this.nextGravityAt;
      this.gravityStep();
      changed = true;
    }
    if (!this.over && target > this.t) this.t = target;
    return changed;
  }

  /** Applies a player input at game time `t` (gravity up to `t` runs first). */
  input(action: CubeLinesAction, t: number): boolean {
    this.advance(Math.max(t, this.t));
    if (this.over || !this.active) return false;
    this.events.push({ t: this.t, action });
    switch (action) {
      case "left": return this.tryShift(-1);
      case "right": return this.tryShift(1);
      case "cw": return this.tryRotate(1);
      case "ccw": return this.tryRotate(-1);
      case "soft": return this.softDrop();
      case "hard": return this.hardDrop();
    }
  }

  stats(): CubeLinesStats {
    return {
      score: this.score,
      lines: this.lines,
      level: this.level,
      durationMs: this.endedAt ?? this.t,
      piecesPlaced: this.piecesPlaced,
      quads: this.quads,
      over: this.over,
    };
  }

  /** Absolute board cells of the active piece. */
  activeCells(): Point[] {
    return this.active ? this.cellsOf(this.active) : [];
  }

  /** Cells where the active piece would land after a hard drop. */
  ghostCells(): Point[] {
    if (!this.active) return [];
    return this.cellsOf({ ...this.active, y: this.active.y + this.dropDistance() });
  }

  // --- internals ---

  private cellsOf(p: Pick<ActivePiece, "type" | "rotation" | "x" | "y">): Point[] {
    return SHAPES[p.type][p.rotation]!.map((c) => ({ x: p.x + c.x, y: p.y + c.y }));
  }

  private fits(p: Pick<ActivePiece, "type" | "rotation" | "x" | "y">): boolean {
    return this.cellsOf(p).every(
      ({ x, y }) => x >= 0 && x < BOARD_WIDTH && y >= 0 && y < BOARD_HEIGHT && this.board[y]![x] === null,
    );
  }

  private refillQueue(): void {
    while (this.queue.length < 7) {
      const bag = [...PIECE_TYPES];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [bag[i], bag[j]] = [bag[j]!, bag[i]!];
      }
      this.queue.push(...bag);
    }
  }

  private spawn(): void {
    const type = this.queue.shift()!;
    this.refillQueue();
    const size = type === "O" ? 2 : type === "I" ? 4 : 3;
    const piece: ActivePiece = {
      id: ++this.pieceSeq,
      type,
      rotation: 0,
      x: Math.floor((BOARD_WIDTH - size) / 2),
      // Bottom row of the spawn shape lands on the first visible row.
      y: 1,
    };
    if (!this.fits(piece)) {
      this.active = null;
      this.endGame();
      return;
    }
    this.active = piece;
    this.nextGravityAt = this.t + this.intervalMs;
  }

  private endGame(): void {
    this.over = true;
    this.endedAt = this.t;
  }

  private gravityStep(): void {
    if (!this.active) return;
    const moved = { ...this.active, y: this.active.y + 1 };
    if (this.fits(moved)) {
      this.active = moved;
      this.nextGravityAt += this.intervalMs;
    } else {
      this.lock();
    }
  }

  private tryShift(dx: number): boolean {
    const moved = { ...this.active!, x: this.active!.x + dx };
    if (!this.fits(moved)) return false;
    this.active = moved;
    return true;
  }

  private tryRotate(dir: 1 | -1): boolean {
    const p = this.active!;
    if (p.type === "O") return false;
    const to = (((p.rotation + dir) % 4) + 4) % 4 as Rotation;
    const kicks = (p.type === "I" ? I_KICKS : JLSTZ_KICKS)[`${p.rotation}>${to}`]!;
    for (const [kx, ky] of kicks) {
      const candidate = { ...p, rotation: to, x: p.x + kx, y: p.y - ky };
      if (this.fits(candidate)) {
        this.active = candidate;
        return true;
      }
    }
    return false;
  }

  private dropDistance(): number {
    const p = this.active!;
    let d = 0;
    while (this.fits({ ...p, y: p.y + d + 1 })) d++;
    return d;
  }

  private softDrop(): boolean {
    const moved = { ...this.active!, y: this.active!.y + 1 };
    if (this.fits(moved)) {
      this.active = moved;
      this.score += SOFT_DROP_POINTS;
      this.nextGravityAt = this.t + this.intervalMs;
    } else {
      this.lock();
    }
    return true;
  }

  private hardDrop(): boolean {
    const d = this.dropDistance();
    this.active = { ...this.active!, y: this.active!.y + d };
    this.score += d * HARD_DROP_POINTS;
    this.lock();
    return true;
  }

  private lock(): void {
    const cells = this.activeCells();
    const type = this.active!.type;
    for (const { x, y } of cells) this.board[y]![x] = type;
    this.active = null;
    this.piecesPlaced++;
    this.lastLock = { id: this.pieceSeq, cells, at: this.t };

    // Lock out: the whole piece stayed inside the hidden spawn zone.
    if (cells.every(({ y }) => y < HIDDEN_ROWS)) {
      this.endGame();
      return;
    }

    const full: number[] = [];
    for (let y = 0; y < BOARD_HEIGHT; y++) {
      if (this.board[y]!.every((c) => c !== null)) full.push(y);
    }
    if (full.length > 0) {
      this.board = [
        ...full.map(() => Array<Cell>(BOARD_WIDTH).fill(null)),
        ...this.board.filter((_, y) => !full.includes(y)),
      ];
      this.score += lineClearScore(full.length, this.level);
      this.lines += full.length;
      if (full.length === 4) this.quads++;
      this.level = levelForLines(this.settings.startLevel, this.lines, this.settings.autoLevel);
      this.lastClear = { id: ++this.clearSeq, rows: full, count: full.length, at: this.t };
    }
    this.spawn();
  }
}

// --- Replay log encoding + verification ---------------------------------------------------

export const cubeLinesEventCodec = createEventCodec<CubeLinesAction>({
  left: "l", right: "r", soft: "d", cw: "c", ccw: "a", hard: "h",
});

/** Compact log: `<code><delta ms in base36>` tokens joined by "." (e.g. "l1k.r9.h2s"). */
export const encodeEvents = (events: readonly CubeLinesEvent[]): string => cubeLinesEventCodec.encode(events);
export const decodeEvents = (encoded: string): CubeLinesEvent[] => cubeLinesEventCodec.decode(encoded);

/** Upper bound for how long a game may keep running after the last input before it must end. */
const MAX_IDLE_AFTER_LAST_INPUT_MS = 60 * 60 * 1000;

/** Replays an input log from scratch and returns the authoritative final stats. */
export function replayCubeLines(settings: CubeLinesSettings, events: readonly CubeLinesEvent[]): CubeLinesStats {
  const game = new CubeLinesGame(settings);
  for (const e of events) game.input(e.action, e.t);
  game.advance(game.t + MAX_IDLE_AFTER_LAST_INPUT_MS);
  return game.stats();
}
