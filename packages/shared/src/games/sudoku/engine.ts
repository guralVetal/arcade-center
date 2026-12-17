/**
 * Deterministic Sudoku game engine shared by the browser (to play) and the backend (to verify).
 *
 * The puzzle (givens) comes from the server session; the solution is derived by the solver
 * (puzzles are unique), never sent. Every accepted player input is logged with its game time;
 * the server replays the log and recomputes the win, mistakes, hints, moves, time and score, so
 * the client only ever supplies its inputs.
 *
 * Mistakes: a wrong digit counts once per (cell, digit). In "instant" check mode it counts when
 * placed; in "onDemand" mode when the player presses Check. Ranked games end at the level's
 * mistake limit; Practice has no limit and unlimited hints. Undo/redo never revert mistakes or
 * hints, and never touch givens or hinted cells.
 */
import {
  CELLS,
  PEERS,
  bit,
  candidatesOf,
  parseGrid,
  solveUnique,
  type Grid,
} from "./solver.js";
import {
  SUDOKU_HISTORY_LIMIT,
  sudokuLevel,
  sudokuScore,
  type SudokuCheckMode,
  type SudokuLevel,
  type SudokuMode,
  type SudokuScoreBreakdown,
} from "./config.js";

export const SUDOKU_ACTIONS = ["value", "erase", "note", "hint", "undo", "redo", "check", "autoNotes", "quit"] as const;
export type SudokuAction = (typeof SUDOKU_ACTIONS)[number];

export interface SudokuEvent {
  /** Game time in ms since the start (pauses excluded). */
  t: number;
  action: SudokuAction;
  cell?: number;
  digit?: number;
}

export interface SudokuSettings {
  /** 81 characters, "0" = empty. */
  puzzle: string;
  difficulty: number;
  mode: SudokuMode;
  checkMode: SudokuCheckMode;
  /** Placing a digit removes it from the notes of the cell's peers. */
  autoRemoveNotes: boolean;
}

export interface SudokuStats {
  difficulty: number;
  level: number;
  mode: SudokuMode;
  checkMode: SudokuCheckMode;
  over: boolean;
  won: boolean;
  lost: boolean;
  /** Ended by the mistake limit. */
  mistakeLimitReached: boolean;
  mistakes: number;
  hintsUsed: number;
  moves: number;
  checks: number;
  undos: number;
  givens: number;
  filled: number;
  durationMs: number;
  gameTimeMs: number;
  score: number;
  scoreBreakdown: SudokuScoreBreakdown;
}

interface CellChange {
  cell: number;
  value: [number, number];
  notes: [number, number];
}

type CellKind = "given" | "hint" | "user";

export class SudokuGame {
  readonly settings: SudokuSettings;
  readonly config: SudokuLevel;
  readonly givens: Grid;
  readonly solution: Grid;
  readonly values: number[];
  readonly notes: number[];
  readonly kind: CellKind[];
  readonly events: SudokuEvent[] = [];

  mistakes = 0;
  hintsUsed = 0;
  moves = 0;
  checks = 0;
  undos = 0;
  over = false;
  won = false;
  lost = false;
  mistakeLimitReached = false;
  /** Latest known game time (ms). */
  t = 0;
  endedAt: number | null = null;
  /** Cells currently marked wrong (instant: any wrong value; onDemand: wrong values found by Check). */
  private checkedWrong = new Map<number, number>();
  private countedMistakes = new Set<number>();
  private undoStack: CellChange[][] = [];
  private redoStack: CellChange[][] = [];

  constructor(settings: SudokuSettings) {
    this.settings = settings;
    this.config = sudokuLevel(settings.difficulty);
    this.givens = parseGrid(settings.puzzle);
    const solution = solveUnique(this.givens);
    if (!solution) throw new Error("Puzzle must have exactly one solution");
    this.solution = solution;
    this.values = this.givens.slice();
    this.notes = new Array<number>(CELLS).fill(0);
    this.kind = this.givens.map((d) => (d ? "given" : "user"));
  }

  get ranked(): boolean {
    return this.settings.mode !== "practice";
  }
  get mistakeLimit(): number | null {
    return this.ranked ? this.config.mistakeLimit : null;
  }
  get hintLimit(): number {
    return this.ranked ? this.config.hints : Infinity;
  }
  get hintsLeft(): number {
    return Math.max(0, this.hintLimit - this.hintsUsed);
  }
  get canUndo(): boolean {
    return !this.over && this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return !this.over && this.redoStack.length > 0;
  }
  get elapsedMs(): number {
    return this.endedAt ?? this.t;
  }
  get filled(): number {
    return this.values.reduce((n, d) => n + (d ? 1 : 0), 0);
  }

  isLocked(cell: number): boolean {
    return this.kind[cell] !== "user";
  }
  isGiven(cell: number): boolean {
    return this.kind[cell] === "given";
  }
  isHinted(cell: number): boolean {
    return this.kind[cell] === "hint";
  }

  /** Is the cell shown as an error right now? */
  isError(cell: number): boolean {
    const v = this.values[cell]!;
    if (!v || this.isLocked(cell)) return false;
    if (this.settings.checkMode === "instant") return v !== this.solution[cell];
    return this.checkedWrong.get(cell) === v;
  }

  /** How many of each digit can still be placed (index = digit, 0 unused). */
  remainingByDigit(): number[] {
    const left = new Array<number>(10).fill(9);
    left[0] = 0;
    for (const d of this.values) if (d) left[d]!--;
    return left;
  }

  /** Board full but not correct (only possible with on-demand checking). */
  get fullButWrong(): boolean {
    return !this.over && this.values.every((d) => d !== 0);
  }

  /** Where a hint would go: the given cell when it can take one, else the first open cell. */
  hintTarget(preferred: number | null): number | null {
    const can = (c: number) => !this.isLocked(c) && this.values[c] !== this.solution[c];
    if (preferred !== null && preferred >= 0 && preferred < CELLS && can(preferred)) return preferred;
    // Prefer a wrong value, then the empty cell with the fewest candidates.
    for (let c = 0; c < CELLS; c++) if (can(c) && this.values[c]) return c;
    const cand = candidatesOf(this.values.map((v, c) => (v === this.solution[c] ? v : 0)));
    let best: number | null = null;
    let bestN = 10;
    for (let c = 0; c < CELLS; c++) {
      if (!can(c)) continue;
      let n = 0;
      for (let m = cand[c]!; m; m &= m - 1) n++;
      if (n < bestN) { bestN = n; best = c; }
    }
    return best;
  }

  /** Advances the clock (for the timer display); true when the shown second changed. */
  advance(t: number): boolean {
    if (this.over || t <= this.t) return false;
    const changed = Math.floor(t / 1000) !== Math.floor(this.t / 1000);
    this.t = t;
    return changed;
  }

  /**
   * Applies one player input at game time `t`. Returns true when it was accepted (and logged);
   * rejected inputs change nothing and are not logged.
   */
  input(action: SudokuAction, t: number, cell?: number, digit?: number): boolean {
    if (this.over) return false;
    if (!Number.isFinite(t) || t < this.t) t = this.t;
    const ok = this.apply(action, cell, digit, t);
    if (!ok) return false;
    this.t = t;
    const ev: SudokuEvent = { t, action };
    if (cell !== undefined && needsCell(action)) ev.cell = cell;
    if (digit !== undefined && needsDigit(action)) ev.digit = digit;
    this.events.push(ev);
    this.afterMove(t);
    return true;
  }

  private apply(action: SudokuAction, cell: number | undefined, digit: number | undefined, t: number): boolean {
    const validCell = cell !== undefined && Number.isInteger(cell) && cell >= 0 && cell < CELLS;
    const validDigit = digit !== undefined && Number.isInteger(digit) && digit >= 1 && digit <= 9;
    switch (action) {
      case "value": return validCell && validDigit && this.placeValue(cell!, digit!);
      case "erase": return validCell && this.erase(cell!);
      case "note": return validCell && validDigit && this.toggleNote(cell!, digit!);
      case "hint": return validCell && this.hint(cell!);
      case "undo": return this.undo();
      case "redo": return this.redo();
      case "check": return this.check();
      case "autoNotes": return this.autoNotes();
      case "quit": this.end(false, t); return true;
    }
  }

  private placeValue(cell: number, digit: number): boolean {
    if (this.isLocked(cell) || this.values[cell] === digit) return false;
    const changes: CellChange[] = [this.change(cell, digit, 0)];
    if (this.settings.autoRemoveNotes) {
      for (const p of PEERS[cell]!) {
        if (!this.values[p] && this.notes[p]! & bit(digit)) changes.push(this.change(p, 0, this.notes[p]! & ~bit(digit)));
      }
    }
    this.commit(changes);
    this.moves++;
    if (this.settings.checkMode === "instant" && digit !== this.solution[cell]) this.countMistake(cell, digit);
    return true;
  }

  private erase(cell: number): boolean {
    if (this.isLocked(cell) || (!this.values[cell] && !this.notes[cell])) return false;
    this.commit([this.change(cell, 0, 0)]);
    this.moves++;
    return true;
  }

  private toggleNote(cell: number, digit: number): boolean {
    if (this.isLocked(cell) || this.values[cell]) return false;
    this.commit([this.change(cell, 0, this.notes[cell]! ^ bit(digit))]);
    return true;
  }

  private autoNotes(): boolean {
    const cand = candidatesOf(this.values);
    const changes: CellChange[] = [];
    for (let c = 0; c < CELLS; c++) {
      if (!this.values[c] && this.notes[c] !== cand[c]) changes.push(this.change(c, 0, cand[c]!));
    }
    if (changes.length === 0) return false;
    this.commit(changes);
    return true;
  }

  private hint(cell: number): boolean {
    if (this.hintsLeft <= 0 || this.isLocked(cell) || this.values[cell] === this.solution[cell]) return false;
    const digit = this.solution[cell]!;
    this.values[cell] = digit;
    this.notes[cell] = 0;
    this.kind[cell] = "hint";
    if (this.settings.autoRemoveNotes) for (const p of PEERS[cell]!) this.notes[p]! &= ~bit(digit);
    this.hintsUsed++;
    this.redoStack = [];
    return true;
  }

  private check(): boolean {
    if (this.settings.checkMode !== "onDemand") return false;
    this.checks++;
    for (let c = 0; c < CELLS; c++) {
      const v = this.values[c]!;
      if (!v || this.isLocked(c) || v === this.solution[c]) continue;
      this.checkedWrong.set(c, v);
      this.countMistake(c, v);
      if (this.over) break;
    }
    return true;
  }

  private undo(): boolean {
    const step = this.undoStack.pop();
    if (!step) return false;
    for (const ch of step) if (!this.isLocked(ch.cell)) this.set(ch.cell, ch.value[0], ch.notes[0]);
    this.redoStack.push(step);
    this.undos++;
    return true;
  }

  private redo(): boolean {
    const step = this.redoStack.pop();
    if (!step) return false;
    for (const ch of step) if (!this.isLocked(ch.cell)) this.set(ch.cell, ch.value[1], ch.notes[1]);
    this.undoStack.push(step);
    return true;
  }

  private change(cell: number, value: number, notes: number): CellChange {
    return { cell, value: [this.values[cell]!, value], notes: [this.notes[cell]!, notes] };
  }

  private commit(changes: CellChange[]): void {
    for (const ch of changes) this.set(ch.cell, ch.value[1], ch.notes[1]);
    this.undoStack.push(changes);
    if (this.undoStack.length > SUDOKU_HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack = [];
  }

  private set(cell: number, value: number, notes: number): void {
    this.values[cell] = value;
    this.notes[cell] = notes;
  }

  private countMistake(cell: number, digit: number): void {
    const key = cell * 10 + digit;
    if (this.countedMistakes.has(key)) return;
    this.countedMistakes.add(key);
    this.mistakes++;
  }

  private afterMove(t: number): void {
    if (this.over) return;
    if (this.values.every((v, c) => v === this.solution[c])) { this.end(true, t); return; }
    const limit = this.mistakeLimit;
    if (limit !== null && this.mistakes >= limit) {
      this.mistakeLimitReached = true;
      this.end(false, t);
    }
  }

  private end(won: boolean, t: number): void {
    this.over = true;
    this.won = won;
    this.lost = !won;
    this.endedAt = t;
    this.t = t;
    this.undoStack = [];
    this.redoStack = [];
  }

  stats(): SudokuStats {
    const durationMs = this.elapsedMs;
    const breakdown = sudokuScore({
      difficulty: this.config.level, mode: this.settings.mode, won: this.won,
      mistakes: this.mistakes, hintsUsed: this.hintsUsed, durationMs,
    });
    return {
      difficulty: this.config.level,
      level: this.config.level,
      mode: this.settings.mode,
      checkMode: this.settings.checkMode,
      over: this.over,
      won: this.won,
      lost: this.lost,
      mistakeLimitReached: this.mistakeLimitReached,
      mistakes: this.mistakes,
      hintsUsed: this.hintsUsed,
      moves: this.moves,
      checks: this.checks,
      undos: this.undos,
      givens: this.givens.filter((d) => d).length,
      filled: this.filled,
      durationMs,
      gameTimeMs: durationMs,
      score: breakdown.score,
      scoreBreakdown: breakdown,
    };
  }
}

const needsCell = (a: SudokuAction) => a === "value" || a === "erase" || a === "note" || a === "hint";
const needsDigit = (a: SudokuAction) => a === "value" || a === "note";

// --- Replay log ---------------------------------------------------------------------------

const CODES: Record<SudokuAction, string> = {
  value: "v", erase: "e", note: "n", hint: "h", undo: "u", redo: "r", check: "c", autoNotes: "a", quit: "q",
};
const ACTIONS = Object.fromEntries(Object.entries(CODES).map(([a, c]) => [c, a])) as Record<string, SudokuAction>;
const TOKEN_RE = /^([vnehurcaq])([0-9a-z]{0,3}):([0-9a-z]{1,8})$/;

/**
 * `<code><arg base36>:<delta ms base36>` joined by "." — arg = cell×10+digit for value/note,
 * the cell for erase/hint, empty otherwise (e.g. "v1x:2s.u:k").
 */
export const sudokuEventCodec = {
  alphabet: /^[vnehurcaq0-9a-z.:]*$/,
  encode(events: readonly SudokuEvent[]): string {
    let prev = 0;
    return events.map((e) => {
      const arg = needsDigit(e.action) ? e.cell! * 10 + e.digit! : needsCell(e.action) ? e.cell! : null;
      const token = `${CODES[e.action]}${arg === null ? "" : arg.toString(36)}:${(e.t - prev).toString(36)}`;
      prev = e.t;
      return token;
    }).join(".");
  },
  decode(encoded: string): SudokuEvent[] {
    if (encoded === "") return [];
    let t = 0;
    return encoded.split(".").map((token, i) => {
      const m = TOKEN_RE.exec(token);
      if (!m) throw new Error(`Invalid event token #${i}`);
      const action = ACTIONS[m[1]!]!;
      t += parseInt(m[3]!, 36);
      const ev: SudokuEvent = { t, action };
      if (needsCell(action)) {
        if (!m[2]) throw new Error(`Missing argument in token #${i}`);
        const arg = parseInt(m[2], 36);
        if (needsDigit(action)) { ev.cell = Math.floor(arg / 10); ev.digit = arg % 10; } else ev.cell = arg;
      } else if (m[2]) {
        throw new Error(`Unexpected argument in token #${i}`);
      }
      return ev;
    });
  },
};

/**
 * Rebuilds a game from its log (resume / verification). The client logs accepted inputs only,
 * so an input the engine rejects means the log was tampered with — it throws.
 */
export function restoreSudoku(settings: SudokuSettings, events: readonly SudokuEvent[]): SudokuGame {
  const game = new SudokuGame(settings);
  events.forEach((e, i) => {
    if (!game.input(e.action, e.t, e.cell, e.digit)) throw new Error(`Event #${i} breaks the game rules`);
  });
  return game;
}

/** Replays a log from scratch and returns the authoritative final stats. */
export const replaySudoku = (settings: SudokuSettings, events: readonly SudokuEvent[]): SudokuStats =>
  restoreSudoku(settings, events).stats();
