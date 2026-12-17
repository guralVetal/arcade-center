/**
 * Deterministic 2048 engine shared by the browser (to play) and the backend (to verify).
 *
 * Move/merge logic is a set of pure functions; the `Game2048` class adds spawning (seeded RNG
 * whose state is part of the Undo snapshot, so undoing can't re-roll a tile), timing, undo,
 * hints and the replay log the server re-runs.
 */

export const G2048_MIN_LEVEL = 1;
export const G2048_MAX_LEVEL = 5;

export interface Game2048Level {
  level: number;
  name: string;
  size: number;
  target: number;
  /** Chance that a spawned tile is a 4 instead of a 2. */
  fourChance: number;
  /** Tiles placed at the start of a game. */
  startTiles: number;
}

/** Per-level configuration (index = level - 1). */
export const G2048_LEVELS: readonly Game2048Level[] = [
  { level: 1, name: "Beginner", size: 3, target: 128, fourChance: 0.1, startTiles: 2 },
  { level: 2, name: "Easy", size: 4, target: 512, fourChance: 0.1, startTiles: 2 },
  { level: 3, name: "Medium", size: 4, target: 2048, fourChance: 0.1, startTiles: 2 },
  { level: 4, name: "Hard", size: 5, target: 4096, fourChance: 0.1, startTiles: 2 },
  { level: 5, name: "Expert", size: 6, target: 8192, fourChance: 0.1, startTiles: 2 },
];

/** Wins on a level after which the next level is recommended. */
export const G2048_WINS_TO_ADVANCE = 3;
/** Free undos per game. */
export const G2048_UNDO_LIMIT = 1;

/**
 * Modes. Only "classic" is playable now; the rest are reserved so settings and storage can grow
 * without schema changes ("endless" = classic with continue-after-win forced on).
 */
export const G2048_MODES = {
  classic: { available: true },
  daily: { available: false },
  endless: { available: false },
  timeAttack: { available: false },
  challenge: { available: false },
  custom: { available: false },
} as const;
export type Game2048Mode = keyof typeof G2048_MODES;

export const G2048_DIRECTIONS = ["up", "down", "left", "right"] as const;
export type Direction2048 = (typeof G2048_DIRECTIONS)[number];
export type Action2048 = Direction2048 | "undo" | "hint" | "finish";

export interface Event2048 {
  /** Game time in ms since the session started (pauses excluded). */
  t: number;
  action: Action2048;
}

export interface Settings2048 {
  seed: number;
  difficulty: number;
  /** Keep playing after reaching the target (default) or end the game there. */
  continueAfterWin: boolean;
  mode: Game2048Mode;
}

export const clamp2048Level = (level: number): number =>
  Math.min(G2048_MAX_LEVEL, Math.max(G2048_MIN_LEVEL, Math.trunc(level)));

export const game2048Level = (difficulty: number): Game2048Level => G2048_LEVELS[clamp2048Level(difficulty) - 1]!;

// --- Pure move logic ----------------------------------------------------------------------

/** Where each resulting tile came from — for slide/merge animations. */
export interface TileTransition {
  to: number;
  from: number[];
  value: number;
  merged: boolean;
}

export interface MoveResult {
  board: number[];
  moved: boolean;
  /** Sum of the tiles created by merges (the points for this move). */
  gained: number;
  merges: number;
  /** Values created by merges in this move. */
  mergedValues: number[];
  transitions: TileTransition[];
}

/** Cell indices of one line, ordered in the direction tiles travel toward (index 0 = the wall). */
export function lineIndices(size: number, dir: Direction2048, line: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < size; k++) {
    switch (dir) {
      case "left": out.push(line * size + k); break;
      case "right": out.push(line * size + (size - 1 - k)); break;
      case "up": out.push(k * size + line); break;
      case "down": out.push((size - 1 - k) * size + line); break;
    }
  }
  return out;
}

/**
 * Slides one line toward index 0. Each tile merges at most once per move: a tile produced by a
 * merge is never merged again in the same move ([2,2,4] → [4,4], not [8]).
 */
export function slideLine(values: readonly number[]): { line: number[]; gained: number; merges: number; sources: number[][] } {
  const tiles = values.map((v, i) => ({ v, i })).filter((x) => x.v !== 0);
  const line: number[] = [];
  const sources: number[][] = [];
  let gained = 0;
  let merges = 0;
  for (let k = 0; k < tiles.length; k++) {
    const cur = tiles[k]!;
    const next = tiles[k + 1];
    if (next && next.v === cur.v) {
      const value = cur.v * 2;
      line.push(value);
      sources.push([cur.i, next.i]);
      gained += value;
      merges++;
      k++;
    } else {
      line.push(cur.v);
      sources.push([cur.i]);
    }
  }
  while (line.length < values.length) line.push(0);
  return { line, gained, merges, sources };
}

/** Applies a move to a board (row-major, size×size). Pure: never mutates `board`. */
export function moveBoard(board: readonly number[], size: number, dir: Direction2048): MoveResult {
  const next = board.slice();
  let gained = 0;
  let merges = 0;
  const mergedValues: number[] = [];
  const transitions: TileTransition[] = [];
  for (let line = 0; line < size; line++) {
    const idx = lineIndices(size, dir, line);
    const r = slideLine(idx.map((i) => board[i]!));
    gained += r.gained;
    merges += r.merges;
    idx.forEach((cell, k) => { next[cell] = r.line[k]!; });
    r.sources.forEach((src, k) => {
      const merged = src.length === 2;
      if (merged) mergedValues.push(r.line[k]!);
      transitions.push({ to: idx[k]!, from: src.map((s) => idx[s]!), value: r.line[k]!, merged });
    });
  }
  const moved = next.some((v, i) => v !== board[i]);
  return { board: next, moved, gained, merges, mergedValues, transitions };
}

export const canMove = (board: readonly number[], size: number, dir: Direction2048): boolean =>
  moveBoard(board, size, dir).moved;

/** True when no direction changes the board (full board without equal neighbours). */
export function hasMoves(board: readonly number[], size: number): boolean {
  if (board.includes(0)) return true;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const v = board[r * size + c];
      if (c + 1 < size && board[r * size + c + 1] === v) return true;
      if (r + 1 < size && board[(r + 1) * size + c] === v) return true;
    }
  }
  return false;
}

/**
 * Deterministic hint: evaluates every valid move and prefers points gained, then free cells,
 * then keeping the biggest tile in a corner. Ties break in a fixed order. Null when stuck.
 */
export function suggestMove(board: readonly number[], size: number): Direction2048 | null {
  const corners = [0, size - 1, size * (size - 1), size * size - 1];
  let best: { dir: Direction2048; score: number } | null = null;
  for (const dir of G2048_DIRECTIONS) {
    const r = moveBoard(board, size, dir);
    if (!r.moved) continue;
    const empty = r.board.filter((v) => v === 0).length;
    const max = Math.max(...r.board);
    const cornered = corners.some((c) => r.board[c] === max) ? 1 : 0;
    const score = r.gained * 4 + empty * 10 + r.merges * 6 + cornered * 25;
    if (!best || score > best.score) best = { dir, score };
  }
  return best?.dir ?? null;
}

// --- Seeded RNG with exportable state ----------------------------------------------------

/** mulberry32 step: returns [value in [0,1), next state]. */
function rngNext(state: number): [number, number] {
  const a = (state + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}

// --- Engine ---------------------------------------------------------------------------------

export interface Stats2048 {
  score: number;
  difficulty: number;
  level: number;
  size: number;
  target: number;
  maxTile: number;
  moves: number;
  merges: number;
  /** 2048-tiles created by merges in this game. */
  tiles2048: number;
  hintsUsed: number;
  undosUsed: number;
  won: boolean;
  /** No moves left (as opposed to finishing voluntarily after a win). */
  gameOver: boolean;
  over: boolean;
  /** Timer: from the first successful move to the end. */
  durationMs: number;
  /** Total game time since the session started (for the wall-clock check). */
  gameTimeMs: number;
}

interface Snapshot {
  board: number[];
  score: number;
  moves: number;
  merges: number;
  maxTile: number;
  tiles2048: number;
  rng: number;
  won: boolean;
  wonAtMove: number | null;
}

export interface LastMove2048 {
  id: number;
  dir: Direction2048;
  transitions: TileTransition[];
  spawned: number | null;
  gained: number;
}

export class Game2048 {
  readonly settings: Settings2048;
  readonly config: Game2048Level;
  board: number[];
  score = 0;
  moves = 0;
  merges = 0;
  maxTile = 0;
  tiles2048 = 0;
  hintsUsed = 0;
  undosUsed = 0;
  won = false;
  wonAtMove: number | null = null;
  gameOver = false;
  over = false;
  t = 0;
  startedAt: number | null = null;
  endedAt: number | null = null;
  /** Direction suggested by the last hint (cleared by the next move). */
  hint: Direction2048 | null = null;
  readonly events: Event2048[] = [];
  lastMove: LastMove2048 | null = null;
  /** Bumped on undo so the UI drops slide animations. */
  undoSeq = 0;

  private rng: number;
  private undoSnapshot: Snapshot | null = null;
  private seq = 0;

  constructor(settings: Settings2048) {
    if (!G2048_MODES[settings.mode]?.available) throw new Error(`2048 mode "${settings.mode}" is not available`);
    this.config = game2048Level(settings.difficulty);
    this.settings = { ...settings, difficulty: this.config.level };
    this.rng = settings.seed >>> 0;
    this.board = Array<number>(this.size * this.size).fill(0);
    for (let i = 0; i < this.config.startTiles; i++) this.spawn();
    this.maxTile = Math.max(...this.board);
  }

  get size(): number {
    return this.config.size;
  }

  get target(): number {
    return this.config.target;
  }

  get canUndo(): boolean {
    return !this.over && this.undoSnapshot !== null && this.undosUsed < G2048_UNDO_LIMIT;
  }

  get elapsedMs(): number {
    return this.startedAt === null ? 0 : (this.endedAt ?? this.t) - this.startedAt;
  }

  /** Advances the clock; true when the displayed second changed. */
  advance(t: number): boolean {
    if (this.over) return false;
    const before = Math.floor(this.elapsedMs / 1000);
    this.t = Math.max(this.t, Math.floor(t));
    return Math.floor(this.elapsedMs / 1000) !== before;
  }

  /** Applies an action; returns true when it was accepted (and recorded). */
  input(action: Action2048, t: number): boolean {
    this.advance(t);
    if (this.over) return false;
    let ok: boolean;
    switch (action) {
      case "undo": ok = this.undo(); break;
      case "hint": ok = this.useHint(); break;
      case "finish": ok = this.finish(); break;
      default: ok = this.move(action);
    }
    if (ok) this.events.push({ t: this.t, action });
    return ok;
  }

  stats(): Stats2048 {
    return {
      score: this.score,
      difficulty: this.settings.difficulty,
      level: this.settings.difficulty,
      size: this.size,
      target: this.target,
      maxTile: this.maxTile,
      moves: this.moves,
      merges: this.merges,
      tiles2048: this.tiles2048,
      hintsUsed: this.hintsUsed,
      undosUsed: this.undosUsed,
      won: this.won,
      gameOver: this.gameOver,
      over: this.over,
      durationMs: this.elapsedMs,
      gameTimeMs: this.endedAt ?? this.t,
    };
  }

  // --- internals ---

  private random(): number {
    const [v, next] = rngNext(this.rng);
    this.rng = next;
    return v;
  }

  /** Places a 2 (90%) or 4 (10%) on a random empty cell; no-op on a full board. */
  private spawn(): number | null {
    const empty: number[] = [];
    this.board.forEach((v, i) => { if (v === 0) empty.push(i); });
    if (empty.length === 0) return null;
    const cell = empty[Math.floor(this.random() * empty.length)]!;
    this.board[cell] = this.random() < this.config.fourChance ? 4 : 2;
    return cell;
  }

  private snapshot(): Snapshot {
    return {
      board: this.board.slice(), score: this.score, moves: this.moves, merges: this.merges,
      maxTile: this.maxTile, tiles2048: this.tiles2048, rng: this.rng, won: this.won, wonAtMove: this.wonAtMove,
    };
  }

  private move(dir: Direction2048): boolean {
    const r = moveBoard(this.board, this.size, dir);
    if (!r.moved) return false; // invalid move: nothing changes, no tile spawns
    this.undoSnapshot = this.snapshot();
    if (this.startedAt === null) this.startedAt = this.t;
    this.board = r.board;
    this.score += r.gained;
    this.merges += r.merges;
    this.moves++;
    this.tiles2048 += r.mergedValues.filter((v) => v === 2048).length;
    const spawned = this.spawn();
    this.maxTile = Math.max(...this.board);
    this.hint = null;
    this.lastMove = { id: ++this.seq, dir, transitions: r.transitions, spawned, gained: r.gained };

    if (!this.won && this.maxTile >= this.target) {
      this.won = true;
      this.wonAtMove = this.moves;
      if (!this.settings.continueAfterWin) {
        this.end(false);
        return true;
      }
    }
    if (!hasMoves(this.board, this.size)) {
      this.gameOver = true;
      this.end(true);
    }
    return true;
  }

  private undo(): boolean {
    if (!this.canUndo) return false;
    const s = this.undoSnapshot!;
    this.board = s.board;
    this.score = s.score;
    this.moves = s.moves;
    this.merges = s.merges;
    this.maxTile = s.maxTile;
    this.tiles2048 = s.tiles2048;
    this.rng = s.rng; // the same move after undo spawns the same tile — no re-rolling
    this.won = s.won;
    this.wonAtMove = s.wonAtMove;
    this.undoSnapshot = null;
    this.undosUsed++;
    this.lastMove = null;
    this.hint = null;
    this.undoSeq++;
    return true;
  }

  private useHint(): boolean {
    const dir = suggestMove(this.board, this.size);
    if (!dir) return false;
    this.hint = dir;
    this.hintsUsed++;
    return true;
  }

  /** After reaching the target the player may stop and bank the result. */
  private finish(): boolean {
    if (!this.won) return false;
    this.end(false);
    return true;
  }

  private end(gameOver: boolean): void {
    this.gameOver = gameOver;
    this.over = true;
    this.endedAt = this.t;
    this.undoSnapshot = null;
  }
}

// --- Replay log ---------------------------------------------------------------------------

const CODES: Record<Action2048, string> = { up: "u", down: "d", left: "l", right: "r", undo: "z", hint: "h", finish: "f" };
const ACTIONS = Object.fromEntries(Object.entries(CODES).map(([a, c]) => [c, a])) as Record<string, Action2048>;
const TOKEN_RE = /^([udlrzhf])([0-9a-z]{1,8})$/;

/** `<code><delta ms base36>` tokens joined by "." — same shape as the other games. */
export const game2048EventCodec = {
  alphabet: /^[udlrzhf0-9a-z.]*$/,
  encode(events: readonly Event2048[]): string {
    let prev = 0;
    return events.map((e) => {
      const token = `${CODES[e.action]}${(e.t - prev).toString(36)}`;
      prev = e.t;
      return token;
    }).join(".");
  },
  decode(encoded: string): Event2048[] {
    if (encoded === "") return [];
    let t = 0;
    return encoded.split(".").map((token, i) => {
      const m = TOKEN_RE.exec(token);
      if (!m) throw new Error(`Invalid event token #${i}`);
      t += parseInt(m[2]!, 36);
      return { t, action: ACTIONS[m[1]!]! };
    });
  },
};

/** Rebuilds a game from its log (resume) — the log must be a prefix of a valid game. */
export function restoreGame2048(settings: Settings2048, events: readonly Event2048[]): Game2048 {
  const game = new Game2048(settings);
  for (const e of events) game.input(e.action, e.t);
  return game;
}

/** Replays a log from scratch and returns the authoritative final stats. */
export const replayGame2048 = (settings: Settings2048, events: readonly Event2048[]): Stats2048 =>
  restoreGame2048(settings, events).stats();
