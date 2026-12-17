/**
 * Seeded Sudoku generator.
 *
 * 1. A random full grid: backtracking (MRV) with a shuffled candidate order, then validity-
 *    preserving symmetries (digit relabelling, row/column swaps within bands/stacks, band/stack
 *    swaps, transposition).
 * 2. Givens are removed in random order. A removal is kept only when the puzzle is still
 *    solvable by the logical analyzer with techniques up to the level's maximum tier — which
 *    also proves the solution is unique (sound deductions only).
 * 3. The result must *need* the level's minimum tier and fit its range of givens; otherwise the
 *    attempt is repeated with the next RNG state.
 * 4. Before returning, the independent backtracking counter confirms exactly one solution.
 *
 * Everything depends only on the seed (attempt budget, not wall time), so the server and every
 * player get the same puzzle for the same seed — that is what makes Daily Sudoku shared.
 */
import { createRng } from "../cube-lines/engine.js";
import { analyze, type Technique } from "./analyzer.js";
import { CELLS, countGivens, countSolutions, digitsOf, search, type Grid } from "./solver.js";
import { sudokuLevel } from "./config.js";

export type Rng = () => number;

export const shuffle = <T>(items: T[], rng: Rng): T[] => {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
};

/** A random complete, valid grid. */
export function generateFullGrid(rng: Rng): Grid {
  const res = search(new Array<number>(CELLS).fill(0), { limit: 1, order: (mask) => shuffle(digitsOf(mask), rng) });
  if (!res.first) throw new Error("Could not build a full grid");
  return applySymmetries(res.first, rng);
}

/** Shuffles a solved grid with transformations that keep it a valid Sudoku. */
export function applySymmetries(grid: readonly number[], rng: Rng): Grid {
  const relabel = [0, ...shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng)];
  const order = () => shuffle([0, 1, 2], rng).flatMap((band) => shuffle([0, 1, 2], rng).map((r) => band * 3 + r));
  const rows = order();
  const cols = order();
  const transpose = rng() < 0.5;
  const out = new Array<number>(CELLS);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const [sr, sc] = transpose ? [cols[c]!, rows[r]!] : [rows[r]!, cols[c]!];
      out[r * 9 + c] = relabel[grid[sr * 9 + sc]!]!;
    }
  }
  return out;
}

export interface GeneratedPuzzle {
  puzzle: Grid;
  solution: Grid;
  difficulty: number;
  givens: number;
  /** Hardest technique tier the puzzle needs. */
  tier: number;
  techniques: Partial<Record<Technique, number>>;
  seed: number;
  attempts: number;
}

export interface GenerateOptions {
  seed: number;
  difficulty: number;
  /** Attempt budget (deterministic). */
  maxAttempts?: number;
}

/** Removes givens while the puzzle stays logically solvable within `maxTier`. */
function carve(solution: Grid, rng: Rng, maxTier: number, targetGivens: number): Grid {
  const puzzle = solution.slice();
  let givens = CELLS;
  for (const cell of shuffle(Array.from({ length: CELLS }, (_, i) => i), rng)) {
    if (givens <= targetGivens) break;
    const keep = puzzle[cell]!;
    puzzle[cell] = 0;
    if (analyze(puzzle, maxTier).solved) givens--;
    else puzzle[cell] = keep;
  }
  return puzzle;
}

/**
 * The generator as a sequence of attempts: each `yield` ends one attempt (~a few ms, up to
 * ~30 ms for Expert), so callers can hand control back to the event loop between attempts.
 */
export function* sudokuGeneration({ seed, difficulty, maxAttempts = 400 }: GenerateOptions): Generator<number, GeneratedPuzzle> {
  const level = sudokuLevel(difficulty);
  const rng = createRng(seed);
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const solution = generateFullGrid(rng);
    const target = level.minGivens + Math.floor(rng() * (level.maxGivens - level.minGivens + 1));
    const puzzle = carve(solution, rng, level.maxTier, target);
    const givens = countGivens(puzzle);
    const analysis = givens >= level.minGivens && givens <= level.maxGivens ? analyze(puzzle, level.maxTier) : null;
    // Independent proof of uniqueness (the analyzer already implies it).
    if (analysis && analysis.solved && analysis.maxTier >= level.minTier && countSolutions(puzzle, 2) === 1) {
      return {
        puzzle, solution, difficulty: level.level, givens, tier: analysis.maxTier,
        techniques: analysis.techniques, seed, attempts: attempt,
      };
    }
    yield attempt;
  }
  throw new Error(`No ${level.name} puzzle within ${maxAttempts} attempts (seed ${seed})`);
}

/** Synchronous generation (tests, small levels). */
export function generateSudoku(opts: GenerateOptions): GeneratedPuzzle {
  const it = sudokuGeneration(opts);
  for (;;) {
    const step = it.next();
    if (step.done) return step.value;
  }
}

/** setTimeout(0) without depending on DOM/Node typings (the package targets both). */
const defaultYield = () => new Promise<void>((resolve) => {
  (globalThis as unknown as { setTimeout(fn: () => void, ms: number): unknown }).setTimeout(resolve, 0);
});

/**
 * Non-blocking generation: yields to the event loop between attempts, so neither the server
 * nor the browser UI freezes while an Expert puzzle is searched. Same result as the sync one.
 */
export async function generateSudokuAsync(
  opts: GenerateOptions, yieldNow: () => Promise<void> = defaultYield,
): Promise<GeneratedPuzzle> {
  const it = sudokuGeneration(opts);
  for (;;) {
    const step = it.next();
    if (step.done) return step.value;
    await yieldNow();
  }
}
