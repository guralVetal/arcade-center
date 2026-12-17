import {
  Game2048ResultInput,
  Game2048SessionInput,
  game2048EventCodec,
  restoreGame2048,
} from "@pkg/shared";
import { BadRequestError } from "../../lib/http-errors.js";
import type { GameDefinition, SessionForVerification, VerifiedResult } from "./registry.js";
import { DURATION_TOLERANCE_MS, assertClaimsMatch, assertReplayFinished, decodeReplayLog, sessionWallMs } from "./verify.js";
import { avgDetail, countWhere, detailTrue, maxDetail, sumDetail } from "./details-sql.js";

/** Key repeat can produce quick moves, but not more than this sustained. */
export const G2048_MAX_INPUTS_PER_SECOND = 20;
/** Long games can be resumed for this long. */
export const G2048_SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const restore = (session: SessionForVerification, encoded: string, now: Date) => {
  const settings = Game2048SessionInput.parse(session.settings);
  const events = decodeReplayLog(game2048EventCodec, encoded, session, now, G2048_MAX_INPUTS_PER_SECOND);
  // Every move is re-applied: invalid transitions are simply rejected by the engine, so the
  // board, merges and score can only be what the moves actually produce.
  return { game: restoreGame2048({ seed: session.seed, ...settings }, events), settings, events };
};

export function verify2048Result(session: SessionForVerification, body: unknown, now: Date): VerifiedResult {
  const input = Game2048ResultInput.parse(body);
  const { game, settings, events } = restore(session, input.events, now);
  const stats = game.stats();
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
      continueAfterWin: settings.continueAfterWin,
      difficulty: stats.difficulty,
      size: stats.size,
      target: stats.target,
      maxTile: stats.maxTile,
      moves: stats.moves,
      merges: stats.merges,
      tiles2048: stats.tiles2048,
      hintsUsed: stats.hintsUsed,
      undosUsed: stats.undosUsed,
      won: stats.won,
      gameOver: stats.gameOver,
      durationMs: stats.durationMs,
      inputs: events.length,
    },
  };
}

export function restore2048Progress(
  session: SessionForVerification, encoded: string, elapsedMs: number, now: Date,
): Record<string, unknown> {
  const { game } = restore(session, encoded, now);
  if (game.over) throw new BadRequestError("BAD_REQUEST", "Game is finished — submit the result instead");
  if (elapsedMs < game.t || elapsedMs > sessionWallMs(session, now) + DURATION_TOLERANCE_MS) {
    throw new BadRequestError("BAD_REQUEST", "Implausible elapsed time");
  }
  const s = game.stats();
  return {
    score: s.score, maxTile: s.maxTile, moves: s.moves, merges: s.merges, won: s.won,
    level: s.level, size: s.size, target: s.target, durationMs: s.durationMs,
  };
}

const won = detailTrue("won");

export const game2048Definition: GameDefinition = {
  code: "2048",
  parseSessionSettings: (body) => Game2048SessionInput.parse(body),
  verifyResult: verify2048Result,
  extraStats: {
    wins: countWhere(won),
    maxTile: maxDetail("maxTile"),
    tiles2048: sumDetail("tiles2048"),
    averageMoves: avgDetail("moves"),
    totalMoves: sumDetail("moves"),
    maxMoves: maxDetail("moves"),
    totalMerges: sumDetail("merges"),
    hintsUsed: sumDetail("hintsUsed"),
    undosUsed: sumDetail("undosUsed"),
  },
  leaderboardExtras: {
    maxTile: maxDetail("maxTile"),
    wins: countWhere(won),
  },
  sessionMaxAgeMs: G2048_SESSION_MAX_AGE_MS,
  resumable: { restoreProgress: restore2048Progress },
  progression: {
    won,
    // Board size and target differ per difficulty.
    record: { metric: "score", perDifficulty: true },
  },
};
