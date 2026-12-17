/**
 * Deterministic Minesweeper engine shared by the browser (to play) and the backend (to verify).
 *
 * Mines are generated from the server-issued seed on the first reveal, so the first click is
 * always safe and opens an area. The outcome depends only on the seed, the settings and the
 * timestamped action log (game time in integer ms, pauses excluded), which the server replays.
 */
import { createRng } from "../cube-lines/engine.js";

export const MINESWEEPER_MIN_LEVEL = 1;
export const MINESWEEPER_MAX_LEVEL = 5;

export interface MinesweeperLevel {
  level: number;
  name: string;
  rows: number;
  cols: number;
  mines: number;
}

/** Board presets per difficulty (index = level - 1). */
export const MINESWEEPER_LEVELS: readonly MinesweeperLevel[] = [
  { level: 1, name: "Beginner", rows: 9, cols: 9, mines: 10 },
  { level: 2, name: "Easy", rows: 12, cols: 12, mines: 20 },
  { level: 3, name: "Medium", rows: 16, cols: 16, mines: 40 },
  { level: 4, name: "Hard", rows: 16, cols: 30, mines: 99 },
  { level: 5, name: "Expert", rows: 20, cols: 30, mines: 150 },
];

/** Wins on a level after which the next level is suggested (or applied automatically). */
export const MINESWEEPER_WINS_TO_ADVANCE = 3;

/**
 * Modes. Only "classic" is playable now; the rest are reserved so settings and storage can grow
 * without schema changes.
 */
export const MINESWEEPER_MODES = {
  classic: { available: true },
  timeAttack: { available: false },
  noFlags: { available: false },
  daily: { available: false },
  custom: { available: false },
} as const;
export type MinesweeperMode = keyof typeof MINESWEEPER_MODES;

export const MINESWEEPER_ACTIONS = ["reveal", "flag", "chord"] as const;
export type MinesweeperAction = (typeof MINESWEEPER_ACTIONS)[number];

export interface MinesweeperEvent {
  /** Game time in ms since the game started (pauses excluded). */
  t: number;
  action: MinesweeperAction;
  cell: number;
}

export interface MinesweeperSettings {
  seed: number;
  difficulty: number;
  /** Flag cycle includes "?" (hidden → flag → ? → hidden). */
  questionMarks: boolean;
  mode: MinesweeperMode;
}

/** Per-cell visibility state (stored in a Uint8Array). */
export const CellState = {
  Hidden: 0,
  Revealed: 1,
  Flagged: 2,
  Questioned: 3,
} as const;
export type CellState = (typeof CellState)[keyof typeof CellState];

// --- Scoring (kept in one place so the balance can be tuned) ----------------------------

export const MINESWEEPER_SCORING = {
  /** Every safe cell revealed. */
  revealPoints: 1,
  /** Extra for a revealed cell that shows a number. */
  numberBonus: 2,
  /** Base win bonus, multiplied by the difficulty multiplier. */
  winBase: 500,
  /** Difficulty multipliers per level (index = level - 1). */
  multipliers: [1, 1.5, 2, 3, 5],
  /** Finishing under this many seconds earns a speed bonus per second saved. */
  parSeconds: [60, 150, 300, 600, 900],
  speedPointsPerSecond: 5,
  /** Win without placing a single flag. */
  noFlagBonus: 250,
} as const;

export interface MinesweeperScoreInput {
  difficulty: number;
  revealed: number;
  numbered: number;
  won: boolean;
  durationMs: number;
  usedFlags: boolean;
}

export interface MinesweeperScore {
  total: number;
  revealPoints: number;
  winBonus: number;
  speedBonus: number;
  noFlagBonus: number;
}

export const minesweeperMultiplier = (difficulty: number): number =>
  MINESWEEPER_SCORING.multipliers[clampMinesweeperLevel(difficulty) - 1]!;

/** The scoring formula. Points only come from state transitions, so nothing is counted twice. */
export function minesweeperScore(i: MinesweeperScoreInput): MinesweeperScore {
  const s = MINESWEEPER_SCORING;
  const mult = minesweeperMultiplier(i.difficulty);
  const revealPoints = i.revealed * s.revealPoints + i.numbered * s.numberBonus;
  let winBonus = 0;
  let speedBonus = 0;
  let noFlagBonus = 0;
  if (i.won) {
    winBonus = Math.round(s.winBase * mult);
    const seconds = Math.floor(i.durationMs / 1000);
    const par = s.parSeconds[clampMinesweeperLevel(i.difficulty) - 1]!;
    speedBonus = Math.round(Math.max(0, par - seconds) * s.speedPointsPerSecond * mult);
    noFlagBonus = i.usedFlags ? 0 : Math.round(s.noFlagBonus * mult);
  }
  return { total: revealPoints + winBonus + speedBonus + noFlagBonus, revealPoints, winBonus, speedBonus, noFlagBonus };
}

export const clampMinesweeperLevel = (level: number): number =>
  Math.min(MINESWEEPER_MAX_LEVEL, Math.max(MINESWEEPER_MIN_LEVEL, Math.trunc(level)));

export const minesweeperLevel = (difficulty: number): MinesweeperLevel =>
  MINESWEEPER_LEVELS[clampMinesweeperLevel(difficulty) - 1]!;

// --- Engine -----------------------------------------------------------------------------

export interface MinesweeperStats {
  score: number;
  scoreBreakdown: MinesweeperScore;
  difficulty: number;
  level: number;
  rows: number;
  cols: number;
  mines: number;
  won: boolean;
  over: boolean;
  /** Timer: from the first reveal to the end of the game. */
  durationMs: number;
  /** Total game time since the session started (used for the wall-clock check). */
  gameTimeMs: number;
  revealed: number;
  numbered: number;
  flags: number;
  correctFlags: number;
  wrongFlags: number;
  /** Flags ever placed on a safe cell (even if removed later). */
  flagMistakes: number;
  usedFlags: boolean;
  chords: number;
}

export class MinesweeperGame {
  readonly settings: MinesweeperSettings;
  readonly rows: number;
  readonly cols: number;
  readonly mineCount: number;
  /** 1 = mine; empty until the first reveal. */
  mines: Uint8Array | null = null;
  /** Neighbouring mine counts (valid once mines exist). */
  adjacent: Uint8Array;
  state: Uint8Array;

  t = 0;
  startedAt: number | null = null;
  endedAt: number | null = null;
  over = false;
  won = false;
  exploded: number | null = null;
  revealed = 0;
  numbered = 0;
  flags = 0;
  flagMistakes = 0;
  usedFlags = false;
  chords = 0;
  readonly events: MinesweeperEvent[] = [];
  /** Cells opened by the last action, in BFS order (for the reveal animation). */
  lastReveal: { id: number; cells: number[] } | null = null;

  private readonly rng: () => number;
  private seq = 0;

  constructor(settings: MinesweeperSettings) {
    if (!MINESWEEPER_MODES[settings.mode]?.available) throw new Error(`Minesweeper mode "${settings.mode}" is not available`);
    const preset = minesweeperLevel(settings.difficulty);
    this.settings = { ...settings, difficulty: preset.level };
    this.rows = preset.rows;
    this.cols = preset.cols;
    this.mineCount = preset.mines;
    this.adjacent = new Uint8Array(this.rows * this.cols);
    this.state = new Uint8Array(this.rows * this.cols);
    this.rng = createRng(settings.seed);
  }

  get size(): number {
    return this.rows * this.cols;
  }

  get safeCells(): number {
    return this.size - this.mineCount;
  }

  /** Timer value in ms. */
  get elapsedMs(): number {
    if (this.startedAt === null) return 0;
    return (this.endedAt ?? this.t) - this.startedAt;
  }

  /** Advances the clock. Returns true when the displayed second changed (to re-render). */
  advance(t: number): boolean {
    if (this.over) return false;
    const before = Math.floor(this.elapsedMs / 1000);
    this.t = Math.max(this.t, Math.floor(t));
    return Math.floor(this.elapsedMs / 1000) !== before;
  }

  /** Applies an action at game time `t`. Returns true when it changed the board. */
  input(action: MinesweeperAction, cell: number, t: number): boolean {
    this.advance(t);
    if (this.over || !Number.isInteger(cell) || cell < 0 || cell >= this.size) return false;
    const changed =
      action === "reveal" ? this.reveal(cell) :
      action === "flag" ? this.toggleFlag(cell) :
      this.chord(cell);
    if (changed) this.events.push({ t: this.t, action, cell });
    return changed;
  }

  neighbours(cell: number): number[] {
    const r = Math.floor(cell / this.cols);
    const c = cell % this.cols;
    const out: number[] = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < this.rows && nc >= 0 && nc < this.cols) out.push(nr * this.cols + nc);
      }
    }
    return out;
  }

  isMine(cell: number): boolean {
    return this.mines?.[cell] === 1;
  }

  /** Flags currently on the board that sit on mines / on safe cells. */
  flagAccuracy(): { correct: number; wrong: number } {
    let correct = 0;
    let wrong = 0;
    for (let i = 0; i < this.size; i++) {
      if (this.state[i] !== CellState.Flagged) continue;
      if (this.isMine(i)) correct++;
      else wrong++;
    }
    return { correct, wrong };
  }

  stats(): MinesweeperStats {
    const { correct, wrong } = this.flagAccuracy();
    const durationMs = this.elapsedMs;
    const scoreBreakdown = minesweeperScore({
      difficulty: this.settings.difficulty,
      revealed: this.revealed,
      numbered: this.numbered,
      won: this.won,
      durationMs,
      usedFlags: this.usedFlags,
    });
    return {
      score: scoreBreakdown.total,
      scoreBreakdown,
      difficulty: this.settings.difficulty,
      level: this.settings.difficulty,
      rows: this.rows,
      cols: this.cols,
      mines: this.mineCount,
      won: this.won,
      over: this.over,
      durationMs,
      gameTimeMs: this.endedAt ?? this.t,
      revealed: this.revealed,
      numbered: this.numbered,
      flags: this.flags,
      correctFlags: correct,
      wrongFlags: wrong,
      flagMistakes: this.flagMistakes,
      usedFlags: this.usedFlags,
      chords: this.chords,
    };
  }

  // --- internals ---

  /** Places mines avoiding the first cell and (when possible) its neighbours. */
  private generateMines(first: number): void {
    let excluded = new Set([first, ...this.neighbours(first)]);
    if (this.size - excluded.size < this.mineCount) excluded = new Set([first]);
    const candidates: number[] = [];
    for (let i = 0; i < this.size; i++) if (!excluded.has(i)) candidates.push(i);
    // Partial Fisher–Yates: the first `mineCount` entries become mines.
    for (let k = 0; k < this.mineCount; k++) {
      const j = k + Math.floor(this.rng() * (candidates.length - k));
      [candidates[k], candidates[j]] = [candidates[j]!, candidates[k]!];
    }
    this.mines = new Uint8Array(this.size);
    for (let k = 0; k < this.mineCount; k++) this.mines[candidates[k]!] = 1;
    for (let i = 0; i < this.size; i++) {
      this.adjacent[i] = this.neighbours(i).reduce((n, j) => n + this.mines![j]!, 0);
    }
  }

  private reveal(cell: number): boolean {
    const st = this.state[cell];
    if (st === CellState.Revealed) return this.chord(cell);
    if (st === CellState.Flagged) return false;
    if (!this.mines) {
      this.generateMines(cell);
      this.startedAt = this.t;
    }
    if (this.isMine(cell)) {
      this.state[cell] = CellState.Revealed;
      this.exploded = cell;
      this.end(false);
      return true;
    }
    this.lastReveal = { id: ++this.seq, cells: this.floodFill([cell]) };
    this.checkWin();
    return true;
  }

  /** BFS from safe cells; opens through zeros and stops at numbers, flags and mines. */
  private floodFill(starts: number[]): number[] {
    const opened: number[] = [];
    const queue: number[] = [];
    for (const s of starts) {
      if (this.state[s] === CellState.Hidden || this.state[s] === CellState.Questioned) {
        this.open(s, opened);
        queue.push(s);
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const cell = queue[head]!;
      if (this.adjacent[cell] !== 0) continue;
      for (const n of this.neighbours(cell)) {
        const st = this.state[n];
        if ((st === CellState.Hidden || st === CellState.Questioned) && !this.isMine(n)) {
          this.open(n, opened);
          queue.push(n);
        }
      }
    }
    return opened;
  }

  private open(cell: number, opened: number[]): void {
    this.state[cell] = CellState.Revealed;
    this.revealed++;
    if (this.adjacent[cell]! > 0) this.numbered++;
    opened.push(cell);
  }

  private toggleFlag(cell: number): boolean {
    if (!this.mines) return false; // nothing to flag before the first (always safe) reveal
    const st = this.state[cell];
    if (st === CellState.Revealed) return false;
    if (st === CellState.Hidden) {
      this.state[cell] = CellState.Flagged;
      this.flags++;
      this.usedFlags = true;
      if (!this.isMine(cell)) this.flagMistakes++;
    } else if (st === CellState.Flagged) {
      this.flags--;
      this.state[cell] = this.settings.questionMarks ? CellState.Questioned : CellState.Hidden;
    } else {
      this.state[cell] = CellState.Hidden;
    }
    return true;
  }

  /** On a revealed number with exactly that many flags around, opens the other neighbours. */
  private chord(cell: number): boolean {
    if (this.state[cell] !== CellState.Revealed || this.adjacent[cell] === 0) return false;
    const around = this.neighbours(cell);
    const flagged = around.filter((n) => this.state[n] === CellState.Flagged).length;
    if (flagged !== this.adjacent[cell]) return false;
    const targets = around.filter((n) => this.state[n] === CellState.Hidden || this.state[n] === CellState.Questioned);
    if (targets.length === 0) return false;
    this.chords++;
    const mine = targets.find((n) => this.isMine(n));
    if (mine !== undefined) {
      // A wrongly placed flag: chording opens a mine.
      for (const n of targets) if (this.isMine(n)) this.state[n] = CellState.Revealed;
      this.exploded = mine;
      this.end(false);
      return true;
    }
    this.lastReveal = { id: ++this.seq, cells: this.floodFill(targets) };
    this.checkWin();
    return true;
  }

  private checkWin(): void {
    if (this.revealed === this.safeCells) this.end(true);
  }

  private end(won: boolean): void {
    this.over = true;
    this.won = won;
    this.endedAt = this.t;
  }
}

// --- Replay log ---------------------------------------------------------------------------

const ACTION_CODES: Record<MinesweeperAction, string> = { reveal: "r", flag: "f", chord: "c" };
const CODE_ACTIONS: Record<string, MinesweeperAction> = { r: "reveal", f: "flag", c: "chord" };
const TOKEN_RE = /^([rfc])([0-9a-z]{1,4}):([0-9a-z]{1,8})$/;

/** Compact log: `<code><cell base36>:<delta ms base36>` joined by "." (e.g. "r2f:0.f30:1k"). */
export const minesweeperEventCodec = {
  alphabet: /^[rfc0-9a-z.:]*$/,
  encode(events: readonly MinesweeperEvent[]): string {
    let prev = 0;
    return events
      .map((e) => {
        const token = `${ACTION_CODES[e.action]}${e.cell.toString(36)}:${(e.t - prev).toString(36)}`;
        prev = e.t;
        return token;
      })
      .join(".");
  },
  decode(encoded: string): MinesweeperEvent[] {
    if (encoded === "") return [];
    let t = 0;
    return encoded.split(".").map((token, i) => {
      const m = TOKEN_RE.exec(token);
      if (!m) throw new Error(`Invalid event token #${i}`);
      t += parseInt(m[3]!, 36);
      return { t, action: CODE_ACTIONS[m[1]!]!, cell: parseInt(m[2]!, 36) };
    });
  },
};

/** Replays an action log from scratch and returns the authoritative final stats. */
export function replayMinesweeper(settings: MinesweeperSettings, events: readonly MinesweeperEvent[]): MinesweeperStats {
  const game = new MinesweeperGame(settings);
  for (const e of events) game.input(e.action, e.cell, e.t);
  return game.stats();
}
