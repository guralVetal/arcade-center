import {
  TennisBreakoutResultInput,
  TennisBreakoutSessionInput,
  replayTennisBreakout,
  tbEventCodec,
  type TennisBreakoutStats,
} from "@pkg/shared";
import { sql, type SQL } from "drizzle-orm";
import { schema } from "@pkg/db";
import { BadRequestError } from "../../lib/http-errors.js";
import type { GameDefinition, SessionForVerification, VerifiedResult } from "./registry.js";
import { DURATION_TOLERANCE_MS, assertClaimsMatch, assertReplayFinished, decodeReplayLog, sessionWallMs } from "./verify.js";
import { countWhere, detailTrue, maxDetail, sumDetail } from "./details-sql.js";

/**
 * The browser sends the pointer position at most ~30 times per second plus rare key / launch
 * changes, so an honest log stays well below this sustained rate.
 */
export const TENNIS_BREAKOUT_MAX_INPUTS_PER_SECOND = 45;

export function verifyTennisBreakoutResult(session: SessionForVerification, body: unknown, now: Date): VerifiedResult {
  const input = TennisBreakoutResultInput.parse(body);
  const parsed = TennisBreakoutSessionInput.parse(session.settings);
  const settings = { seed: session.seed, difficulty: parsed.difficulty, mode: parsed.mode };
  const events = decodeReplayLog(tbEventCodec, input.events, session, now, TENNIS_BREAKOUT_MAX_INPUTS_PER_SECOND);

  // The replay is bounded by the claimed duration (and the session's wall time), so a log that
  // never ends the game can't keep the server busy; a game still running at that point is rejected.
  const untilMs = Math.min(input.claimed.durationMs, sessionWallMs(session, now) + DURATION_TOLERANCE_MS);
  if ((events.at(-1)?.t ?? 0) > untilMs) throw new BadRequestError("BAD_REQUEST", "Event log is longer than the game");

  // Score, levels, bricks, lives, bonuses, combo — everything is recomputed from the server's
  // seed and the input log; nothing but the inputs is taken from the client.
  let stats: TennisBreakoutStats;
  try {
    stats = replayTennisBreakout(settings, events, untilMs);
  } catch {
    throw new BadRequestError("BAD_REQUEST", "Event log breaks the game rules");
  }
  assertReplayFinished(stats, session, now);
  assertClaimsMatch(input.claimed, {
    score: stats.score,
    level: stats.level,
    durationMs: stats.durationMs,
    victory: stats.victory,
    bricksDestroyed: stats.bricksDestroyed,
    levelsCompleted: stats.levelsCompleted,
    perfectLevels: stats.perfectLevels,
    livesLost: stats.livesLost,
    livesRemaining: stats.livesRemaining,
    bonusesCollected: stats.bonusesCollected,
    maxCombo: stats.maxCombo,
    fastestLevelMs: stats.fastestLevelMs,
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
      durationMs: stats.durationMs,
      levelReached: stats.level,
      levelsCompleted: stats.levelsCompleted,
      victory: stats.victory,
      bricksDestroyed: stats.bricksDestroyed,
      steelDestroyed: stats.steelDestroyed,
      perfectLevels: stats.perfectLevels,
      livesLost: stats.livesLost,
      livesRemaining: stats.livesRemaining,
      bonusesCollected: stats.bonusesCollected,
      maxCombo: stats.maxCombo,
      fastestLevelMs: stats.fastestLevelMs,
      racketHits: stats.racketHits,
      explosions: stats.explosions,
      levelRestarts: stats.levelRestarts,
      ...stats.scoreBreakdown,
      inputs: events.length,
    },
  };
}

const detail = (key: string) => sql`(${schema.gameResults.details}->>${key})`;
const victory = detailTrue("victory");
const endless: SQL<boolean> = sql<boolean>`${detail("mode")} = 'endless'`;
/** Fastest completed level over all games (ms; 0 = none yet). */
const fastestLevel: SQL<number> =
  sql<number>`coalesce(min(nullif(${detail("fastestLevelMs")}::int, 0)), 0)::int`;

export const tennisBreakoutDefinition: GameDefinition = {
  code: "tennis-breakout",
  parseSessionSettings: (body) => TennisBreakoutSessionInput.parse(body),
  verifyResult: verifyTennisBreakoutResult,
  extraStats: {
    bricksDestroyed: sumDetail("bricksDestroyed"),
    levelsCompleted: sumDetail("levelsCompleted"),
    maxLevelsCompleted: maxDetail("levelsCompleted"),
    maxLevel: maxDetail("levelReached"),
    victories: countWhere(victory),
    perfectLevels: sumDetail("perfectLevels"),
    maxCombo: maxDetail("maxCombo"),
    bonusesCollected: sumDetail("bonusesCollected"),
    livesLost: sumDetail("livesLost"),
    explosions: sumDetail("explosions"),
    fastestLevelMs: fastestLevel,
    bestEndlessScore: sql<number>`coalesce(max(${schema.gameResults.score}) filter (where ${endless}), 0)::int`,
  },
  leaderboardExtras: {
    maxLevel: maxDetail("levelReached"),
    bricksDestroyed: sumDetail("bricksDestroyed"),
    maxCombo: maxDetail("maxCombo"),
    victories: countWhere(victory),
  },
  progression: {
    // Classic is won by clearing all ten levels; Endless has no win/loss. A flawless win is perfect.
    won: victory,
    lost: sql<boolean>`not ${endless} and not ${victory}`,
    perfect: sql<boolean>`${victory} and coalesce(${detail("livesLost")}::int, 0) = 0`,
    record: { metric: "score", perDifficulty: true },
  },
};
