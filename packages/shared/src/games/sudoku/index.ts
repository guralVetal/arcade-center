/** Public Sudoku API (prefixed names — the package root re-exports every game). */
export {
  SudokuGame,
  sudokuEventCodec,
  restoreSudoku,
  replaySudoku,
  SUDOKU_ACTIONS,
  type SudokuAction,
  type SudokuEvent,
  type SudokuSettings,
  type SudokuStats,
} from "./engine.js";
export * from "./config.js";
export { generateSudoku, generateSudokuAsync, sudokuGeneration, type GeneratedPuzzle as GeneratedSudoku } from "./generator.js";
export {
  analyze as analyzeSudoku,
  nextSingle as sudokuNextSingle,
  TECHNIQUES as SUDOKU_TECHNIQUES,
  type Technique as SudokuTechnique,
  type AnalysisResult as SudokuAnalysis,
} from "./analyzer.js";
export {
  countSolutions as countSudokuSolutions,
  solveUnique as solveSudokuUnique,
  solve as solveSudoku,
  candidatesOf as sudokuCandidates,
  conflictingCells as sudokuConflicts,
  isSolvedGrid as isSolvedSudoku,
  isConsistent as isSudokuConsistent,
  parseGrid as parseSudoku,
  gridToString as sudokuToString,
  digitsOf as sudokuDigits,
  PEERS as SUDOKU_PEERS,
  rowOf as sudokuRowOf,
  colOf as sudokuColOf,
  boxOf as sudokuBoxOf,
} from "./solver.js";
export { SUDOKU_ACHIEVEMENTS } from "./achievements.js";
