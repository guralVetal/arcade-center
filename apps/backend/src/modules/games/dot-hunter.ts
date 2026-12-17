import {
  DotHunterResultInput,
  DotHunterSessionInput,
  dhEventCodec,
  replayDotHunter,
  type DotHunterStats,
} from "@pkg/shared";
import { sql } from "drizzle-orm";
import { schema } from "@pkg/db";
import { BadRequestError } from "../../lib/http-errors.js";
import type { GameDefinition, SessionForVerification, VerifiedResult } from "./registry.js";
import { DURATION_TOLERANCE_MS, assertClaimsMatch, assertReplayFinished, decodeReplayLog, sessionWallMs } from "./verify.js";
import { countWhere, detailTrue, maxDetail, sumDetail } from "./details-sql.js";

/**
 * Only direction changes, "start" and "quit" are logged (no-ops are dropped by the engine), so an
 * honest log stays far below this sustained rate even with frantic steering.
 */
export const DOT_HUNTER_MAX_INPUTS_PER_SECOND = 20;

export function verifyDotHunterResult(session: SessionForVerification, body: unknown, now: Date): VerifiedResult {
  const input = DotHunterResultInput.parse(body);
  const parsed = DotHunterSessionInput.parse(session.settings);
  const settings = { seed: session.seed, difficulty: parsed.difficulty, mode: parsed.mode };
  const events = decodeReplayLog(dhEventCodec, input.events, session, now, DOT_HUNTER_MAX_INPUTS_PER_SECOND);

  // The replay is bounded by the claimed duration (and the session's wall time), so a log that
  // never ends the game can't keep the server busy; a game still running at that point is rejected.
  const untilMs = Math.min(input.claimed.durationMs, sessionWallMs(session, now) + DURATION_TOLERANCE_MS);
  if ((events.at(-1)?.t ?? 0) > untilMs) throw new BadRequestError("BAD_REQUEST", "Event log is longer than the game");

  // Score, levels, dots, ghosts, lives, bonuses — everything is recomputed from the server's seed
  // and the input log; nothing but the inputs is taken from the client.
  let stats: DotHunterStats;
  try {
    stats = replayDotHunter(settings, events, untilMs);
  } catch {
    throw new BadRequestError("BAD_REQUEST", "Event log breaks the game rules");
  }
  assertReplayFinished(stats, session, now);
  assertClaimsMatch(input.claimed, {
    score: stats.score,
    level: stats.level,
    durationMs: stats.durationMs,
    victory: stats.victory,
    levelsCompleted: stats.levelsCompleted,
    livesLost: stats.livesLost,
    livesRemaining: stats.livesRemaining,
    dotsCollected: stats.dotsCollected,
    powerPelletsCollected: stats.powerPelletsCollected,
    ghostsEaten: stats.ghostsEaten,
    bonusesCollected: stats.bonusesCollected,
    maxGhostCombo: stats.maxGhostCombo,
    perfectLevels: stats.perfectLevels,
    perfectCollections: stats.perfectCollections,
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
      livesLost: stats.livesLost,
      livesRemaining: stats.livesRemaining,
      dotsCollected: stats.dotsCollected,
      powerPelletsCollected: stats.powerPelletsCollected,
      ghostsEaten: stats.ghostsEaten,
      bonusesCollected: stats.bonusesCollected,
      maxGhostCombo: stats.maxGhostCombo,
      perfectLevels: stats.perfectLevels,
      perfectCollections: stats.perfectCollections,
      ...stats.scoreBreakdown,
      inputs: events.length,
    },
  };
}

const detail = (key: string) => sql`(${schema.gameResults.details}->>${key})`;
const victory = detailTrue("victory");

export const dotHunterDefinition: GameDefinition = {
  code: "dot-hunter",
  parseSessionSettings: (body) => DotHunterSessionInput.parse(body),
  verifyResult: verifyDotHunterResult,
  extraStats: {
    dotsCollected: sumDetail("dotsCollected"),
    powerPelletsCollected: sumDetail("powerPelletsCollected"),
    ghostsEaten: sumDetail("ghostsEaten"),
    bonusesCollected: sumDetail("bonusesCollected"),
    levelsCompleted: sumDetail("levelsCompleted"),
    maxLevelsCompleted: maxDetail("levelsCompleted"),
    maxLevel: maxDetail("levelReached"),
    maxGhostCombo: maxDetail("maxGhostCombo"),
    perfectLevels: sumDetail("perfectLevels"),
    perfectCollections: sumDetail("perfectCollections"),
    livesLost: sumDetail("livesLost"),
    victories: countWhere(victory),
  },
  leaderboardExtras: {
    maxLevel: maxDetail("levelReached"),
    maxLevelsCompleted: maxDetail("levelsCompleted"),
    ghostsEaten: sumDetail("ghostsEaten"),
    maxGhostCombo: maxDetail("maxGhostCombo"),
  },
  progression: {
    // Ten cleared levels are a win (the game then goes on); a flawless win is perfect.
    won: victory,
    perfect: sql<boolean>`${victory} and coalesce(${detail("livesLost")}::int, 0) = 0`,
    record: { metric: "score", perDifficulty: true },
  },
};
