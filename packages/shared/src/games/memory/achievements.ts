import { num, towards, type AchievementDefinition } from "../achievements.js";
import { MEMORY_LEVELS } from "./engine.js";

const won = (game: Record<string, unknown>) => game.won === true;
const noHints = (game: Record<string, unknown>) => num(game.hintsUsed) === 0;

export const MEMORY_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    code: "first_pair", rarity: "common",
    title: "First Pair",
    description: "Знайти першу пару",
    icon: "🃏",
    isUnlocked: ({ game, totals }) => num(game.matches) >= 1 || num(totals.pairsFound) >= 1,
  },
  {
    code: "first_victory", rarity: "common",
    title: "First Victory",
    description: "Перша перемога",
    icon: "🎉",
    isUnlocked: ({ game, totals }) => won(game) || num(totals.wins) >= 1,
  },
  {
    code: "sharp_memory", rarity: "common",
    title: "Sharp Memory",
    description: "Завершити рівень Beginner без підказок",
    icon: "🧠",
    isUnlocked: ({ game }) => won(game) && num(game.difficulty) === 1 && noHints(game),
  },
  {
    code: "quick_mind", rarity: "rare",
    title: "Quick Mind",
    description: "Завершити рівень менш ніж за 60 секунд",
    icon: "⏱️",
    isUnlocked: ({ game }) => won(game) && num(game.durationMs) < 60_000,
  },
  {
    code: "perfect_memory", rarity: "rare",
    title: "Perfect Memory",
    description: "Завершити гру без жодної помилки",
    icon: "💎",
    isUnlocked: ({ game }) => won(game) && num(game.misses) === 0,
  },
  {
    code: "combo_master", rarity: "rare", progress: towards("maxCombo", 5),
    title: "Combo Master",
    description: "Отримати Combo ×5",
    icon: "🔥",
    isUnlocked: ({ game }) => num(game.maxCombo) >= 5,
  },
  {
    code: "expert_player", rarity: "epic",
    title: "Expert Player",
    description: "Перемогти на рівні Expert",
    icon: "🔴",
    isUnlocked: ({ game }) => won(game) && num(game.difficulty) === MEMORY_LEVELS.length,
  },
  {
    code: "memory_champion", rarity: "legendary", progress: towards("wins", 50),
    title: "Memory Champion",
    description: "50 перемог (сумарно)",
    icon: "🏆",
    isUnlocked: ({ totals }) => num(totals.wins) >= 50,
  },
  {
    code: "no_help_needed", rarity: "rare", progress: towards("winsNoHints", 10),
    title: "No Help Needed",
    description: "Завершити 10 партій без підказок",
    icon: "🙅",
    isUnlocked: ({ totals }) => num(totals.winsNoHints) >= 10,
  },
  {
    code: "speed_memory", rarity: "epic", progress: towards("levelsWon", MEMORY_LEVELS.length),
    title: "Speed Memory",
    description: "Встановити рекорд часу на кожному з п'яти рівнів",
    icon: "⚡",
    isUnlocked: ({ totals }) => num(totals.levelsWon) >= MEMORY_LEVELS.length,
  },
];
