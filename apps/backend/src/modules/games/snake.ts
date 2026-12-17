import {
  SnakeResultInput,
  SnakeSessionInput,
  replaySnake,
  snakeEventCodec,
} from "@pkg/shared";
import type { GameDefinition, SessionForVerification, VerifiedResult } from "./registry.js";
import { assertClaimsMatch, assertReplayFinished, decodeReplayLog } from "./verify.js";
import { maxDetail, sumDetail } from "./details-sql.js";

/** Turns faster than this (sustained) are not humanly possible — the fastest step is 65 ms. */
export const SNAKE_MAX_INPUTS_PER_SECOND = 20;

export function verifySnakeResult(session: SessionForVerification, body: unknown, now: Date): VerifiedResult {
  const input = SnakeResultInput.parse(body);
  const settings = SnakeSessionInput.parse(session.settings);
  const events = decodeReplayLog(snakeEventCodec, input.events, session, now, SNAKE_MAX_INPUTS_PER_SECOND);

  // The replay recomputes score, food counts, level, length and duration; nothing is taken
  // from the client except the input log.
  const stats = replaySnake({ seed: session.seed, ...settings }, events);
  assertReplayFinished(stats, session, now);
  assertClaimsMatch(input.claimed, stats);

  return {
    score: stats.score,
    level: stats.level,
    linesCleared: 0,
    difficulty: settings.startLevel,
    durationSeconds: Math.round(stats.durationMs / 1000),
    details: {
      mode: settings.mode,
      autoLevel: settings.autoLevel,
      foodEaten: stats.foodEaten,
      bonusEaten: stats.bonusEaten,
      maxLength: stats.maxLength,
      foodPoints: stats.foodPoints,
      bonusPoints: stats.bonusPoints,
      comboPoints: stats.comboPoints,
      milestonePoints: stats.milestonePoints,
      bestCombo: stats.bestCombo,
      deathReason: stats.deathReason,
      inputs: events.length,
    },
  };
}

export const snakeDefinition: GameDefinition = {
  code: "snake",
  parseSessionSettings: (body) => SnakeSessionInput.parse(body),
  verifyResult: verifySnakeResult,
  extraStats: {
    maxLength: maxDetail("maxLength"),
    foodEaten: sumDetail("foodEaten"),
    bonusEaten: sumDetail("bonusEaten"),
    comboPoints: sumDetail("comboPoints"),
    milestonePoints: sumDetail("milestonePoints"),
    bestCombo: maxDetail("bestCombo"),
  },
  leaderboardExtras: {
    maxLength: maxDetail("maxLength"),
  },
  progression: {
    record: { metric: "score", perDifficulty: false },
  },
};
