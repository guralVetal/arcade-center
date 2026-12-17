import { sql } from "drizzle-orm";
import { schema } from "@pkg/db";
import {
  MinesweeperResultInput,
  MinesweeperSessionInput,
  minesweeperEventCodec,
  replayMinesweeper,
} from "@pkg/shared";
import type { GameDefinition, SessionForVerification, VerifiedResult } from "./registry.js";
import { assertClaimsMatch, assertReplayFinished, decodeReplayLog } from "./verify.js";
import {
  avgDurationWhere,
  countWhere,
  detailTrue,
  minDurationWhere,
  sumDetail,
} from "./details-sql.js";

/** Sustained clicks per second beyond this are not human. */
export const MINESWEEPER_MAX_INPUTS_PER_SECOND = 25;

export function verifyMinesweeperResult(session: SessionForVerification, body: unknown, now: Date): VerifiedResult {
  const input = MinesweeperResultInput.parse(body);
  const settings = MinesweeperSessionInput.parse(session.settings);
  const events = decodeReplayLog(
    minesweeperEventCodec, input.events, session, now, MINESWEEPER_MAX_INPUTS_PER_SECOND,
  );

  // Mines come from the server's seed, so the replay recomputes win/loss, revealed cells,
  // flags, timer and score; the client only supplies its clicks.
  const stats = replayMinesweeper({ seed: session.seed, ...settings }, events);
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
      questionMarks: settings.questionMarks,
      difficulty: stats.difficulty,
      rows: stats.rows,
      cols: stats.cols,
      mines: stats.mines,
      won: stats.won,
      durationMs: stats.durationMs,
      revealed: stats.revealed,
      flags: stats.flags,
      correctFlags: stats.correctFlags,
      wrongFlags: stats.wrongFlags,
      flagMistakes: stats.flagMistakes,
      usedFlags: stats.usedFlags,
      chords: stats.chords,
      // A won board has every mine located; on a loss only correctly flagged ones count.
      minesFound: stats.won ? stats.mines : stats.correctFlags,
      revealPoints: stats.scoreBreakdown.revealPoints,
      winBonus: stats.scoreBreakdown.winBonus,
      speedBonus: stats.scoreBreakdown.speedBonus,
      noFlagBonus: stats.scoreBreakdown.noFlagBonus,
      inputs: events.length,
    },
  };
}

const won = detailTrue("won");

export const minesweeperDefinition: GameDefinition = {
  code: "minesweeper",
  parseSessionSettings: (body) => MinesweeperSessionInput.parse(body),
  verifyResult: verifyMinesweeperResult,
  extraStats: {
    wins: countWhere(won),
    bestWinSeconds: minDurationWhere(won),
    averageWinSeconds: avgDurationWhere(won),
    minesFound: sumDetail("minesFound"),
    flagsPlaced: sumDetail("flags"),
    correctFlags: sumDetail("correctFlags"),
    revealed: sumDetail("revealed"),
  },
  leaderboardExtras: {
    wins: countWhere(won),
    bestTime: minDurationWhere(won),
  },
  // Only won games rank; times are compared per difficulty via the `difficulty` filter.
  rankFilter: won,
  progression: {
    won,
    perfect: sql<boolean>`(${won} and coalesce((${schema.gameResults.details}->>'flagMistakes')::int, 0) = 0)`,
    // Best time per difficulty, among won games only.
    record: { metric: "duration", perDifficulty: true, eligible: won },
  },
};
