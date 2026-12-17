import { randomInt } from "node:crypto";
import type { Db } from "@pkg/db";
import type {
  Achievement,
  AchievementDefinition,
  ActiveGameSession,
  GameAchievements,
  GameCode,
  GameResultRow,
  GameResultsPage,
  GameSession,
  GameStatistics,
  Leaderboard,
  LeaderboardEntry,
  LeaderboardMe,
  LeaderboardPeriod,
  SavedGameResult,
} from "@pkg/shared";
import { GameProgressInput, GameResultEnvelope } from "@pkg/shared";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../lib/http-errors.js";
import { gamesQueries, type GamesQueries, type LeaderboardRow, type RankOptions, type ResultFilter, type SessionSlot } from "./queries.js";
import { getGameAchievements, getGameDefinition, type GameDefinition, type VerifiedResult } from "./registry.js";
import { progressionProcessor, type ProgressionProcessor } from "../profile/processor.js";

/** A result must be submitted within this window after the session started. */
export const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const RECENT_RESULTS = 20;

/** Optional filters for history, statistics and leaderboards. */
export interface StatsFilter {
  period?: LeaderboardPeriod;
  difficulty?: number;
  theme?: string;
  mode?: string;
  /** Leaderboards only: rank by this game-specific aggregate (see `GameDefinition.rankByExtras`). */
  rankBy?: string;
}

const rankOptions = (def: GameDefinition, rankBy?: string): RankOptions => {
  if (rankBy !== undefined && !def.rankByExtras?.includes(rankBy)) {
    throw new BadRequestError("BAD_REQUEST", `This leaderboard can't be ranked by "${rankBy}"`);
  }
  return { rankFilter: def.rankFilter, tieBreakers: def.rankTieBreakers, orderBy: rankBy };
};

const toResultFilter = (f: StatsFilter, now: Date): ResultFilter => ({
  since: periodStart(f.period ?? "all", now),
  difficulty: f.difficulty,
  theme: f.theme,
  mode: f.mode,
});

export const periodStart = (period: LeaderboardPeriod, now: Date): Date | null => {
  if (period === "30d") return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  if (period === "month") return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return null;
};

const maskEmail = (email: string | null): string | null => {
  const local = email?.split("@")[0];
  if (!local) return null;
  return `${local.slice(0, 2)}***`;
};

const toNumberRecord = (v: Record<string, unknown> | null | undefined): Record<string, number> =>
  Object.fromEntries(Object.entries(v ?? {}).map(([k, n]) => [k, Number(n ?? 0)]));

export const toLeaderboardEntry = (row: LeaderboardRow, meId: number): LeaderboardEntry => {
  const name = [row.firstname, row.lastname].filter(Boolean).join(" ").trim();
  return {
    rank: Number(row.rank),
    userId: Number(row.user_id),
    displayName: name || maskEmail(row.email) || `Гравець #${row.user_id}`,
    avatar: row.avatar,
    bestScore: Number(row.best_score),
    gamesPlayed: Number(row.games_played),
    maxLevel: Number(row.max_level),
    extra: toNumberRecord(row.extra),
    isMe: Number(row.user_id) === meId,
  };
};

const toResultRow = (row: Awaited<ReturnType<GamesQueries["listResults"]>>["rows"][number]): GameResultRow => ({
  ...row,
  gameCode: row.gameCode as GameCode,
  details: (row.details ?? null) as Record<string, unknown> | null,
  createdAt: row.createdAt.toISOString(),
});

const toAchievement = (def: AchievementDefinition, unlockedAt: Date | null): Achievement => ({
  code: def.code,
  title: def.title,
  description: def.description,
  icon: def.icon,
  unlocked: unlockedAt !== null,
  unlockedAt: unlockedAt?.toISOString() ?? null,
});

/** Achievement codes whose conditions the given result + lifetime totals satisfy. */
export const satisfiedAchievements = (
  defs: readonly AchievementDefinition[], verified: VerifiedResult, totals: Record<string, number>,
): string[] => {
  const game = { ...verified.details, score: verified.score, level: verified.level, linesCleared: verified.linesCleared };
  return defs.filter((d) => d.isUnlocked({ game, totals })).map((d) => d.code);
};

const isUniqueViolation = (e: unknown) =>
  typeof e === "object" && e !== null && (e as { code?: string }).code === "23505";

/**
 * The active-game slot of a resumable game: from the session settings (start) or from the
 * `slot` query (load / abandon). Games without `slotKey` have one slot.
 */
const slotOf = (def: GameDefinition, value: unknown): SessionSlot | undefined => {
  const key = def.resumable?.slotKey;
  if (!key || typeof value !== "string" || value === "") return undefined;
  return { key, value };
};

const requireResumable = (gameCode: GameCode): GameDefinition => {
  const definition = getGameDefinition(gameCode);
  if (!definition.resumable) throw new NotFoundError("This game has no saved sessions");
  return definition;
};

export function gamesService(
  db: Db, q: GamesQueries = gamesQueries(db), progression: ProgressionProcessor = progressionProcessor(),
) {
  /**
   * The user is ALWAYS resolved from the verified auth token's email — never from the request
   * body — so a client cannot attach a result to somebody else.
   */
  const requireUserId = async (email: string): Promise<number> => {
    const id = await q.findUserIdByEmail(email);
    if (id === null) throw new ForbiddenError("FORBIDDEN", "User profile not found");
    return id;
  };

  return {
    async startSession(email: string, gameCode: GameCode, body: unknown, now = new Date()): Promise<GameSession> {
      const userId = await requireUserId(email);
      const definition = getGameDefinition(gameCode);
      const parsed = definition.parseSessionSettings(body);
      let seed = randomInt(0, 2 ** 32);
      let settings = parsed;
      // Game-specific server work (puzzle generation, daily seed, attempt limits).
      if (definition.prepareSession) ({ seed, settings } = await definition.prepareSession({ userId, seed, settings, now, q }));
      // Resumable games keep a single active game per player (per slot): a new one replaces the old.
      if (definition.resumable) {
        const key = definition.resumable.slotKey;
        if (key) await q.abandonActiveSessions(userId, gameCode, slotOf(definition, settings[key]));
        else await q.abandonActiveSessions(userId, gameCode);
      }
      let row;
      try {
        row = await q.insertSession({ userId, gameCode, seed, settings });
      } catch (e) {
        // A per-game unique index (e.g. one daily attempt per day) lost a race.
        if (isUniqueViolation(e)) throw new ConflictError("This game was already started");
        throw e;
      }
      return {
        sessionId: row.id,
        gameCode,
        seed: Number(row.seed),
        settings: row.settings as Record<string, unknown>,
        startedAt: row.startedAt.toISOString(),
      };
    },

    /** The player's unfinished resumable game (with saved progress), or null. */
    async getActiveSession(email: string, gameCode: GameCode, now = new Date(), slot?: string): Promise<ActiveGameSession | null> {
      const userId = await requireUserId(email);
      const definition = requireResumable(gameCode);
      const since = new Date(now.getTime() - (definition.sessionMaxAgeMs ?? SESSION_MAX_AGE_MS));
      const activeSlot = slotOf(definition, slot);
      const row = activeSlot
        ? await q.findActiveSession(userId, gameCode, since, activeSlot)
        : await q.findActiveSession(userId, gameCode, since);
      if (!row) return null;
      const progress = row.progress as { events: string; elapsedMs: number; summary: Record<string, unknown> } | null;
      return {
        sessionId: row.id,
        gameCode,
        seed: Number(row.seed),
        settings: row.settings as Record<string, unknown>,
        startedAt: row.startedAt.toISOString(),
        progress: progress && row.progressUpdatedAt
          ? { ...progress, updatedAt: row.progressUpdatedAt.toISOString() }
          : null,
      };
    },

    /**
     * Saves in-progress state. The log is replayed (it must be valid and unfinished), so a
     * resumed game can only continue from a position the moves really produce.
     */
    async saveProgress(email: string, gameCode: GameCode, body: unknown, now = new Date()): Promise<{ savedAt: string; summary: Record<string, unknown> }> {
      const userId = await requireUserId(email);
      const definition = requireResumable(gameCode);
      const input = GameProgressInput.parse(body);
      const session = await q.findSession(input.sessionId, userId, gameCode);
      if (!session) throw new NotFoundError("Game session not found");
      if (session.status !== "started") throw new ConflictError("Game is no longer active");
      const summary = definition.resumable!.restoreProgress(
        { id: session.id, seed: Number(session.seed), settings: session.settings, startedAt: session.startedAt },
        input.events, input.elapsedMs, now,
      );
      const saved = await q.saveProgress(session.id, userId, gameCode, { events: input.events, elapsedMs: input.elapsedMs, summary });
      if (!saved) throw new ConflictError("Game is no longer active");
      return { savedAt: (saved.progressUpdatedAt ?? now).toISOString(), summary };
    },

    /** Abandons the player's unfinished game (nothing is recorded as a result). */
    async abandonActiveSession(email: string, gameCode: GameCode, slot?: string): Promise<{ abandoned: number }> {
      const userId = await requireUserId(email);
      const definition = requireResumable(gameCode);
      const activeSlot = slotOf(definition, slot);
      return { abandoned: activeSlot ? await q.abandonActiveSessions(userId, gameCode, activeSlot) : await q.abandonActiveSessions(userId, gameCode) };
    },

    async submitResult(email: string, gameCode: GameCode, body: unknown, now = new Date()): Promise<SavedGameResult> {
      const userId = await requireUserId(email);
      const { sessionId } = GameResultEnvelope.parse(body);

      const session = await q.findSession(sessionId, userId, gameCode);
      if (!session) throw new NotFoundError("Game session not found");
      // "abandoned" = replaced by a newer resumable game; its finished result is still accepted once.
      if (session.status === "finished") throw new ConflictError("Result for this game was already submitted");
      const definition = getGameDefinition(gameCode);
      if (now.getTime() - session.startedAt.getTime() > (definition.sessionMaxAgeMs ?? SESSION_MAX_AGE_MS)) {
        throw new BadRequestError("BAD_REQUEST", "Game session expired");
      }

      const verified = definition.verifyResult(
        { id: session.id, seed: Number(session.seed), settings: session.settings, startedAt: session.startedAt },
        body,
        now,
      );
      const achievementDefs = getGameAchievements(gameCode);

      const previousBest = await q.bestScore(userId, gameCode);
      let saved;
      try {
        saved = await q.finishSessionWithResult(
          session.id,
          { ...verified, userId, sessionId: session.id, gameCode },
          definition.extraStats,
          (totals) => satisfiedAchievements(achievementDefs, verified, totals),
          // Same transaction: XP, records, level and Arcade achievements of the player profile.
          (tx, stored) => progression.applyResult(tx, userId, stored),
        );
      } catch (e) {
        if (isUniqueViolation(e)) throw new ConflictError("Result for this game was already submitted");
        throw e;
      }
      if (!saved) throw new ConflictError("Result for this game was already submitted");

      const newAchievements = saved.unlocked
        .map((u) => {
          const def = achievementDefs.find((d) => d.code === u.achievementCode);
          return def ? toAchievement(def, u.unlockedAt) : null;
        })
        .filter((x): x is Achievement => x !== null);

      return {
        result: toResultRow(saved.result),
        isPersonalBest: saved.result.score > previousBest,
        previousBest,
        newAchievements,
        progression: saved.progression,
      };
    },

    async myResults(
      email: string, gameCode: GameCode, page: number, limit: number, filter: StatsFilter = {}, now = new Date(),
    ): Promise<GameResultsPage> {
      const userId = await requireUserId(email);
      const { rows, total } = await q.listResults(userId, gameCode, page, limit, toResultFilter(filter, now));
      return { rows: rows.map(toResultRow), total };
    },

    async myStatistics(email: string, gameCode: GameCode, filter: StatsFilter = {}, now = new Date()): Promise<GameStatistics> {
      const userId = await requireUserId(email);
      const extraStats = getGameDefinition(gameCode).extraStats;
      const f = toResultFilter(filter, now);
      const [agg, recent, byDifficulty] = await Promise.all([
        q.aggregate(userId, gameCode, extraStats, f),
        q.listResults(userId, gameCode, 1, RECENT_RESULTS, f),
        q.aggregateByDifficulty(userId, gameCode, extraStats, f),
      ]);
      const pickExtra = (row: Record<string, unknown>) =>
        Object.fromEntries(Object.keys(extraStats).map((k) => [k, Number(row[k] ?? 0)]));
      return {
        gameCode,
        period: filter.period ?? "all",
        gamesPlayed: Number(agg.gamesPlayed ?? 0),
        bestScore: Number(agg.bestScore ?? 0),
        averageScore: Number(agg.averageScore ?? 0),
        totalLines: Number(agg.totalLines ?? 0),
        maxLevel: Number(agg.maxLevel ?? 0),
        totalDurationSeconds: Number(agg.totalDurationSeconds ?? 0),
        averageDurationSeconds: Number(agg.averageDurationSeconds ?? 0),
        extra: pickExtra(agg),
        recent: recent.rows.map(toResultRow),
        byDifficulty: byDifficulty.map((row) => ({
          difficulty: Number(row.difficulty),
          gamesPlayed: Number(row.gamesPlayed ?? 0),
          bestScore: Number(row.bestScore ?? 0),
          averageScore: Number(row.averageScore ?? 0),
          averageDurationSeconds: Number(row.averageDurationSeconds ?? 0),
          extra: pickExtra(row),
        })),
      };
    },

    async myAchievements(email: string, gameCode: GameCode): Promise<GameAchievements> {
      const userId = await requireUserId(email);
      const defs = getGameAchievements(gameCode);
      const rows = await q.listAchievements(userId, gameCode);
      const unlockedAt = new Map(rows.map((row) => [row.achievementCode, row.unlockedAt]));
      const achievements = defs.map((d) => toAchievement(d, unlockedAt.get(d.code) ?? null));
      return {
        gameCode,
        achievements,
        unlockedCount: achievements.filter((x) => x.unlocked).length,
        total: achievements.length,
      };
    },

    async leaderboard(
      email: string, gameCode: GameCode, limit: number, filter: StatsFilter = {}, now = new Date(),
    ): Promise<Leaderboard> {
      const userId = await requireUserId(email);
      const def = getGameDefinition(gameCode);
      const rows = await q.leaderboard(gameCode, toResultFilter(filter, now), limit, def.leaderboardExtras, rankOptions(def, filter.rankBy));
      const totalPlayers = rows[0] ? Number(rows[0].total_players) : 0;
      return { period: filter.period ?? "all", totalPlayers, entries: rows.map((row) => toLeaderboardEntry(row, userId)) };
    },

    async leaderboardMe(email: string, gameCode: GameCode, filter: StatsFilter = {}, now = new Date()): Promise<LeaderboardMe> {
      const userId = await requireUserId(email);
      const def = getGameDefinition(gameCode);
      const f = toResultFilter(filter, now);
      const [row, totalPlayers] = await Promise.all([
        q.leaderboardEntry(gameCode, f, userId, def.leaderboardExtras, rankOptions(def, filter.rankBy)),
        q.countPlayers(gameCode, f, def.rankFilter),
      ]);
      return { period: filter.period ?? "all", totalPlayers, entry: row ? toLeaderboardEntry(row, userId) : null };
    },
  };
}
export type GamesService = ReturnType<typeof gamesService>;
