import { num, towards, type AchievementDefinition } from "../achievements.js";
import { TB_CLASSIC_LEVEL_COUNT } from "./levels.js";
import { TB_SPEED_LEVEL_MS } from "./config.js";

/** Endless score for "Unstoppable". */
export const TB_UNSTOPPABLE_SCORE = 100_000;

export const TENNIS_BREAKOUT_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    code: "first_rally", rarity: "common",
    title: "First Rally",
    description: "Завершити першу гру",
    icon: "🎾",
    isUnlocked: () => true,
  },
  {
    code: "brick_breaker", rarity: "common", progress: towards("bricksDestroyed", 100),
    title: "Brick Breaker",
    description: "Знищити 100 блоків (сумарно)",
    icon: "🧱",
    isUnlocked: ({ totals }) => num(totals.bricksDestroyed) >= 100,
  },
  {
    code: "brick_destroyer", rarity: "epic", progress: towards("bricksDestroyed", 1000),
    title: "Brick Destroyer",
    description: "Знищити 1000 блоків (сумарно)",
    icon: "💥",
    isUnlocked: ({ totals }) => num(totals.bricksDestroyed) >= 1000,
  },
  {
    code: "perfect_level", rarity: "rare",
    title: "Perfect Level",
    description: "Пройти рівень без втрати життя",
    icon: "✨",
    isUnlocked: ({ game }) => num(game.perfectLevels) >= 1,
  },
  {
    code: "combo_master", rarity: "rare", progress: towards("maxCombo", 5),
    title: "Combo Master",
    description: "Отримати комбо ×5",
    icon: "🔥",
    isUnlocked: ({ game }) => num(game.maxCombo) >= 5,
  },
  {
    code: "speed_player", rarity: "rare",
    title: "Speed Player",
    description: `Завершити рівень швидше ніж за ${TB_SPEED_LEVEL_MS / 1000} с`,
    icon: "⏱️",
    isUnlocked: ({ game }) => num(game.fastestLevelMs) > 0 && num(game.fastestLevelMs) <= TB_SPEED_LEVEL_MS,
  },
  {
    code: "tennis_champion", rarity: "legendary", progress: towards("maxLevelsCompleted", TB_CLASSIC_LEVEL_COUNT),
    title: "Tennis Champion",
    description: `Пройти всі ${TB_CLASSIC_LEVEL_COUNT} рівнів за одну гру`,
    icon: "🏆",
    isUnlocked: ({ game }) => num(game.levelsCompleted) >= TB_CLASSIC_LEVEL_COUNT,
  },
  {
    code: "unstoppable", rarity: "epic", progress: towards("bestEndlessScore", TB_UNSTOPPABLE_SCORE),
    title: "Unstoppable",
    description: "Набрати 100 000 очок в Endless",
    icon: "🚀",
    isUnlocked: ({ game }) => game.mode === "endless" && game.score >= TB_UNSTOPPABLE_SCORE,
  },
];
