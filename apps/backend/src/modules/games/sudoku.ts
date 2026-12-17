import { sql } from "drizzle-orm";
import { schema } from "@pkg/db";
import {
  SudokuResultInput,
  SudokuSessionInput,
  SudokuStoredSettings,
  generateSudokuAsync,
  restoreSudoku,
  sudokuDailyDifficulty,
  sudokuDailySeed,
  sudokuEventCodec,
  sudokuToString,
  utcDateKey,
  type GeneratedSudoku,
  type SudokuGame,
  type SudokuSettings,
} from "@pkg/shared";
import { BadRequestError, ConflictError } from "../../lib/http-errors.js";
import type { GameDefinition, PrepareSessionContext, SessionForVerification, VerifiedResult } from "./registry.js";
import { DURATION_TOLERANCE_MS, assertClaimsMatch, assertReplayFinished, decodeReplayLog, sessionWallMs } from "./verify.js";
import { avgDetail, avgDurationWhere, countWhere, detailTrue, minDurationWhere, sumDetail } from "./details-sql.js";

/** A person taps digits quickly, but not faster than this sustained. */
export const SUDOKU_MAX_INPUTS_PER_SECOND = 12;
/** Unfinished puzzles can be resumed (and submitted) for this long. */
export const SUDOKU_SESSION_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
/** A different seed is tried when a seed's attempt budget runs out (classic only). */
const GENERATION_RETRIES = 4;
const nextSeed = (seed: number) => (seed + 0x9e3779b9) >>> 0;

/** Hands the event loop back between generator attempts, so requests keep flowing. */
const yieldToLoop = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Generates with a seed, falling back to derived seeds (deterministic for a given start seed). */
export async function generateForSession(seed: number, difficulty: number): Promise<{ seed: number; puzzle: GeneratedSudoku }> {
  let s = seed;
  for (let i = 0; ; i++) {
    try {
      return { seed: s, puzzle: await generateSudokuAsync({ seed: s, difficulty }, yieldToLoop) };
    } catch (e) {
      if (i >= GENERATION_RETRIES) throw e;
      s = nextSeed(s);
    }
  }
}

/** Daily puzzles are generated once per day and shared by every player (in-flight included). */
const dailyCache = new Map<string, Promise<{ seed: number; puzzle: GeneratedSudoku }>>();
export function dailyPuzzle(dateKey: string): Promise<{ seed: number; puzzle: GeneratedSudoku }> {
  let p = dailyCache.get(dateKey);
  if (!p) {
    p = generateForSession(sudokuDailySeed(dateKey), sudokuDailyDifficulty(dateKey));
    p.catch(() => dailyCache.delete(dateKey));
    dailyCache.set(dateKey, p);
    while (dailyCache.size > 3) dailyCache.delete(dailyCache.keys().next().value!);
  }
  return p;
}

const toStored = (input: ReturnType<typeof SudokuSessionInput.parse>, p: GeneratedSudoku, dailyDate?: string): SudokuStoredSettings => ({
  ...input,
  difficulty: p.difficulty,
  puzzle: sudokuToString(p.puzzle),
  givens: p.givens,
  tier: p.tier,
  ...(dailyDate ? { dailyDate } : {}),
});

/**
 * The server creates every ranked puzzle: Classic from the session's random seed, Daily from the
 * UTC date (same puzzle and difficulty for everybody). Only the givens are stored and sent; the
 * solution is recomputed when verifying. One Daily attempt per player and day.
 */
export async function prepareSudokuSession({ userId, seed, settings, now, q }: PrepareSessionContext) {
  const input = SudokuSessionInput.parse(settings);
  if (input.mode === "daily") {
    const date = utcDateKey(now);
    const previous = await q.findSessionsBySetting(userId, "sudoku", "dailyDate", date);
    if (previous.length > 0) {
      const status = previous[0]!.status;
      throw new ConflictError(
        status === "started" ? "Today's puzzle is already in progress — continue it"
          : status === "finished" ? "Today's puzzle is already completed"
            : "Today's attempt was already used",
      );
    }
    const daily = await dailyPuzzle(date);
    return { seed: daily.seed, settings: toStored(input, daily.puzzle, date) };
  }
  const generated = await generateForSession(seed, input.difficulty);
  return { seed: generated.seed, settings: toStored(input, generated.puzzle) };
}

const engineSettings = (stored: SudokuStoredSettings): SudokuSettings => ({
  puzzle: stored.puzzle,
  difficulty: stored.difficulty,
  mode: stored.mode,
  checkMode: stored.checkMode,
  autoRemoveNotes: stored.autoRemoveNotes,
});

const restore = (session: SessionForVerification, encoded: string, now: Date) => {
  const stored = SudokuStoredSettings.parse(session.settings);
  const events = decodeReplayLog(sudokuEventCodec, encoded, session, now, SUDOKU_MAX_INPUTS_PER_SECOND);
  let game: SudokuGame;
  try {
    game = restoreSudoku(engineSettings(stored), events);
  } catch {
    throw new BadRequestError("BAD_REQUEST", "Event log breaks the game rules");
  }
  return { game, stored, events };
};

export function verifySudokuResult(session: SessionForVerification, body: unknown, now: Date): VerifiedResult {
  const input = SudokuResultInput.parse(body);
  const { game, stored, events } = restore(session, input.events, now);
  const stats = game.stats();
  // Win, mistakes, hints, moves, time and score all come from the replay of the server's puzzle.
  assertReplayFinished({ over: stats.over, durationMs: stats.durationMs }, session, now);
  assertClaimsMatch(input.claimed, {
    score: stats.score, level: stats.level, durationMs: stats.durationMs, won: stats.won,
    mistakes: stats.mistakes, hintsUsed: stats.hintsUsed, moves: stats.moves,
  });

  return {
    score: stats.score,
    level: stats.level,
    linesCleared: 0,
    difficulty: stats.difficulty,
    durationSeconds: Math.round(stats.durationMs / 1000),
    details: {
      mode: stored.mode,
      checkMode: stored.checkMode,
      difficulty: stats.difficulty,
      ...(stored.dailyDate ? { dailyDate: stored.dailyDate } : {}),
      won: stats.won,
      mistakeLimitReached: stats.mistakeLimitReached,
      mistakes: stats.mistakes,
      hintsUsed: stats.hintsUsed,
      moves: stats.moves,
      checks: stats.checks,
      undos: stats.undos,
      givens: stats.givens,
      tier: stored.tier,
      durationMs: stats.durationMs,
      ...stats.scoreBreakdown,
      inputs: events.length,
    },
  };
}

export function restoreSudokuProgress(
  session: SessionForVerification, encoded: string, elapsedMs: number, now: Date,
): Record<string, unknown> {
  const { game, stored } = restore(session, encoded, now);
  if (game.over) throw new BadRequestError("BAD_REQUEST", "Game is finished — submit the result instead");
  if (elapsedMs < game.t || elapsedMs > sessionWallMs(session, now) + DURATION_TOLERANCE_MS) {
    throw new BadRequestError("BAD_REQUEST", "Implausible elapsed time");
  }
  const s = game.stats();
  return {
    difficulty: s.difficulty, mode: s.mode, filled: s.filled, givens: s.givens, mistakes: s.mistakes,
    hintsUsed: s.hintsUsed, moves: s.moves, durationMs: elapsedMs,
    ...(stored.dailyDate ? { dailyDate: stored.dailyDate } : {}),
  };
}

const r = schema.gameResults;
const detail = (key: string) => sql`(${r.details}->>${key})`;
export const sudokuWon = detailTrue("won");
const zeroDetail = (key: string) => sql<boolean>`coalesce(${detail(key)}::int, 0) = 0`;
const flawless = sql<boolean>`(${sudokuWon} and ${zeroDetail("mistakes")})`;
const isDaily = sql<boolean>`(${detail("mode")} = 'daily')`;

/**
 * Wins since the player's latest loss (the current streak). A correlated sub-select over the
 * same player's Sudoku results; evaluated with the totals right after a result is stored.
 */
const currentStreak = sql<number>`count(*) filter (where ${sudokuWon} and ${r.createdAt} > coalesce((
  select max(l.created_at) from game_results l
  where l.user_id = ${r.userId} and l.game_code = 'sudoku'
    and not coalesce((l.details->>'won')::boolean, false)
), '-infinity'::timestamptz))::int`;

export const sudokuDefinition: GameDefinition = {
  code: "sudoku",
  parseSessionSettings: (body) => SudokuSessionInput.parse(body),
  prepareSession: prepareSudokuSession,
  verifyResult: verifySudokuResult,
  extraStats: {
    wins: countWhere(sudokuWon),
    losses: countWhere(sql<boolean>`not ${sudokuWon}`),
    perfectWins: countWhere(flawless),
    noHintWins: countWhere(sql<boolean>`(${sudokuWon} and ${zeroDetail("hintsUsed")})`),
    expertWins: countWhere(sql<boolean>`(${sudokuWon} and ${r.difficulty} = 5)`),
    dailyPlayed: countWhere(isDaily),
    dailyWins: countWhere(sql<boolean>`(${sudokuWon} and ${isDaily})`),
    bestWinSeconds: minDurationWhere(sudokuWon),
    averageWinSeconds: avgDurationWhere(sudokuWon),
    averageMistakes: avgDetail("mistakes"),
    totalMistakes: sumDetail("mistakes"),
    totalHints: sumDetail("hintsUsed"),
    totalMoves: sumDetail("moves"),
    currentStreak,
  },
  leaderboardExtras: {
    wins: countWhere(sudokuWon),
    bestTime: minDurationWhere(sudokuWon),
    perfectWins: countWhere(flawless),
  },
  // Only solved puzzles rank; equal best scores are ordered by the faster time.
  rankFilter: sudokuWon,
  rankTieBreakers: ["bestTime"],
  sessionMaxAgeMs: SUDOKU_SESSION_MAX_AGE_MS,
  // Classic and Daily are separate slots: starting a Classic game never kills today's Daily.
  resumable: { restoreProgress: restoreSudokuProgress, slotKey: "mode" },
  progression: {
    won: sudokuWon,
    perfect: sql<boolean>`(${flawless} and ${zeroDetail("hintsUsed")})`,
    // Fastest solve per difficulty (and mode), solved puzzles only.
    record: { metric: "duration", perDifficulty: true, eligible: sudokuWon },
  },
};
