import {
  MemoryResultInput,
  MemorySessionInput,
  memoryEventCodec,
  replayMemory,
  type MemoryStats,
} from "@pkg/shared";
import { sql } from "drizzle-orm";
import { schema } from "@pkg/db";
import { BadRequestError } from "../../lib/http-errors.js";
import type { GameDefinition, SessionForVerification, VerifiedResult } from "./registry.js";
import { assertClaimsMatch, assertReplayFinished, decodeReplayLog } from "./verify.js";
import {
  avgDetailWhere,
  avgDurationWhere,
  countDifficultiesWhere,
  countWhere,
  detailTrue,
  maxDetail,
  minDetailWhere,
  minDurationWhere,
  sumDetail,
} from "./details-sql.js";

/** Sustained card flips per second beyond this are not human. */
export const MEMORY_MAX_INPUTS_PER_SECOND = 15;

export function verifyMemoryResult(session: SessionForVerification, body: unknown, now: Date): VerifiedResult {
  const input = MemoryResultInput.parse(body);
  // The stored settings only ever hold a ranked mode (Practice gets no session), so a Practice
  // game can't be submitted.
  const settings = MemorySessionInput.parse(session.settings);
  const events = decodeReplayLog(memoryEventCodec, input.events, session, now, MEMORY_MAX_INPUTS_PER_SECOND);

  // The deck comes from the server's seed, so the replay recomputes pairs, moves, misses, combo,
  // hints, timer and score; the client only supplies which cards it opened and when. Any action
  // the rules forbid at that moment (third card, re-opening a card, extra hint) voids the log.
  let stats: MemoryStats;
  try {
    stats = replayMemory({ seed: session.seed, ...settings }, events);
  } catch {
    throw new BadRequestError("BAD_REQUEST", "Event log breaks the game rules");
  }
  assertReplayFinished({ over: stats.over, durationMs: stats.gameTimeMs }, session, now);
  assertClaimsMatch(input.claimed, stats);

  return {
    score: stats.score,
    level: stats.level,
    linesCleared: 0,
    difficulty: stats.difficulty,
    durationSeconds: Math.round(stats.durationMs / 1000),
    details: {
      mode: settings.mode,
      theme: settings.theme,
      difficulty: stats.difficulty,
      rows: stats.rows,
      cols: stats.cols,
      cards: stats.cards,
      pairs: stats.pairs,
      won: stats.won,
      durationMs: stats.durationMs,
      moves: stats.moves,
      matches: stats.matches,
      misses: stats.misses,
      maxCombo: stats.maxCombo,
      hintsUsed: stats.hintsUsed,
      pairPoints: stats.scoreBreakdown.pairPoints,
      comboPoints: stats.scoreBreakdown.comboPoints,
      speedBonus: stats.scoreBreakdown.speedBonus,
      accuracyBonus: stats.scoreBreakdown.accuracyBonus,
      perfectBonus: stats.scoreBreakdown.perfectBonus,
      hintPenalty: stats.scoreBreakdown.hintPenalty,
      inputs: events.length,
    },
  };
}

const won = detailTrue("won");
const wonWithoutHints = sql<boolean>`(${won} and coalesce((${schema.gameResults.details}->>'hintsUsed')::int, 0) = 0)`;

export const memoryDefinition: GameDefinition = {
  code: "memory",
  parseSessionSettings: (body) => MemorySessionInput.parse(body),
  verifyResult: verifyMemoryResult,
  extraStats: {
    wins: countWhere(won),
    bestWinSeconds: minDurationWhere(won),
    averageWinSeconds: avgDurationWhere(won),
    minMoves: minDetailWhere("moves", won),
    averageMoves: avgDetailWhere("moves", won),
    pairsFound: sumDetail("matches"),
    maxCombo: maxDetail("maxCombo"),
    hintsUsed: sumDetail("hintsUsed"),
    winsNoHints: countWhere(wonWithoutHints),
    levelsWon: countDifficultiesWhere(won),
  },
  leaderboardExtras: {
    bestTime: minDurationWhere(won),
    minMoves: minDetailWhere("moves", won),
    wins: countWhere(won),
    maxCombo: maxDetail("maxCombo"),
  },
  // Only finished (won) games rank; equal scores are split by time, then by moves. Boards
  // differ per level, so the leaderboard is read per difficulty.
  rankFilter: won,
  rankTieBreakers: ["bestTime", "minMoves"],
  progression: {
    won,
    perfect: sql<boolean>`(${won} and coalesce((${schema.gameResults.details}->>'misses')::int, 0) = 0)`,
    record: { metric: "score", perDifficulty: true, eligible: won },
  },
};
