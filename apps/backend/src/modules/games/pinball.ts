import {
  PinballResultInput,
  PinballSessionInput,
  pbEventCodec,
  pbTable,
  pbTableUnlocked,
  replayPinball,
  type PinballStats,
} from "@pkg/shared";
import { sql, type SQL } from "drizzle-orm";
import { schema } from "@pkg/db";
import { BadRequestError, ForbiddenError } from "../../lib/http-errors.js";
import type { GameDefinition, PrepareSessionContext, SessionForVerification, VerifiedResult } from "./registry.js";
import { DURATION_TOLERANCE_MS, assertClaimsMatch, assertReplayFinished, decodeReplayLog, sessionWallMs } from "./verify.js";
import { countWhere, detailTrue, maxDetail, sumDetail } from "./details-sql.js";

/**
 * Inputs are button changes only (two flippers, plunger, continue). Furious flipping stays well
 * below this sustained rate; a bot spamming inputs does not.
 */
export const PINBALL_MAX_INPUTS_PER_SECOND = 30;

export function verifyPinballResult(session: SessionForVerification, body: unknown, now: Date): VerifiedResult {
  const input = PinballResultInput.parse(body);
  const parsed = PinballSessionInput.parse(session.settings);
  const settings = { seed: session.seed, table: parsed.table, mode: parsed.mode };
  const events = decodeReplayLog(pbEventCodec, input.events, session, now, PINBALL_MAX_INPUTS_PER_SECOND);

  // A game ends by a drain, the Time Attack clock or the last mission — possibly after the last
  // button press — so the clock is run to the claimed duration, bounded by the session's wall
  // time (and the engine's own one-hour limit), so a log can't keep the server busy.
  const untilMs = Math.min(input.claimed.durationMs, sessionWallMs(session, now) + DURATION_TOLERANCE_MS);
  if ((events.at(-1)?.t ?? 0) > untilMs) throw new BadRequestError("BAD_REQUEST", "Event log is longer than the game");

  // The whole game — ball physics, every bumper, target, ramp, combo, mission and extra ball —
  // is re-simulated from the server's seed and the button log; the client supplies nothing but
  // which buttons it pressed and when. Every claimed number must match the replay exactly.
  let stats: PinballStats;
  try {
    stats = replayPinball(settings, events, untilMs);
  } catch {
    throw new BadRequestError("BAD_REQUEST", "Event log breaks the game rules");
  }
  assertReplayFinished(stats, session, now);
  assertClaimsMatch(input.claimed, {
    score: stats.score,
    level: stats.level,
    durationMs: stats.durationMs,
    victory: stats.victory,
    ballsPlayed: stats.ballsPlayed,
    ballsLost: stats.ballsLost,
    bumpersHit: stats.bumpersHit,
    targetsHit: stats.targetsHit,
    rampsCompleted: stats.rampsCompleted,
    missionsCompleted: stats.missionsCompleted,
    maxCombo: stats.maxCombo,
    maxComboChain: stats.maxComboChain,
    extraBalls: stats.extraBalls,
  });

  return {
    score: stats.score,
    level: stats.level,
    linesCleared: 0,
    // Results are compared per table: the table is stored as the difficulty column, so records,
    // statistics and leaderboards split by it like any other game's difficulty.
    difficulty: stats.table,
    durationSeconds: Math.round(stats.durationMs / 1000),
    details: {
      mode: stats.mode,
      table: stats.table,
      tableCode: pbTable(stats.table).code,
      durationMs: stats.durationMs,
      endReason: stats.endReason,
      victory: stats.victory,
      levelReached: stats.level,
      ballsPlayed: stats.ballsPlayed,
      ballsLost: stats.ballsLost,
      ballSaves: stats.ballSaves,
      bumpersHit: stats.bumpersHit,
      targetsHit: stats.targetsHit,
      targetGroups: stats.targetGroups,
      rampsCompleted: stats.rampsCompleted,
      rolloverGroups: stats.rolloverGroups,
      laneSequences: stats.laneSequences,
      specialHits: stats.specialHits,
      slingHits: stats.slingHits,
      missionsCompleted: stats.missionsCompleted,
      maxCombo: stats.maxCombo,
      maxComboChain: stats.maxComboChain,
      maxBonusX: stats.maxBonusX,
      extraBalls: stats.extraBalls,
      survivorScore: stats.survivorScore,
      perfectTable: stats.perfectTable,
      explosions: stats.explosions,
      nudges: stats.nudges,
      flipperPresses: stats.flipperPresses,
      inputs: events.length,
    },
  };
}

/** Tables unlock with the Arcade level (never with payments); the server enforces it. */
export async function preparePinballSession(ctx: PrepareSessionContext) {
  const table = pbTable(Number(ctx.settings.table));
  const level = await ctx.q.playerLevel(ctx.userId);
  if (!pbTableUnlocked(table, level)) {
    throw new ForbiddenError("FORBIDDEN", `Стіл «${table.name}» відкривається на рівні ${table.unlockLevel}`);
  }
  return { seed: ctx.seed, settings: ctx.settings };
}

const detail = (key: string) => sql`(${schema.gameResults.details}->>${key})`;
const victory = detailTrue("victory");
const inMode = (mode: string): SQL<boolean> => sql<boolean>`${detail("mode")} = ${mode}`;
const bestScoreIn = (mode: string): SQL<number> =>
  sql<number>`coalesce(max(${schema.gameResults.score}) filter (where ${inMode(mode)}), 0)::int`;

export const pinballDefinition: GameDefinition = {
  code: "pinball",
  parseSessionSettings: (body) => PinballSessionInput.parse(body),
  prepareSession: preparePinballSession,
  verifyResult: verifyPinballResult,
  extraStats: {
    ballsPlayed: sumDetail("ballsPlayed"),
    bumpersHit: sumDetail("bumpersHit"),
    targetsHit: sumDetail("targetsHit"),
    rampsCompleted: sumDetail("rampsCompleted"),
    missionsCompleted: sumDetail("missionsCompleted"),
    maxMissions: maxDetail("missionsCompleted"),
    maxCombo: maxDetail("maxCombo"),
    maxComboChain: maxDetail("maxComboChain"),
    extraBalls: sumDetail("extraBalls"),
    maxSurvivorScore: maxDetail("survivorScore"),
    explosions: sumDetail("explosions"),
    victories: countWhere(victory),
    perfectTables: countWhere(detailTrue("perfectTable")),
    bestClassicScore: bestScoreIn("classic"),
    bestTimeAttackScore: bestScoreIn("timeAttack"),
    bestMissionScore: bestScoreIn("mission"),
  },
  leaderboardExtras: {
    maxComboChain: maxDetail("maxComboChain"),
    maxCombo: maxDetail("maxCombo"),
    missionsCompleted: sumDetail("missionsCompleted"),
    rampsCompleted: sumDetail("rampsCompleted"),
  },
  // Besides the score: "best combo" and "most missions" rankings.
  rankByExtras: ["maxComboChain", "missionsCompleted"],
  progression: {
    // Only Mission Mode has an outcome (all missions done = win); Classic and Time Attack are
    // pure score attacks. Records are kept per table.
    won: victory,
    lost: sql<boolean>`${inMode("mission")} and not ${victory}`,
    perfect: sql<boolean>`${victory} and coalesce(${detail("ballsLost")}::int, 0) = 0`,
    record: { metric: "score", perDifficulty: true },
  },
};
