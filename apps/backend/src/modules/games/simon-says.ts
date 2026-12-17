import {
  SimonSaysResultInput,
  SimonSaysSessionInput,
  replaySimon,
  simonEventCodec,
  type SimonStats,
} from "@pkg/shared";
import { sql, type SQL } from "drizzle-orm";
import { schema } from "@pkg/db";
import { BadRequestError } from "../../lib/http-errors.js";
import type { GameDefinition, SessionForVerification, VerifiedResult } from "./registry.js";
import { DURATION_TOLERANCE_MS, assertClaimsMatch, assertReplayFinished, decodeReplayLog, sessionWallMs } from "./verify.js";
import { avgDetail, countWhere, detailTrue, maxDetail, sumDetail } from "./details-sql.js";

/** Sustained button presses per second beyond this are not human. */
export const SIMON_MAX_INPUTS_PER_SECOND = 12;

export function verifySimonSaysResult(session: SessionForVerification, body: unknown, now: Date): VerifiedResult {
  const input = SimonSaysResultInput.parse(body);
  const parsed = SimonSaysSessionInput.parse(session.settings);
  const settings = { seed: session.seed, difficulty: parsed.difficulty, mode: parsed.mode };
  const events = decodeReplayLog(simonEventCodec, input.events, session, now, SIMON_MAX_INPUTS_PER_SECOND);

  // A game can end by a timer after the last press (response limit, Time Attack), so the clock
  // is run to the claimed duration — bounded by the session's wall time, so a log can neither
  // out-run real time nor keep the server busy.
  const untilMs = Math.min(input.claimed.durationMs, sessionWallMs(session, now) + DURATION_TOLERANCE_MS);
  if ((events.at(-1)?.t ?? 0) > untilMs) throw new BadRequestError("BAD_REQUEST", "Event log is longer than the game");

  // The sequence comes from the server's seed and presses only count during the player's turn,
  // so rounds, score, combo, mistakes and reaction times are all recomputed here; the client
  // supplies nothing but which buttons it pressed and when.
  let stats: SimonStats;
  try {
    stats = replaySimon(settings, events, untilMs);
  } catch {
    throw new BadRequestError("BAD_REQUEST", "Event log breaks the game rules");
  }
  assertReplayFinished(stats, session, now);
  assertClaimsMatch(input.claimed, {
    score: stats.score,
    level: stats.level,
    durationMs: stats.durationMs,
    victory: stats.victory,
    roundsCompleted: stats.roundsCompleted,
    maxSequence: stats.maxSequence,
    mistakes: stats.mistakes,
    maxCombo: stats.maxCombo,
    correctPresses: stats.correctPresses,
    avgReactionMs: stats.avgReactionMs,
    fastestReactionMs: stats.fastestReactionMs,
  });

  return {
    score: stats.score,
    level: stats.level,
    linesCleared: 0,
    difficulty: stats.difficulty,
    durationSeconds: Math.round(stats.durationMs / 1000),
    details: {
      mode: stats.mode,
      difficulty: stats.difficulty,
      buttons: stats.buttons,
      durationMs: stats.durationMs,
      endReason: stats.endReason,
      victory: stats.victory,
      roundReached: stats.level,
      roundsCompleted: stats.roundsCompleted,
      maxSequence: stats.maxSequence,
      mistakes: stats.mistakes,
      timeouts: stats.timeouts,
      maxCombo: stats.maxCombo,
      correctPresses: stats.correctPresses,
      avgReactionMs: stats.avgReactionMs,
      fastestReactionMs: stats.fastestReactionMs,
      watchMs: stats.watchMs,
      inputMs: stats.inputMs,
      pauses: stats.pauses,
      inputs: events.length,
    },
  };
}

const detail = (key: string) => sql`(${schema.gameResults.details}->>${key})`;
const victory = detailTrue("victory");
const inMode = (mode: string): SQL<boolean> => sql<boolean>`${detail("mode")} = ${mode}`;
const bestScoreIn = (mode: string): SQL<number> =>
  sql<number>`coalesce(max(${schema.gameResults.score}) filter (where ${inMode(mode)}), 0)::int`;
/** Reaction aggregates skip games without a single correct press (stored as 0). */
const avgReaction: SQL<number> = sql<number>`coalesce(round(avg(nullif(${detail("avgReactionMs")}::int, 0))), 0)::int`;
const fastestReaction: SQL<number> = sql<number>`coalesce(min(nullif(${detail("fastestReactionMs")}::int, 0)), 0)::int`;

export const simonSaysDefinition: GameDefinition = {
  code: "simon-says",
  parseSessionSettings: (body) => SimonSaysSessionInput.parse(body),
  verifyResult: verifySimonSaysResult,
  extraStats: {
    roundsCompleted: sumDetail("roundsCompleted"),
    maxRounds: maxDetail("roundsCompleted"),
    averageRounds: avgDetail("roundsCompleted"),
    maxSequence: maxDetail("maxSequence"),
    maxCombo: maxDetail("maxCombo"),
    correctPresses: sumDetail("correctPresses"),
    mistakes: sumDetail("mistakes"),
    avgReactionMs: avgReaction,
    fastestReactionMs: fastestReaction,
    victories: countWhere(victory),
    bestClassicScore: bestScoreIn("classic"),
    bestTimeAttackScore: bestScoreIn("timeAttack"),
  },
  leaderboardExtras: {
    maxSequence: maxDetail("maxSequence"),
    maxRounds: maxDetail("roundsCompleted"),
    maxCombo: maxDetail("maxCombo"),
    fastestReactionMs: fastestReaction,
  },
  progression: {
    // Ten completed rounds are a win; anything shorter is a loss. Records are kept per
    // difficulty (the leaderboard additionally splits by mode).
    won: victory,
    record: { metric: "score", perDifficulty: true },
  },
};
