import { num, towards, type AchievementDefinition } from "../achievements.js";
import { SNAKE_MAX_LEVEL } from "./engine.js";

export const SNAKE_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    code: "first_apple", rarity: "common",
    title: "First Apple",
    description: "З'їсти перший фрукт",
    icon: "🍎",
    isUnlocked: ({ game }) => num(game.foodEaten) + num(game.bonusEaten) >= 1,
  },
  {
    code: "hungry_snake", rarity: "rare",
    title: "Hungry Snake",
    description: "З'їсти 50 фруктів за одну гру",
    icon: "🍽️",
    isUnlocked: ({ game }) => num(game.foodEaten) + num(game.bonusEaten) >= 50,
  },
  {
    code: "long_snake", rarity: "rare", progress: towards("maxLength", 20),
    title: "Long Snake",
    description: "Досягти довжини 20 сегментів",
    icon: "📏",
    isUnlocked: ({ game }) => num(game.maxLength) >= 20,
  },
  {
    code: "giant_snake", rarity: "epic", progress: towards("maxLength", 50),
    title: "Giant Snake",
    description: "Досягти довжини 50 сегментів",
    icon: "🐍",
    isUnlocked: ({ game }) => num(game.maxLength) >= 50,
  },
  {
    code: "speed_master", rarity: "rare", progress: towards("maxLevel", SNAKE_MAX_LEVEL),
    title: "Speed Master",
    description: "Досягти п'ятого рівня",
    icon: "⚡",
    isUnlocked: ({ game }) => game.level >= SNAKE_MAX_LEVEL,
  },
  {
    code: "golden_hunter", rarity: "rare", progress: towards("bonusEaten", 10),
    title: "Golden Hunter",
    description: "Зібрати 10 бонусних фруктів (сумарно за всі ігри)",
    icon: "🌟",
    isUnlocked: ({ totals }) => num(totals.bonusEaten) >= 10,
  },
  {
    code: "snake_master", rarity: "epic", progress: towards("bestScore", 1000),
    title: "Snake Master",
    description: "Набрати 1000 очок за одну гру",
    icon: "🏆",
    isUnlocked: ({ game }) => game.score >= 1000,
  },
];
