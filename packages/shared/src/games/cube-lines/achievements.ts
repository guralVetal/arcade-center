import { num, towards, type AchievementDefinition } from "../achievements.js";

/** Score in one game that earns "CubeLines Master". */
export const CUBE_LINES_MASTER_SCORE = 10_000;

export const CUBE_LINES_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    code: "first_line",
    title: "First Line",
    description: "Очистити першу лінію",
    icon: "➖",
    rarity: "common",
    isUnlocked: ({ game }) => num(game.linesCleared) >= 1,
  },
  {
    code: "quad_clear",
    title: "Quad!",
    description: "Очистити 4 лінії одним ходом",
    icon: "🧱",
    rarity: "rare",
    isUnlocked: ({ game }) => num(game.quads) >= 1,
  },
  {
    code: "line_master",
    title: "Line Master",
    description: "Очистити 100 ліній (сумарно)",
    icon: "📚",
    rarity: "rare",
    isUnlocked: ({ totals }) => num(totals.totalLines) >= 100,
    progress: towards("totalLines", 100),
  },
  {
    code: "cube_lines_master",
    title: "CubeLines Master",
    description: `Набрати ${CUBE_LINES_MASTER_SCORE.toLocaleString("uk-UA")} очок за одну гру`,
    icon: "🏆",
    rarity: "epic",
    isUnlocked: ({ game }) => game.score >= CUBE_LINES_MASTER_SCORE,
    progress: towards("bestScore", CUBE_LINES_MASTER_SCORE),
  },
  {
    code: "cube_lines_marathon",
    title: "Marathon",
    description: "Зіграти 50 партій у CubeLines",
    icon: "🏃",
    rarity: "rare",
    isUnlocked: ({ totals }) => num(totals.gamesPlayed) >= 50,
    progress: towards("gamesPlayed", 50),
  },
];
