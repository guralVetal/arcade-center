import { num, towards, type AchievementDefinition } from "../achievements.js";
import { sudokuLevel } from "./config.js";

const won = (game: Record<string, unknown>) => game.won === true;
const wonLevel = (level: number) => ({ game }: { game: Record<string, unknown> }) => won(game) && num(game.difficulty) === level;

/**
 * Sudoku achievements — evaluated by the server after a verified ranked result (Practice is
 * never stored, so it can't unlock anything). Each one is unlocked at most once.
 */
export const SUDOKU_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  { code: "first_puzzle", rarity: "common", title: "First Puzzle", description: "Розв'язати першу головоломку", icon: "🧩", isUnlocked: ({ game }) => won(game) },
  { code: "sudoku_beginner", rarity: "common", title: "Sudoku Beginner", description: "Пройти рівень Beginner", icon: "🌱", isUnlocked: wonLevel(1) },
  { code: "sudoku_easy", rarity: "common", title: "Sudoku Easy", description: "Пройти рівень Easy", icon: "🍀", isUnlocked: wonLevel(2) },
  { code: "sudoku_master", rarity: "rare", title: "Sudoku Master", description: "Пройти рівень Medium", icon: "🎓", isUnlocked: wonLevel(3) },
  { code: "sudoku_expert", rarity: "epic", title: "Sudoku Expert", description: "Пройти рівень Hard", icon: "🧠", isUnlocked: wonLevel(4) },
  { code: "sudoku_grandmaster", rarity: "legendary", title: "Sudoku Grandmaster", description: "Пройти рівень Expert", icon: "👑", isUnlocked: wonLevel(5) },
  {
    code: "perfect_solution", rarity: "rare", title: "Perfect Solution", description: "Розв'язати головоломку без жодної помилки", icon: "💎",
    isUnlocked: ({ game }) => won(game) && num(game.mistakes) === 0,
  },
  {
    code: "no_hints", rarity: "rare", title: "No Hints", description: "Розв'язати головоломку без підказок", icon: "🙈",
    isUnlocked: ({ game }) => won(game) && num(game.hintsUsed) === 0,
  },
  {
    code: "speed_solver", rarity: "epic", title: "Speed Solver",
    description: "Розв'язати швидше за норматив рівня (Beginner 4 хв · Easy 6 · Medium 9 · Hard 15 · Expert 25)", icon: "⚡",
    isUnlocked: ({ game }) => won(game) && num(game.durationMs) > 0 && num(game.durationMs) <= sudokuLevel(num(game.difficulty)).speedSeconds * 1000,
  },
  {
    code: "daily_player", rarity: "rare", progress: towards("dailyWins", 7), title: "Daily Player", description: "Розв'язати 7 щоденних головоломок", icon: "📅",
    isUnlocked: ({ totals }) => num(totals.dailyWins) >= 7,
  },
  {
    code: "daily_champion", rarity: "epic", progress: towards("dailyWins", 30), title: "Daily Champion", description: "Розв'язати 30 щоденних головоломок", icon: "🗓️",
    isUnlocked: ({ totals }) => num(totals.dailyWins) >= 30,
  },
  {
    code: "unstoppable", rarity: "epic", progress: towards("currentStreak", 10), title: "Unstoppable", description: "Розв'язати 10 головоломок поспіль без поразок", icon: "🔥",
    isUnlocked: ({ totals }) => num(totals.currentStreak) >= 10,
  },
  {
    code: "sudoku_legend", rarity: "legendary", progress: towards("wins", 100), title: "Sudoku Legend", description: "Розв'язати 100 головоломок", icon: "🏛️",
    isUnlocked: ({ totals }) => num(totals.wins) >= 100,
  },
];
