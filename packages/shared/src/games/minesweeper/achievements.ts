import { num, towards, type AchievementDefinition } from "../achievements.js";

const won = (game: Record<string, unknown>) => game.won === true;
const at = (game: Record<string, unknown>, level: number) => won(game) && num(game.difficulty) === level;

export const MINESWEEPER_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    code: "first_win", rarity: "common",
    title: "First Win",
    description: "Перша перемога",
    icon: "🎉",
    isUnlocked: ({ game, totals }) => won(game) || num(totals.wins) >= 1,
  },
  {
    code: "beginner_master", rarity: "common",
    title: "Beginner Master",
    description: "Перемога на першому рівні (Beginner)",
    icon: "🟢",
    isUnlocked: ({ game }) => at(game, 1),
  },
  {
    code: "intermediate", rarity: "rare",
    title: "Intermediate",
    description: "Перемога на третьому рівні (Medium)",
    icon: "🟡",
    isUnlocked: ({ game }) => at(game, 3),
  },
  {
    code: "expert", rarity: "epic",
    title: "Expert",
    description: "Перемога на п'ятому рівні (Expert)",
    icon: "🔴",
    isUnlocked: ({ game }) => at(game, 5),
  },
  {
    code: "speed_demon", rarity: "rare",
    title: "Speed Demon",
    description: "Перемога на першому рівні менш ніж за 60 секунд",
    icon: "⏱️",
    isUnlocked: ({ game }) => at(game, 1) && num(game.durationMs) < 60_000,
  },
  {
    code: "flag_master", rarity: "rare",
    title: "Flag Master",
    description: "Перемога з прапорцями на всіх мінах і без жодного зайвого",
    icon: "🚩",
    isUnlocked: ({ game }) =>
      won(game) && num(game.correctFlags) === num(game.mines) && num(game.wrongFlags) === 0,
  },
  {
    code: "perfect_game", rarity: "rare",
    title: "Perfect Game",
    description: "Перемога без жодного хибного прапорця за всю партію",
    icon: "💎",
    isUnlocked: ({ game }) => won(game) && num(game.flagMistakes) === 0,
  },
  {
    code: "minesweeper_master", rarity: "legendary", progress: towards("wins", 50),
    title: "Minesweeper Master",
    description: "50 перемог (сумарно)",
    icon: "🏆",
    isUnlocked: ({ totals }) => num(totals.wins) >= 50,
  },
  {
    code: "lightning", rarity: "legendary",
    title: "Lightning",
    description: "Перемога на п'ятому рівні менш ніж за 300 секунд",
    icon: "⚡",
    isUnlocked: ({ game }) => at(game, 5) && num(game.durationMs) < 300_000,
  },
];
