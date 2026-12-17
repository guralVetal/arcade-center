import {
  TD_MAX_GAME_MS,
  TowerDefenseResultInput,
  TowerDefenseSessionInput,
  restoreTowerDefense,
  tdEventCodec,
  type TdEvent,
  type TowerDefenseSettings,
  type TowerDefenseStats,
} from "@pkg/shared";
import { sql, type SQL } from "drizzle-orm";
import { schema } from "@pkg/db";
import { BadRequestError } from "../../lib/http-errors.js";
import type { GameDefinition, SessionForVerification, VerifiedResult } from "./registry.js";
import { DURATION_TOLERANCE_MS, assertClaimsMatch, assertReplayFinished, decodeReplayLog, sessionWallMs } from "./verify.js";
import { avgDetail, countWhere, detailTrue, maxDetail, sumDetail } from "./details-sql.js";

/**
 * Inputs are deliberate decisions (build, upgrade, sell, wave, ability, speed). Even fast
 * building between waves stays far below this sustained rate; a script spamming actions doesn't.
 */
export const TD_MAX_INPUTS_PER_SECOND = 12;
/** Unfinished games can be resumed for a week. */
export const TD_SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const settingsOf = (session: SessionForVerification): TowerDefenseSettings => {
  const s = TowerDefenseSessionInput.parse(session.settings);
  return { seed: session.seed, mode: s.mode, difficulty: s.difficulty, mapId: s.mapId, ...(s.challengeId ? { challengeId: s.challengeId } : {}) };
};

/** Replays the log to real time `untilMs`. Anything the engine can't digest is a forged log. */
const replay = (settings: TowerDefenseSettings, events: TdEvent[], untilMs: number) => {
  try {
    return restoreTowerDefense(settings, events, untilMs);
  } catch {
    throw new BadRequestError("BAD_REQUEST", "Event log breaks the game rules");
  }
};

export function verifyTowerDefenseResult(session: SessionForVerification, body: unknown, now: Date): VerifiedResult {
  const input = TowerDefenseResultInput.parse(body);
  const settings = settingsOf(session);
  const events = decodeReplayLog(tdEventCodec, input.events, session, now, TD_MAX_INPUTS_PER_SECOND);

  // A game ends when the base falls, possibly long after the last decision, so the clock runs to
  // the claimed duration — bounded by the session's wall time and the engine's own limit, so a
  // log can't keep the server busy. Real time is what counts here: speed-ups are logged events.
  const untilMs = Math.min(input.claimed.durationMs, sessionWallMs(session, now) + DURATION_TOLERANCE_MS, TD_MAX_GAME_MS);
  if ((events.at(-1)?.t ?? 0) > untilMs) throw new BadRequestError("BAD_REQUEST", "Event log is longer than the game");

  // Every enemy, shot, kill, wave and coin is re-simulated from the server's seed and the
  // decision log; the client supplies nothing but which decisions it made and when.
  const game = replay(settings, events, untilMs);
  const stats: TowerDefenseStats = game.stats();
  assertReplayFinished(stats, session, now);
  // Waves can only be reached by clearing the previous ones — the replay enforces it; this
  // guards the stored values against any future engine regression.
  if (stats.wavesCompleted > stats.maxWave || stats.bossesKilled > stats.enemiesKilled) {
    throw new BadRequestError("BAD_REQUEST", "Implausible statistics");
  }
  assertClaimsMatch(input.claimed, {
    score: stats.score,
    level: stats.level,
    durationMs: stats.durationMs,
    victory: stats.victory,
    wavesCompleted: stats.wavesCompleted,
    maxWave: stats.maxWave,
    enemiesKilled: stats.enemiesKilled,
    bossesKilled: stats.bossesKilled,
    enemiesEscaped: stats.enemiesEscaped,
    towersBuilt: stats.towersBuilt,
    towersUpgraded: stats.towersUpgraded,
    towersSold: stats.towersSold,
    goldEarned: stats.goldEarned,
    goldSpent: stats.goldSpent,
    baseHealthRemaining: stats.baseHealthRemaining,
  });

  return {
    score: stats.score,
    level: stats.level,
    linesCleared: 0,
    // Easy 1 · Normal 2 · Hard 3: records, statistics and leaderboards split by it, and the
    // shared XP formula gives harder games more XP.
    difficulty: stats.difficultyLevel,
    durationSeconds: Math.round(stats.durationMs / 1000),
    details: {
      mode: stats.mode,
      difficultyCode: stats.difficulty,
      mapId: stats.mapId,
      challengeId: stats.challengeId,
      victory: stats.victory,
      endReason: stats.endReason,
      wavesCompleted: stats.wavesCompleted,
      maxWave: stats.maxWave,
      enemiesKilled: stats.enemiesKilled,
      bossesKilled: stats.bossesKilled,
      enemiesEscaped: stats.enemiesEscaped,
      livesLost: stats.livesLost,
      baseHealthRemaining: stats.baseHealthRemaining,
      towersBuilt: stats.towersBuilt,
      towersUpgraded: stats.towersUpgraded,
      towersSold: stats.towersSold,
      goldEarned: stats.goldEarned,
      goldSpent: stats.goldSpent,
      goldRefunded: stats.goldRefunded,
      perfectWaves: stats.perfectWaves,
      maxPerfectStreak: stats.maxPerfectStreak,
      abilitiesUsed: stats.abilitiesUsed,
      earlyCalls: stats.earlyCalls,
      challengeCompleted: stats.challengeCompleted,
      durationMs: stats.durationMs,
      gameTimeMs: stats.gameTimeMs,
      inputs: events.length,
    },
  };
}

/**
 * Validates an in-progress log for save / resume: it must replay cleanly and be unfinished, so a
 * resumed game can only continue from a position the decisions really produce.
 */
export function restoreTowerDefenseProgress(
  session: SessionForVerification, encoded: string, elapsedMs: number, now: Date,
): Record<string, unknown> {
  const settings = settingsOf(session);
  const events = decodeReplayLog(tdEventCodec, encoded, session, now, TD_MAX_INPUTS_PER_SECOND);
  if (elapsedMs < (events.at(-1)?.t ?? 0) || elapsedMs > sessionWallMs(session, now) + DURATION_TOLERANCE_MS) {
    throw new BadRequestError("BAD_REQUEST", "Implausible elapsed time");
  }
  const game = replay(settings, events, Math.min(elapsedMs, TD_MAX_GAME_MS));
  if (game.over) throw new BadRequestError("BAD_REQUEST", "Game is finished — submit the result instead");
  const s = game.stats();
  return {
    mode: s.mode, difficulty: s.difficulty, mapId: s.mapId, challengeId: s.challengeId,
    wave: game.wave, wavesCompleted: s.wavesCompleted, score: s.score, gold: game.gold, lives: game.lives,
    towers: game.towers.length, durationMs: s.durationMs,
  };
}

const detail = (key: string) => sql`(${schema.gameResults.details}->>${key})`;
const victory = detailTrue("victory");
const inMode = (mode: string): SQL<boolean> => sql<boolean>`${detail("mode")} = ${mode}`;
const bestScoreIn = (mode: string): SQL<number> =>
  sql<number>`coalesce(max(${schema.gameResults.score}) filter (where ${inMode(mode)}), 0)::int`;
const maxDetailIn = (key: string, mode: string): SQL<number> =>
  sql<number>`coalesce(max((${detail(key)})::int) filter (where ${inMode(mode)}), 0)::int`;
/** Fewest enemies let through in one game — the leaderboard's tie-breaker (smaller is better). */
const minDetail = (key: string): SQL<number> => sql<number>`coalesce(min((${detail(key)})::int), 0)::int`;

export const towerDefenseDefinition: GameDefinition = {
  code: "tower-defense",
  parseSessionSettings: (body) => TowerDefenseSessionInput.parse(body),
  verifyResult: verifyTowerDefenseResult,
  extraStats: {
    wavesCompleted: sumDetail("wavesCompleted"),
    maxWave: maxDetail("wavesCompleted"),
    averageWaves: avgDetail("wavesCompleted"),
    enemiesKilled: sumDetail("enemiesKilled"),
    bossesKilled: sumDetail("bossesKilled"),
    enemiesEscaped: sumDetail("enemiesEscaped"),
    towersBuilt: sumDetail("towersBuilt"),
    towersUpgraded: sumDetail("towersUpgraded"),
    towersSold: sumDetail("towersSold"),
    goldEarned: sumDetail("goldEarned"),
    goldSpent: sumDetail("goldSpent"),
    abilitiesUsed: sumDetail("abilitiesUsed"),
    maxPerfectStreak: maxDetail("maxPerfectStreak"),
    victories: countWhere(victory),
    challengesCompleted: countWhere(detailTrue("challengeCompleted")),
    bestClassicScore: bestScoreIn("classic"),
    bestEndlessScore: bestScoreIn("endless"),
    bestChallengeScore: bestScoreIn("challenge"),
    maxEndlessWave: maxDetailIn("wavesCompleted", "endless"),
  },
  leaderboardExtras: {
    maxWave: maxDetail("wavesCompleted"),
    bossesKilled: sumDetail("bossesKilled"),
    minEscaped: minDetail("enemiesEscaped"),
  },
  // Equal best scores: the player who let fewer enemies through ranks higher.
  rankTieBreakers: ["minEscaped"],
  // Endless: "highest wave" ranking (ties broken by the best score).
  rankByExtras: ["maxWave"],
  sessionMaxAgeMs: TD_SESSION_MAX_AGE_MS,
  resumable: { restoreProgress: restoreTowerDefenseProgress },
  progression: {
    // Classic and Challenge are won or lost; Endless is pure survival (no outcome).
    won: victory,
    lost: sql<boolean>`not ${victory} and ${detail("mode")} <> 'endless'`,
    perfect: sql<boolean>`${victory} and coalesce(${detail("enemiesEscaped")}::int, 0) = 0`,
    record: { metric: "score", perDifficulty: true },
  },
};
