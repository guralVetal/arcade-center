import { num, towards, type AchievementDefinition } from "../games/achievements.js";

/**
 * Pseudo game code under which Arcade-wide (cross-game) achievements are stored in the shared
 * `game_achievements` table. It is not a playable game.
 */
export const ARCADE_SCOPE = "arcade";

/** Player-wide totals the Arcade achievements are evaluated against (all games together). */
export interface ArcadeTotals {
  gamesPlayed: number;
  wins: number;
  /** Personal records beaten (results flagged as a new personal best). */
  recordsSet: number;
  /** Flawless games (only games that define such a condition). */
  perfectGames: number;
  /** Games at or above the game's "high score" threshold. */
  highScoreGames: number;
  /** Different games played at least once. */
  distinctGames: number;
  /** Unlocked achievements of every scope (games + Arcade). */
  achievements: number;
  level: number;
}

export interface ArcadeAchievementContext {
  totals: ArcadeTotals;
}

const atLeast = (key: keyof ArcadeTotals, target: number) => ({
  isUnlocked: ({ totals }: ArcadeAchievementContext) => num(totals[key]) >= target,
  progress: towards(key, target),
});

/**
 * Achievements that span every game. They depend only on lifetime totals, so the same
 * evaluation works after a game and when an existing history is first converted to XP.
 */
export const ARCADE_ACHIEVEMENTS: readonly AchievementDefinition<ArcadeAchievementContext>[] = [
  { code: "first_steps", title: "First Steps", description: "Зіграти першу партію", icon: "👣", rarity: "common", ...atLeast("gamesPlayed", 1) },
  { code: "getting_started", title: "Getting Started", description: "Зіграти 10 партій", icon: "🌱", rarity: "common", ...atLeast("gamesPlayed", 10) },
  { code: "regular_player", title: "Regular Player", description: "Зіграти 50 партій", icon: "🎮", rarity: "rare", ...atLeast("gamesPlayed", 50) },
  { code: "dedicated_gamer", title: "Dedicated Gamer", description: "Зіграти 100 партій", icon: "🕹️", rarity: "epic", ...atLeast("gamesPlayed", 100) },
  { code: "veteran", title: "Veteran", description: "Зіграти 500 партій", icon: "🎖️", rarity: "legendary", ...atLeast("gamesPlayed", 500) },
  { code: "first_victory", title: "First Victory", description: "Здобути першу перемогу", icon: "🎉", rarity: "common", ...atLeast("wins", 1) },
  { code: "new_record", title: "New Record", description: "Побити власний рекорд у будь-якій грі", icon: "📈", rarity: "common", ...atLeast("recordsSet", 1) },
  {
    code: "perfect_game", title: "Perfect Game", description: "Завершити партію без жодної помилки (Сапер, Memory)",
    icon: "💎", rarity: "rare", ...atLeast("perfectGames", 1),
  },
  { code: "high_score", title: "High Score", description: "Набрати високий рахунок у будь-якій грі", icon: "🚀", rarity: "rare", ...atLeast("highScoreGames", 1) },
  { code: "explorer", title: "Explorer", description: "Зіграти в усі п'ять ігор", icon: "🧭", rarity: "rare", ...atLeast("distinctGames", 5) },
  { code: "collector", title: "Collector", description: "Отримати 10 медалей", icon: "🗃️", rarity: "rare", ...atLeast("achievements", 10) },
  { code: "champion", title: "Champion", description: "Досягти 10 рівня", icon: "🏅", rarity: "epic", ...atLeast("level", 10) },
  { code: "master", title: "Master", description: "Досягти 25 рівня", icon: "👑", rarity: "legendary", ...atLeast("level", 25) },
];
