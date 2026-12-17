/**
 * Game-agnostic achievement definitions. Conditions are pure functions so the backend can
 * evaluate them after storing a verified result, and the frontend can list locked ones.
 */
export interface AchievementContext {
  /** The verified result that was just stored (score, level, plus game-specific details). */
  game: { score: number; level: number } & Record<string, unknown>;
  /** The player's lifetime totals for this game, including the new result. */
  totals: Record<string, number>;
}

export const ACHIEVEMENT_RARITIES = ["common", "rare", "epic", "legendary"] as const;
export type AchievementRarity = (typeof ACHIEVEMENT_RARITIES)[number];

/** Progress towards a not-yet-unlocked achievement (shown as "In progress"). */
export interface AchievementProgress {
  current: number;
  target: number;
}

export interface AchievementDefinition<C = AchievementContext> {
  code: string;
  title: string;
  description: string;
  /** Emoji used as the badge icon. */
  icon: string;
  /** Visual tier and default XP reward (see `ACHIEVEMENT_XP_BY_RARITY`). Default: common. */
  rarity?: AchievementRarity;
  /** Overrides the rarity's default XP reward. */
  xpReward?: number;
  isUnlocked(ctx: C): boolean;
  /**
   * Partial progress computed from lifetime totals (only for cumulative / best-so-far
   * conditions). Omitted → the achievement is simply locked until unlocked.
   */
  progress?(totals: Record<string, number>): AchievementProgress;
}

export const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/**
 * XP granted when an achievement is unlocked, per rarity. Kept in configuration (not in the
 * awarding logic) so rewards can be tuned; the server is the only place that grants them.
 */
export const ACHIEVEMENT_XP_BY_RARITY: Record<AchievementRarity, number> = {
  common: 25,
  rare: 50,
  epic: 100,
  legendary: 250,
};

export const achievementRarity = (def: Pick<AchievementDefinition<never>, "rarity">): AchievementRarity =>
  def.rarity ?? "common";

export const achievementXp = (def: Pick<AchievementDefinition<never>, "rarity" | "xpReward">): number =>
  def.xpReward ?? ACHIEVEMENT_XP_BY_RARITY[achievementRarity(def)];

/** Progress helper for "reach N of something" conditions. */
export const towards = (key: string, target: number) => (totals: Record<string, number>): AchievementProgress => ({
  current: Math.min(num(totals[key]), target),
  target,
});
