import type { Db } from "@pkg/db";
import {
  ARCADE_SCOPE,
  GameCode as GameCodeSchema,
  avatarPresetPath,
  levelProgress,
  type ActivityEntry,
  type GameCode,
  type OverallStats,
  type PersonalRecord,
  type PlayerInfo,
  type ProfileAchievement,
  type ProfileAchievements,
  type ProfileActivityPage,
  type ProfileGameStats,
  type ProfileOverview,
  type ProfileProgress,
  type SetAvatarPresetInput,
} from "@pkg/shared";
import { ForbiddenError, NotFoundError } from "../../lib/http-errors.js";
import { gameDefinitions } from "../games/registry.js";
import { progressionProcessor, arcadeTotals, type ProgressionProcessor } from "./processor.js";
import { hasOutcome } from "./progression-sql.js";
import { profileQueries, type GameStatsRow, type ProfileQueries, type RecordRow } from "./queries.js";
import { achievementCatalog, describeAchievement } from "./rewards.js";

export const ACTIVITY_DAYS = 30;
export const RECENT_ACHIEVEMENTS = 6;
/** Overviews kept in memory; each entry is keyed by the progress version, so a game invalidates it. */
const OVERVIEW_CACHE_SIZE = 500;

type ProfileUser = NonNullable<Awaited<ReturnType<ProfileQueries["findUser"]>>>;

const iso = (d: Date | string | null | undefined): string | null =>
  d == null ? null : (d instanceof Date ? d : new Date(d)).toISOString();

/** Falls back to UTC for zones the runtime doesn't know (the DB would reject them). */
export const safeTimeZone = (tz: string): string => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
};

const maskEmail = (email: string | null): string | null => {
  const local = email?.split("@")[0];
  return local ? `${local.slice(0, 2)}***` : null;
};

const toPlayer = (user: ProfileUser): PlayerInfo => ({
  userId: user.id,
  displayName: [user.firstname, user.lastname].filter(Boolean).join(" ").trim() || maskEmail(user.email) || `Гравець #${user.id}`,
  firstname: user.firstname,
  lastname: user.lastname,
  email: user.email,
  avatar: user.avatar,
  registeredAt: user.registeredAt.toISOString(),
});

export const toGameStats = (row: GameStatsRow): ProfileGameStats => {
  const st = row.stats ?? {};
  const n = (k: string) => Number(st[k] ?? 0);
  const base = ["gamesPlayed", "bestScore", "averageScore", "totalLines", "maxLevel", "totalDurationSeconds", "averageDurationSeconds"];
  const outcome = hasOutcome(row.game_code);
  return {
    gameCode: row.game_code,
    gamesPlayed: n("gamesPlayed"),
    bestScore: n("bestScore"),
    averageScore: n("averageScore"),
    totalLines: n("totalLines"),
    maxLevel: n("maxLevel"),
    totalDurationSeconds: n("totalDurationSeconds"),
    averageDurationSeconds: n("averageDurationSeconds"),
    wins: outcome ? Number(row.wins) : null,
    losses: outcome ? Number(row.losses) : null,
    recordsSet: Number(row.records_set ?? 0),
    lastPlayedAt: iso(row.last_played_at),
    extra: Object.fromEntries(Object.entries(st).filter(([k]) => !base.includes(k)).map(([k, v]) => [k, Number(v ?? 0)])),
  };
};

export const toRecord = (row: RecordRow): PersonalRecord => {
  const rule = gameDefinitions[row.game_code].progression.record;
  return {
    gameCode: row.game_code,
    difficulty: rule.perDifficulty ? Number(row.difficulty) : null,
    mode: row.mode || null,
    metric: rule.metric,
    score: Number(row.score),
    durationSeconds: Number(row.duration_seconds),
    achievedAt: iso(row.created_at)!,
    attempts: Number(row.attempts),
    resultId: Number(row.result_id),
    details: row.details ?? null,
  };
};

/** Cumulative XP per day from per-day sums. */
export const toXpTimeline = (days: { day: string; xp: number }[]) => {
  let total = 0;
  return days.map((d) => {
    total += Number(d.xp);
    return { date: d.day, xp: Number(d.xp), totalXp: total };
  });
};

const gameTotals = (g: ProfileGameStats): Record<string, number> => ({
  gamesPlayed: g.gamesPlayed, bestScore: g.bestScore, averageScore: g.averageScore, totalLines: g.totalLines,
  maxLevel: g.maxLevel, totalDurationSeconds: g.totalDurationSeconds, ...g.extra,
});

const isGameCode = (code: string): code is GameCode => GameCodeSchema.safeParse(code).success;

/**
 * Read side of the player profile. Writes happen in the progression processor when a game is
 * stored; the profile only ever reads the caller's own data (user from the verified token).
 */
export function profileService(
  db: Db,
  q: ProfileQueries = profileQueries(db),
  processor: ProgressionProcessor = progressionProcessor(),
) {
  const cache = new Map<string, Omit<ProfileOverview, "player">>();

  const requireUser = async (email: string): Promise<ProfileUser> => {
    const user = await q.findUser(email);
    if (!user) throw new ForbiddenError("FORBIDDEN", "User profile not found");
    return user;
  };

  /** Resolves the user and makes sure their progression exists (first visit converts history). */
  const loadPlayer = async (email: string) => {
    const user = await requireUser(email);
    await processor.ensure(db, user.id);
    return user;
  };

  const achievementsOf = async (userId: number, games: ProfileGameStats[]): Promise<ProfileAchievement[]> => {
    const [unlockedRows, totals, progress] = await Promise.all([
      q.achievements(userId), arcadeTotals(db, userId), q.progress(userId),
    ]);
    const unlocked = new Map(unlockedRows.map((row) => [`${row.gameCode}:${row.achievementCode}`, row.unlockedAt]));
    const totalsByGame = new Map(games.map((g) => [g.gameCode, gameTotals(g)]));
    const arcade = { ...totals, achievements: unlockedRows.length, level: progress?.currentLevel ?? 1 };
    return achievementCatalog().map((entry) => describeAchievement(
      entry,
      unlocked.get(`${entry.scope}:${entry.def.code}`) ?? null,
      entry.scope === ARCADE_SCOPE ? (arcade as unknown as Record<string, number>) : totalsByGame.get(entry.gameCode!),
    ));
  };

  const loadGames = async (userId: number) => (await q.gameStats(userId)).map(toGameStats);

  return {
    async overview(email: string, tz: string, now = new Date()): Promise<ProfileOverview> {
      const user = await loadPlayer(email);
      const zone = safeTimeZone(tz);
      const progress = await q.progress(user.id);
      const version = `${user.id}|${zone}|${progress?.updatedAt.toISOString() ?? "none"}|${now.toISOString().slice(0, 10)}`;
      const cached = cache.get(version);
      if (cached) return { player: toPlayer(user), ...cached };

      const [games, records, xpDays, activity] = await Promise.all([
        loadGames(user.id), q.records(user.id), q.xpByDay(user.id, zone), q.activity(user.id, zone, ACTIVITY_DAYS),
      ]);
      const achievements = await achievementsOf(user.id, games);
      const unlocked = achievements.filter((x) => x.status === "unlocked");
      const totalXp = progress?.totalXp ?? 0;
      const wins = progress?.totalWins ?? 0;
      const losses = progress?.totalLosses ?? 0;
      const stats: OverallStats = {
        totalGames: progress?.totalGames ?? 0,
        totalWins: wins,
        totalLosses: losses,
        winRate: wins + losses > 0 ? Math.round((wins / (wins + losses)) * 1000) / 10 : null,
        totalPlayTimeSeconds: progress?.totalPlayTime ?? 0,
        totalXp,
        level: progress?.currentLevel ?? 1,
        achievementsUnlocked: unlocked.length,
        achievementsTotal: achievements.length,
        gamesPlayed: games.filter((g) => g.gamesPlayed > 0).length,
        activeDays: activity.activeDays,
        recordsSet: games.reduce((s, g) => s + g.recordsSet, 0),
      };
      const body: Omit<ProfileOverview, "player"> = {
        progress: levelProgress(totalXp),
        stats,
        games,
        records: records.map(toRecord),
        recentAchievements: unlocked
          .sort((x, y) => (y.unlockedAt ?? "").localeCompare(x.unlockedAt ?? ""))
          .slice(0, RECENT_ACHIEVEMENTS),
        xpTimeline: toXpTimeline(xpDays),
        activity: activity.series.map((d) => ({ date: d.day, games: Number(d.games) })),
        generatedAt: now.toISOString(),
      };
      if (cache.size >= OVERVIEW_CACHE_SIZE) cache.delete(cache.keys().next().value!);
      cache.set(version, body);
      return { player: toPlayer(user), ...body };
    },

    async achievements(email: string): Promise<ProfileAchievements> {
      const user = await loadPlayer(email);
      const achievements = await achievementsOf(user.id, await loadGames(user.id));
      return {
        achievements,
        unlockedCount: achievements.filter((x) => x.status === "unlocked").length,
        total: achievements.length,
      };
    },

    async progress(email: string): Promise<ProfileProgress> {
      const user = await loadPlayer(email);
      const row = await q.progress(user.id);
      return {
        progress: levelProgress(row?.totalXp ?? 0),
        achievementsUnlocked: row?.achievementsUnlocked ?? 0,
        totalGames: row?.totalGames ?? 0,
      };
    },

    async activity(email: string, page: number, limit: number, game?: GameCode): Promise<ProfileActivityPage> {
      const user = await loadPlayer(email);
      const { rows, total } = await q.history(user.id, page, limit, game);
      return {
        rows: rows.filter((row) => isGameCode(row.gameCode)).map((row): ActivityEntry => {
          const details = (row.details ?? null) as Record<string, unknown> | null;
          return {
            resultId: row.id,
            gameCode: row.gameCode as GameCode,
            score: row.score,
            level: row.level,
            difficulty: row.difficulty,
            durationSeconds: row.durationSeconds,
            mode: typeof details?.mode === "string" ? details.mode : null,
            outcome: row.won ? "win" : row.lost ? "loss" : null,
            xpEarned: Number(row.xp ?? 0),
            isRecord: row.isPersonalBest,
            details,
            createdAt: row.createdAt.toISOString(),
          };
        }),
        total,
        page,
        limit,
      };
    },

    /** Picks one of the built-in avatars (an uploaded picture uses `/api/user/me/avatar`). */
    async setAvatarPreset(email: string, input: SetAvatarPresetInput): Promise<{ avatar: string }> {
      const user = await requireUser(email);
      const row = await q.setAvatar(user.id, avatarPresetPath(input.preset));
      if (!row?.avatar) throw new NotFoundError("User not found");
      return { avatar: row.avatar };
    },
  };
}
export type ProfileService = ReturnType<typeof profileService>;
