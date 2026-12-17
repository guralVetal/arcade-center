/**
 * Human-style logical solver used to grade puzzles (and to explain hints).
 *
 * It repeatedly applies the easiest technique that makes progress, restarting from the easiest
 * after every step, exactly like a person would. The hardest technique a puzzle *needs* is its
 * difficulty tier — not the number of givens. Every technique is sound, so whenever the
 * analyzer solves a puzzle the solution is necessarily unique.
 */
import {
  ALL_DIGITS,
  BOX_UNITS,
  CELLS,
  COL_UNITS,
  PEERS,
  ROW_UNITS,
  UNITS,
  bit,
  boxOf,
  candidatesOf,
  colOf,
  digitsOf,
  popcount,
  rowOf,
} from "./solver.js";

export const TECHNIQUES = {
  nakedSingle: { tier: 1, title: "Naked Single" },
  hiddenSingle: { tier: 2, title: "Hidden Single" },
  pointing: { tier: 3, title: "Pointing Pair" },
  claiming: { tier: 3, title: "Box/Line Reduction" },
  nakedPair: { tier: 4, title: "Naked Pair" },
  hiddenPair: { tier: 4, title: "Hidden Pair" },
  nakedTriple: { tier: 5, title: "Naked Triple" },
  hiddenTriple: { tier: 5, title: "Hidden Triple" },
  xWing: { tier: 5, title: "X-Wing" },
} as const;
export type Technique = keyof typeof TECHNIQUES;
export const MAX_TIER = 5;

export interface AnalysisResult {
  solved: boolean;
  /** Hardest tier that was needed (0 for an already solved grid). */
  maxTier: number;
  /** How many times each technique was applied. */
  techniques: Partial<Record<Technique, number>>;
  /** Total deduction steps. */
  steps: number;
  /** The grid as far as logic got. */
  grid: number[];
}

interface State {
  grid: number[];
  cand: number[];
}

const place = (s: State, cell: number, d: number) => {
  s.grid[cell] = d;
  s.cand[cell] = 0;
  const b = bit(d);
  for (const p of PEERS[cell]!) s.cand[p]! &= ~b;
};

/** Removes `mask` from the given cells; true when anything changed. */
const eliminate = (s: State, cells: Iterable<number>, mask: number): boolean => {
  let changed = false;
  for (const c of cells) {
    if (s.cand[c]! & mask) { s.cand[c]! &= ~mask; changed = true; }
  }
  return changed;
};

const emptyCells = (s: State, unit: readonly number[]) => unit.filter((c) => s.grid[c] === 0);

function nakedSingle(s: State): boolean {
  for (let c = 0; c < CELLS; c++) {
    if (s.grid[c] === 0 && popcount(s.cand[c]!) === 1) {
      place(s, c, digitsOf(s.cand[c]!)[0]!);
      return true;
    }
  }
  return false;
}

function hiddenSingle(s: State): boolean {
  for (const unit of UNITS) {
    for (let d = 1; d <= 9; d++) {
      const b = bit(d);
      let where = -1;
      let n = 0;
      for (const c of unit) if (s.cand[c]! & b) { where = c; if (++n > 1) break; }
      if (n === 1) { place(s, where, d); return true; }
    }
  }
  return false;
}

function pointing(s: State): boolean {
  for (const box of BOX_UNITS) {
    for (let d = 1; d <= 9; d++) {
      const cells = box.filter((c) => s.cand[c]! & bit(d));
      if (cells.length < 2) continue;
      const r = rowOf(cells[0]!);
      if (cells.every((c) => rowOf(c) === r) && eliminate(s, ROW_UNITS[r]!.filter((c) => !box.includes(c)), bit(d))) return true;
      const k = colOf(cells[0]!);
      if (cells.every((c) => colOf(c) === k) && eliminate(s, COL_UNITS[k]!.filter((c) => !box.includes(c)), bit(d))) return true;
    }
  }
  return false;
}

function claiming(s: State): boolean {
  for (const line of [...ROW_UNITS, ...COL_UNITS]) {
    for (let d = 1; d <= 9; d++) {
      const cells = line.filter((c) => s.cand[c]! & bit(d));
      if (cells.length < 2) continue;
      const b = boxOf(cells[0]!);
      if (cells.every((c) => boxOf(c) === b) && eliminate(s, BOX_UNITS[b]!.filter((c) => !line.includes(c)), bit(d))) return true;
    }
  }
  return false;
}

/** k cells of a unit whose candidates together are exactly k digits → those digits leave the rest. */
function nakedSubset(s: State, k: number): boolean {
  for (const unit of UNITS) {
    const cells = emptyCells(s, unit).filter((c) => popcount(s.cand[c]!) <= k);
    const all = emptyCells(s, unit);
    if (all.length <= k) continue;
    for (const combo of combinations(cells, k)) {
      const mask = combo.reduce((m, c) => m | s.cand[c]!, 0);
      if (popcount(mask) !== k) continue;
      if (eliminate(s, all.filter((c) => !combo.includes(c)), mask)) return true;
    }
  }
  return false;
}

/** k digits of a unit that fit only into the same k cells → those cells hold nothing else. */
function hiddenSubset(s: State, k: number): boolean {
  for (const unit of UNITS) {
    const all = emptyCells(s, unit);
    if (all.length <= k) continue;
    const positions = new Map<number, number[]>();
    for (let d = 1; d <= 9; d++) {
      const where = all.filter((c) => s.cand[c]! & bit(d));
      if (where.length >= 2 && where.length <= k) positions.set(d, where);
    }
    for (const digits of combinations([...positions.keys()], k)) {
      const cells = new Set(digits.flatMap((d) => positions.get(d)!));
      if (cells.size !== k) continue;
      const keep = digits.reduce((m, d) => m | bit(d), 0);
      if (eliminate(s, cells, ALL_DIGITS & ~keep)) return true;
    }
  }
  return false;
}

function xWing(s: State): boolean {
  for (const [lines, cross] of [[ROW_UNITS, colOf], [COL_UNITS, rowOf]] as const) {
    const other = lines === ROW_UNITS ? COL_UNITS : ROW_UNITS;
    for (let d = 1; d <= 9; d++) {
      const b = bit(d);
      const pairs: { line: number; at: [number, number] }[] = [];
      lines.forEach((line, i) => {
        const cells = line.filter((c) => s.cand[c]! & b);
        if (cells.length === 2) pairs.push({ line: i, at: [cross(cells[0]!), cross(cells[1]!)] });
      });
      for (let i = 0; i < pairs.length; i++) {
        for (let j = i + 1; j < pairs.length; j++) {
          const a = pairs[i]!, z = pairs[j]!;
          if (a.at[0] !== z.at[0] || a.at[1] !== z.at[1]) continue;
          const inWing = new Set([...lines[a.line]!, ...lines[z.line]!]);
          const targets = [...other[a.at[0]]!, ...other[a.at[1]]!].filter((c) => !inWing.has(c));
          if (eliminate(s, targets, b)) return true;
        }
      }
    }
  }
  return false;
}

function* combinations<T>(items: readonly T[], k: number, start = 0, acc: T[] = []): Generator<T[]> {
  if (acc.length === k) { yield acc.slice(); return; }
  for (let i = start; i <= items.length - (k - acc.length); i++) {
    acc.push(items[i]!);
    yield* combinations(items, k, i + 1, acc);
    acc.pop();
  }
}

const STEPS: readonly [Technique, (s: State) => boolean][] = [
  ["nakedSingle", nakedSingle],
  ["hiddenSingle", hiddenSingle],
  ["pointing", pointing],
  ["claiming", claiming],
  ["nakedPair", (s) => nakedSubset(s, 2)],
  ["hiddenPair", (s) => hiddenSubset(s, 2)],
  ["nakedTriple", (s) => nakedSubset(s, 3)],
  ["hiddenTriple", (s) => hiddenSubset(s, 3)],
  ["xWing", xWing],
];

/**
 * Solves as far as techniques up to `maxTier` allow. A puzzle with a contradiction (an empty
 * cell without candidates) is reported as unsolved.
 */
export function analyze(puzzle: readonly number[], maxTier = MAX_TIER): AnalysisResult {
  const s: State = { grid: puzzle.slice(), cand: candidatesOf(puzzle) };
  const techniques: Partial<Record<Technique, number>> = {};
  let hardest = 0;
  let steps = 0;
  const allowed = STEPS.filter(([t]) => TECHNIQUES[t].tier <= maxTier);
  for (;;) {
    if (s.grid.every((d) => d !== 0)) break;
    if (s.grid.some((d, c) => d === 0 && s.cand[c] === 0)) break;
    const step = allowed.find(([, apply]) => apply(s));
    if (!step) break;
    const t = step[0];
    techniques[t] = (techniques[t] ?? 0) + 1;
    hardest = Math.max(hardest, TECHNIQUES[t].tier);
    steps++;
  }
  return { solved: s.grid.every((d) => d !== 0), maxTier: hardest, techniques, steps, grid: s.grid };
}

/**
 * The easiest next logical step for the current board (used to explain a hint): a cell that can
 * be filled by a single, or null when the position needs more than singles.
 */
export function nextSingle(grid: readonly number[]): { cell: number; digit: number; technique: Technique } | null {
  const s: State = { grid: grid.slice(), cand: candidatesOf(grid) };
  for (let c = 0; c < CELLS; c++) {
    if (s.grid[c] === 0 && popcount(s.cand[c]!) === 1) return { cell: c, digit: digitsOf(s.cand[c]!)[0]!, technique: "nakedSingle" };
  }
  for (const unit of UNITS) {
    for (let d = 1; d <= 9; d++) {
      const where = unit.filter((c) => s.cand[c]! & bit(d));
      if (where.length === 1) return { cell: where[0]!, digit: d, technique: "hiddenSingle" };
    }
  }
  return null;
}
