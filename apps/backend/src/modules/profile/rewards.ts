import {
  ARCADE_ACHIEVEMENTS,
  ARCADE_SCOPE,
  GAME_ACHIEVEMENTS,
  achievementRarity,
  achievementXp,
  type AchievementDefinition,
  type ArcadeTotals,
  type GameCode,
  type ProfileAchievement,
  type XpLine,
} from "@pkg/shared";
import { XP_CONFIG, type XpConfig } from "./xp-config.js";

export type Outcome = "win" | "loss" | null;

export interface ResultForXp {
  gameCode: GameCode;
  score: number;
  difficulty: number;
  durationSeconds: number;
  outcome: Outcome;
  newRecord: boolean;
}

/** Itemised XP for one verified game result (pure — same rules live and for history). */
export function computeResultXp(r: ResultForXp, cfg: XpConfig = XP_CONFIG): XpLine[] {
  if (r.durationSeconds < cfg.minDurationSeconds && r.score <= 0) return [];
  const lines: XpLine[] = [{ source: "game", label: "Завершена партія", amount: cfg.gameCompleted }];
  if (r.outcome === "win") lines.push({ source: "win", label: "Перемога", amount: cfg.win });
  const perf = Math.min(cfg.performance.cap, Math.floor(Math.max(0, r.score) / cfg.performance.scorePerXp[r.gameCode]));
  if (perf > 0) lines.push({ source: "performance", label: "Результат", amount: perf });

  const base = lines.reduce((s, l) => s + l.amount, 0);
  const difficulty = Math.min(cfg.maxDifficulty, Math.max(1, Math.trunc(r.difficulty)));
  const multiplier = 1 + cfg.difficultyStep * (difficulty - 1);
  const bonus = Math.round(base * multiplier) - base;
  if (bonus > 0) lines.push({ source: "difficulty", label: `Складність ×${multiplier.toFixed(2)}`, amount: bonus });

  if (r.newRecord) lines.push({ source: "record", label: "Новий рекорд", amount: cfg.newRecord });
  return lines;
}

export const sumXp = (lines: readonly { amount: number }[]): number => lines.reduce((s, l) => s + l.amount, 0);

/** Arcade achievement codes whose condition holds and that aren't unlocked yet. */
export function newlySatisfiedArcade(totals: ArcadeTotals, unlocked: ReadonlySet<string>): string[] {
  return ARCADE_ACHIEVEMENTS
    .filter((d) => !unlocked.has(d.code) && d.isUnlocked({ totals }))
    .map((d) => d.code);
}

// --- Achievement catalog (every scope) ------------------------------------------------

export type AchievementScope = GameCode | typeof ARCADE_SCOPE;

export interface CatalogEntry {
  scope: AchievementScope;
  gameCode: GameCode | null;
  def: AchievementDefinition<never>;
}

/** Arcade achievements first, then each game's — the order shown in the profile. */
const CATALOG: readonly CatalogEntry[] = [
  ...ARCADE_ACHIEVEMENTS.map((def): CatalogEntry => ({ scope: ARCADE_SCOPE, gameCode: null, def: def as AchievementDefinition<never> })),
  ...(Object.keys(GAME_ACHIEVEMENTS) as GameCode[]).flatMap((gameCode) =>
    GAME_ACHIEVEMENTS[gameCode].map((def): CatalogEntry => ({ scope: gameCode, gameCode, def: def as AchievementDefinition<never> }))),
];

export const achievementCatalog = (): readonly CatalogEntry[] => CATALOG;

export const achievementKey = (scope: string, code: string) => `${scope}:${code}`;

export const findAchievement = (scope: string, code: string): CatalogEntry | undefined =>
  achievementCatalog().find((e) => e.scope === scope && e.def.code === code);

/**
 * Public view of an achievement. `progressTotals` (lifetime totals of its scope) turns a locked
 * achievement with partial progress into "in_progress".
 */
export function describeAchievement(
  entry: CatalogEntry, unlockedAt: Date | null, progressTotals?: Record<string, number>,
): ProfileAchievement {
  const { def } = entry;
  const progress = !unlockedAt && def.progress && progressTotals ? def.progress(progressTotals) : null;
  const status = unlockedAt ? "unlocked" : progress && progress.current > 0 ? "in_progress" : "locked";
  return {
    key: achievementKey(entry.scope, def.code),
    code: def.code,
    category: entry.gameCode ? "game" : "general",
    gameCode: entry.gameCode,
    title: def.title,
    description: def.description,
    icon: def.icon,
    rarity: achievementRarity(def),
    xpReward: achievementXp(def),
    status,
    progress: unlockedAt
      ? (def.progress && progressTotals ? { current: def.progress(progressTotals).target, target: def.progress(progressTotals).target } : null)
      : progress,
    unlockedAt: unlockedAt?.toISOString() ?? null,
  };
}
