import {
  CubeLinesResultInput,
  CubeLinesSessionInput,
  replayCubeLines,
  cubeLinesEventCodec,
} from "@pkg/shared";
import type { GameDefinition, SessionForVerification, VerifiedResult } from "./registry.js";
import { assertClaimsMatch, assertReplayFinished, decodeReplayLog } from "./verify.js";
import { sumDetail } from "./details-sql.js";

/** More than this many inputs per second (sustained) is not humanly possible. */
export const MAX_INPUTS_PER_SECOND = 40;

export function verifyCubeLinesResult(session: SessionForVerification, body: unknown, now: Date): VerifiedResult {
  const input = CubeLinesResultInput.parse(body);
  const settings = CubeLinesSessionInput.parse(session.settings);
  const events = decodeReplayLog(cubeLinesEventCodec, input.events, session, now, MAX_INPUTS_PER_SECOND);

  const stats = replayCubeLines({ seed: session.seed, ...settings }, events);
  assertReplayFinished(stats, session, now);
  assertClaimsMatch(input.claimed, stats);

  return {
    score: stats.score,
    level: stats.level,
    linesCleared: stats.lines,
    difficulty: settings.startLevel,
    durationSeconds: Math.round(stats.durationMs / 1000),
    details: {
      autoLevel: settings.autoLevel,
      quads: stats.quads,
      piecesPlaced: stats.piecesPlaced,
      inputs: events.length,
    },
  };
}

export const cubeLinesDefinition: GameDefinition = {
  code: "cube-lines",
  parseSessionSettings: (body) => CubeLinesSessionInput.parse(body),
  verifyResult: verifyCubeLinesResult,
  extraStats: {
    quads: sumDetail("quads"),
    piecesPlaced: sumDetail("piecesPlaced"),
  },
  leaderboardExtras: {},
  progression: {
    record: { metric: "score", perDifficulty: false },
  },
};
