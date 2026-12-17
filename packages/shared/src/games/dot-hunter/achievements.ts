import { num, towards, type AchievementDefinition } from "../achievements.js";
import { DH_LEVEL_COUNT } from "./levels.js";

/**
 * DotHunter achievements. Conditions read the verified result (`game`) and the player's lifetime
 * totals (`totals`, the game's `extraStats`) — the server evaluates them after storing a result.
 */
export const DOT_HUNTER_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    code: "first_bite", rarity: "common",
    title: "First Bite",
    description: "Зібрати першу точку",
    icon: "🟡",
    isUnlocked: ({ game }) => num(game.dotsCollected) >= 1,
  },
  {
    code: "dot_collector", rarity: "common", progress: towards("dotsCollected", 100),
    title: "Dot Collector",
    description: "Зібрати 100 точок (сумарно)",
    icon: "⚪",
    isUnlocked: ({ totals }) => num(totals.dotsCollected) >= 100,
  },
  {
    code: "dot_master", rarity: "rare", progress: towards("dotsCollected", 1000),
    title: "Dot Master",
    description: "Зібрати 1000 точок (сумарно)",
    icon: "💠",
    isUnlocked: ({ totals }) => num(totals.dotsCollected) >= 1000,
  },
  {
    code: "ghost_hunter", rarity: "common", progress: towards("ghostsEaten", 10),
    title: "Ghost Hunter",
    description: "З'їсти 10 привидів (сумарно)",
    icon: "👻",
    isUnlocked: ({ totals }) => num(totals.ghostsEaten) >= 10,
  },
  {
    code: "ghost_destroyer", rarity: "epic", progress: towards("ghostsEaten", 100),
    title: "Ghost Destroyer",
    description: "З'їсти 100 привидів (сумарно)",
    icon: "💀",
    isUnlocked: ({ totals }) => num(totals.ghostsEaten) >= 100,
  },
  {
    code: "combo_master", rarity: "rare", progress: towards("maxGhostCombo", 4),
    title: "Combo Master",
    description: "З'їсти чотирьох привидів за одну енергетичну точку",
    icon: "🔥",
    isUnlocked: ({ game }) => num(game.maxGhostCombo) >= 4,
  },
  {
    code: "survivor", rarity: "common",
    title: "Survivor",
    description: "Пройти рівень без втрати життя",
    icon: "🛡️",
    isUnlocked: ({ game }) => num(game.perfectLevels) >= 1,
  },
  {
    code: "maze_runner", rarity: "rare", progress: towards("maxLevelsCompleted", 5),
    title: "Maze Runner",
    description: "Пройти п'ять рівнів за одну гру",
    icon: "🏃",
    isUnlocked: ({ game }) => num(game.levelsCompleted) >= 5,
  },
  {
    code: "maze_champion", rarity: "legendary", progress: towards("maxLevelsCompleted", DH_LEVEL_COUNT),
    title: "Maze Champion",
    description: `Пройти ${DH_LEVEL_COUNT} рівнів за одну гру`,
    icon: "🏆",
    isUnlocked: ({ game }) => num(game.levelsCompleted) >= DH_LEVEL_COUNT,
  },
  {
    code: "perfect_collector", rarity: "epic",
    title: "Perfect Collector",
    description: "Пройти рівень, зібравши всі точки та всі бонусні предмети",
    icon: "🍒",
    isUnlocked: ({ game }) => num(game.perfectCollections) >= 1,
  },
];
