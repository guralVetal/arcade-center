/**
 * Sudoku grid primitives + the exact backtracking solver (MRV, bitmasks).
 *
 * A grid is 81 numbers in row-major order, 0 = empty. Candidates of a cell are a 9-bit mask
 * (bit d-1 set = digit d allowed). The solver always branches on the empty cell with the fewest
 * candidates (Minimum Remaining Values), which keeps even hard puzzles to a few hundred nodes.
 */

export type Grid = number[];

export const SIZE = 9;
export const CELLS = 81;
export const ALL_DIGITS = 0x1ff;

export const rowOf = (cell: number) => Math.floor(cell / 9);
export const colOf = (cell: number) => cell % 9;
export const boxOf = (cell: number) => Math.floor(rowOf(cell) / 3) * 3 + Math.floor(colOf(cell) / 3);

/** The 27 units (9 rows, 9 columns, 9 boxes), each a list of 9 cell indexes. */
export const UNITS: readonly (readonly number[])[] = (() => {
  const units: number[][] = [];
  for (let r = 0; r < 9; r++) units.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
  for (let c = 0; c < 9; c++) units.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
  for (let b = 0; b < 9; b++) {
    const r0 = Math.floor(b / 3) * 3;
    const c0 = (b % 3) * 3;
    units.push(Array.from({ length: 9 }, (_, i) => (r0 + Math.floor(i / 3)) * 9 + c0 + (i % 3)));
  }
  return units;
})();
export const ROW_UNITS = UNITS.slice(0, 9);
export const COL_UNITS = UNITS.slice(9, 18);
export const BOX_UNITS = UNITS.slice(18, 27);

/** The 20 peers of every cell (same row, column or box). */
export const PEERS: readonly (readonly number[])[] = Array.from({ length: CELLS }, (_, cell) => {
  const set = new Set<number>();
  for (const u of [ROW_UNITS[rowOf(cell)]!, COL_UNITS[colOf(cell)]!, BOX_UNITS[boxOf(cell)]!]) {
    for (const p of u) if (p !== cell) set.add(p);
  }
  return [...set];
});

export const bit = (digit: number) => 1 << (digit - 1);
export const popcount = (mask: number): number => {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
};
/** Digits contained in a mask, ascending. */
export const digitsOf = (mask: number): number[] => {
  const out: number[] = [];
  for (let d = 1; d <= 9; d++) if (mask & bit(d)) out.push(d);
  return out;
};
const lowestDigit = (mask: number) => 32 - Math.clz32(mask & -mask);

export const parseGrid = (s: string): Grid => {
  if (!/^[0-9.]{81}$/.test(s)) throw new Error("A grid is 81 characters of 0-9 or '.'");
  return [...s].map((ch) => (ch === "." ? 0 : Number(ch)));
};
export const gridToString = (g: readonly number[]): string => g.map((d) => String(d)).join("");
export const countGivens = (g: readonly number[]): number => g.reduce((n, d) => n + (d ? 1 : 0), 0);

/** Candidates of every cell from the placed digits (0 for filled cells). */
export function candidatesOf(grid: readonly number[]): number[] {
  const rows = new Array<number>(9).fill(0);
  const cols = new Array<number>(9).fill(0);
  const boxes = new Array<number>(9).fill(0);
  for (let i = 0; i < CELLS; i++) {
    const d = grid[i]!;
    if (!d) continue;
    rows[rowOf(i)]! |= bit(d);
    cols[colOf(i)]! |= bit(d);
    boxes[boxOf(i)]! |= bit(d);
  }
  return Array.from({ length: CELLS }, (_, i) =>
    grid[i] ? 0 : ALL_DIGITS & ~(rows[rowOf(i)]! | cols[colOf(i)]! | boxes[boxOf(i)]!));
}

/** No digit repeats in any row, column or box (empty cells are ignored). */
export function isConsistent(grid: readonly number[]): boolean {
  for (const unit of UNITS) {
    let seen = 0;
    for (const c of unit) {
      const d = grid[c]!;
      if (!d) continue;
      if (d < 1 || d > 9 || seen & bit(d)) return false;
      seen |= bit(d);
    }
  }
  return true;
}

/** A completely filled, rule-abiding grid. */
export const isSolvedGrid = (grid: readonly number[]): boolean =>
  grid.length === CELLS && grid.every((d) => d >= 1 && d <= 9) && isConsistent(grid);

/** Cells whose digit clashes with a peer holding the same digit. */
export function conflictingCells(grid: readonly number[]): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < CELLS; i++) {
    const d = grid[i]!;
    if (!d) continue;
    for (const p of PEERS[i]!) if (grid[p] === d) { out.add(i); break; }
  }
  return out;
}

export interface SearchOptions {
  /** Stop after this many solutions (2 is enough to prove non-uniqueness). */
  limit: number;
  /** Order in which a branch tries its candidates (random order → random full grids). */
  order?: (mask: number) => number[];
  /** Safety valve on the number of search nodes (throws when exceeded). */
  maxNodes?: number;
}

export interface SearchResult {
  count: number;
  /** The first solution found (null when there is none). */
  first: Grid | null;
  nodes: number;
}

/**
 * Backtracking with MRV over bitmasks. Returns how many solutions were found (≤ limit) and the
 * first one. Inconsistent input simply has 0 solutions.
 */
export function search(input: readonly number[], opts: SearchOptions): SearchResult {
  const grid = input.slice();
  const rows = new Array<number>(9).fill(0);
  const cols = new Array<number>(9).fill(0);
  const boxes = new Array<number>(9).fill(0);
  const empty: number[] = [];
  for (let i = 0; i < CELLS; i++) {
    const d = grid[i]!;
    if (!d) { empty.push(i); continue; }
    const b = bit(d);
    if (rows[rowOf(i)]! & b || cols[colOf(i)]! & b || boxes[boxOf(i)]! & b) return { count: 0, first: null, nodes: 0 };
    rows[rowOf(i)]! |= b;
    cols[colOf(i)]! |= b;
    boxes[boxOf(i)]! |= b;
  }
  let count = 0;
  let first: Grid | null = null;
  let nodes = 0;
  const maxNodes = opts.maxNodes ?? 5_000_000;

  const recurse = (depth: number): boolean => {
    if (depth === empty.length) {
      count++;
      if (!first) first = grid.slice();
      return count >= opts.limit;
    }
    if (++nodes > maxNodes) throw new Error("Sudoku search exceeded its node budget");
    // MRV: bring the most constrained remaining cell to position `depth`.
    let best = depth;
    let bestMask = 0;
    let bestCount = 10;
    for (let k = depth; k < empty.length; k++) {
      const c = empty[k]!;
      const mask = ALL_DIGITS & ~(rows[rowOf(c)]! | cols[colOf(c)]! | boxes[boxOf(c)]!);
      const n = popcount(mask);
      if (n < bestCount) {
        bestCount = n; best = k; bestMask = mask;
        if (n <= 1) break;
      }
    }
    if (bestCount === 0) return false;
    [empty[depth], empty[best]] = [empty[best]!, empty[depth]!];
    const cell = empty[depth]!;
    const r = rowOf(cell), c = colOf(cell), b = boxOf(cell);
    const digits = opts.order ? opts.order(bestMask) : null;
    let mask = bestMask;
    for (let k = 0; digits ? k < digits.length : mask; k++) {
      const d = digits ? digits[k]! : lowestDigit(mask);
      if (!digits) mask &= mask - 1;
      const bb = bit(d);
      grid[cell] = d;
      rows[r]! |= bb; cols[c]! |= bb; boxes[b]! |= bb;
      const stop = recurse(depth + 1);
      rows[r]! &= ~bb; cols[c]! &= ~bb; boxes[b]! &= ~bb;
      grid[cell] = 0;
      if (stop) return true;
    }
    [empty[depth], empty[best]] = [empty[best]!, empty[depth]!];
    return false;
  };
  recurse(0);
  return { count, first, nodes };
}

/** Number of solutions, but never searches past `limit` (default 2: "0, 1 or many"). */
export const countSolutions = (grid: readonly number[], limit = 2): number => search(grid, { limit }).count;

/** The solution when the puzzle has exactly one, otherwise null. */
export function solveUnique(grid: readonly number[]): Grid | null {
  const res = search(grid, { limit: 2 });
  return res.count === 1 ? res.first : null;
}

/** Any solution (or null when unsolvable). */
export const solve = (grid: readonly number[]): Grid | null => search(grid, { limit: 1 }).first;
