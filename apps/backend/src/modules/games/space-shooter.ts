import {
  SPACE_WEAPONS,
  SpaceShooterResultInput,
  SpaceShooterSessionInput,
  replaySpaceShooter,
  spaceEventCodec,
  type SpaceShooterStats,
} from "@pkg/shared";
import { sql, type SQL } from "drizzle-orm";
import { schema } from "@pkg/db";
import { BadRequestError } from "../../lib/http-errors.js";
import type { GameDefinition, SessionForVerification, VerifiedResult } from "./registry.js";
import { DURATION_TOLERANCE_MS, assertClaimsMatch, assertReplayFinished, decodeReplayLog, sessionWallMs } from "./verify.js";
import { maxDetail, sumDetail } from "./details-sql.js";

/**
 * Input changes are state switches (direction, trigger, bomb, weapon), so even frantic play
 * stays far below this sustained rate.
 */
export const SPACE_SHOOTER_MAX_INPUTS_PER_SECOND = 30;

export function verifySpaceShooterResult(session: SessionForVerification, body: unknown, now: Date): VerifiedResult {
  const input = SpaceShooterResultInput.parse(body);
  const parsed = SpaceShooterSessionInput.parse(session.settings);
  const settings = { seed: session.seed, difficulty: parsed.difficulty, mode: parsed.mode, progression: parsed.progression };
  const events = decodeReplayLog(spaceEventCodec, input.events, session, now, SPACE_SHOOTER_MAX_INPUTS_PER_SECOND);

  // The replay is bounded by the claimed duration (and the session's wall time), so a log that
  // never ends the game can't keep the server busy; a game still running at that point is rejected.
  const untilMs = Math.min(input.claimed.durationMs, sessionWallMs(session, now) + DURATION_TOLERANCE_MS);
  if ((events.at(-1)?.t ?? 0) > untilMs) throw new BadRequestError("BAD_REQUEST", "Event log is longer than the game");

  // Everything — score, waves, kills, bosses, damage, bonuses, combo — is recomputed from the
  // server's seed and the input log; nothing but the inputs is taken from the client.
  let stats: SpaceShooterStats;
  try {
    stats = replaySpaceShooter(settings, events, untilMs);
  } catch {
    throw new BadRequestError("BAD_REQUEST", "Event log breaks the game rules");
  }
  assertReplayFinished(stats, session, now);
  assertClaimsMatch(input.claimed, {
    score: stats.score,
    level: stats.level,
    durationMs: stats.durationMs,
    maxWave: stats.maxWave,
    asteroidsDestroyed: stats.asteroidsDestroyed,
    enemiesDestroyed: stats.enemiesDestroyed,
    bossesDefeated: stats.bossesDefeated,
    bonusesCollected: stats.bonusesCollected,
    damageTaken: stats.damageTaken,
    maxCombo: stats.maxCombo,
    livesLost: stats.livesLost,
    weaponsMask: stats.weaponsMask,
  });

  return {
    score: stats.score,
    level: stats.level,
    linesCleared: 0,
    difficulty: stats.difficulty,
    durationSeconds: Math.round(stats.durationMs / 1000),
    details: {
      mode: parsed.mode,
      // Survival always ramps up, whatever the client sent.
      progression: parsed.mode === "survival" ? "progressive" : parsed.progression,
      difficulty: stats.difficulty,
      maxDifficulty: stats.level,
      durationMs: stats.durationMs,
      maxWave: stats.maxWave,
      wavesCompleted: stats.wavesCompleted,
      perfectWaves: stats.perfectWaves,
      asteroidsDestroyed: stats.asteroidsDestroyed,
      enemiesDestroyed: stats.enemiesDestroyed,
      aliensDestroyed: stats.aliensDestroyed,
      bossesDefeated: stats.bossesDefeated,
      weaponsMask: stats.weaponsMask,
      weaponsUsed: stats.weaponsUsed,
      weapons: SPACE_WEAPONS.filter((_, i) => (stats.weaponsMask & (1 << i)) !== 0),
      favoriteWeapon: stats.favoriteWeapon,
      shotsFired: stats.shotsFired,
      damageTaken: stats.damageTaken,
      hitsTaken: stats.hitsTaken,
      bonusesCollected: stats.bonusesCollected,
      bombsUsed: stats.bombsUsed,
      maxCombo: stats.maxCombo,
      maxChain: stats.maxChain,
      livesLost: stats.livesLost,
      critKills: stats.critKills,
      ...stats.scoreBreakdown,
      inputs: events.length,
    },
  };
}

const detailInt = (key: string) => sql`(${schema.gameResults.details}->>${key})::int`;
/** Union of the weapons used over all games (bit set). */
const weaponsMaskUnion: SQL<number> = sql<number>`coalesce(bit_or(${detailInt("weaponsMask")}), 0)::int`;
/** The weapon that was most often the favourite of a game (`-1` = no games). */
const favoriteWeapon: SQL<number> =
  sql<number>`coalesce(mode() within group (order by ${detailInt("favoriteWeapon")}), -1)::int`;
const longestGame: SQL<number> = sql<number>`coalesce(max(${schema.gameResults.durationSeconds}), 0)::int`;

export const spaceShooterDefinition: GameDefinition = {
  code: "space-shooter",
  parseSessionSettings: (body) => SpaceShooterSessionInput.parse(body),
  verifyResult: verifySpaceShooterResult,
  extraStats: {
    maxWave: maxDetail("maxWave"),
    asteroidsDestroyed: sumDetail("asteroidsDestroyed"),
    enemiesDestroyed: sumDetail("enemiesDestroyed"),
    aliensDestroyed: sumDetail("aliensDestroyed"),
    bossesDefeated: sumDetail("bossesDefeated"),
    bossGames: sql<number>`count(*) filter (where coalesce(${detailInt("bossesDefeated")}, 0) > 0)::int`,
    maxCombo: maxDetail("maxCombo"),
    maxPerfectWaves: maxDetail("perfectWaves"),
    bonusesCollected: sumDetail("bonusesCollected"),
    damageTaken: sumDetail("damageTaken"),
    livesLost: sumDetail("livesLost"),
    longestSeconds: longestGame,
    weaponsMask: weaponsMaskUnion,
    favoriteWeapon,
  },
  leaderboardExtras: {
    maxWave: maxDetail("maxWave"),
    enemiesDestroyed: sumDetail("enemiesDestroyed"),
    bossesDefeated: sumDetail("bossesDefeated"),
    longestSeconds: longestGame,
  },
  progression: {
    // No win/loss: the game always ends when the ship is lost. Records are kept per difficulty.
    record: { metric: "score", perDifficulty: true },
  },
};
