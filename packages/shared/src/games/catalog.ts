import type { GameCode } from "../schemas/games.js";
import type { AchievementDefinition } from "./achievements.js";
import { SNAKE_ACHIEVEMENTS } from "./snake/achievements.js";
import { CUBE_LINES_ACHIEVEMENTS } from "./cube-lines/achievements.js";
import { MINESWEEPER_ACHIEVEMENTS } from "./minesweeper/achievements.js";
import { G2048_ACHIEVEMENTS } from "./g2048/achievements.js";
import { MEMORY_ACHIEVEMENTS } from "./memory/achievements.js";
import { SPACE_SHOOTER_ACHIEVEMENTS } from "./space-shooter/achievements.js";
import { TENNIS_BREAKOUT_ACHIEVEMENTS } from "./tennis-breakout/achievements.js";
import { DOT_HUNTER_ACHIEVEMENTS } from "./dot-hunter/achievements.js";
import { SUDOKU_ACHIEVEMENTS } from "./sudoku/achievements.js";
import { SIMON_SAYS_ACHIEVEMENTS } from "./simon-says/achievements.js";
import { PINBALL_ACHIEVEMENTS } from "./pinball/achievements.js";
import { TOWER_DEFENSE_ACHIEVEMENTS } from "./tower-defense/achievements.js";

/** Achievements per game — one shared system; a game without achievements has an empty list. */
export const GAME_ACHIEVEMENTS: Record<GameCode, readonly AchievementDefinition[]> = {
  "cube-lines": CUBE_LINES_ACHIEVEMENTS,
  snake: SNAKE_ACHIEVEMENTS,
  minesweeper: MINESWEEPER_ACHIEVEMENTS,
  "2048": G2048_ACHIEVEMENTS,
  memory: MEMORY_ACHIEVEMENTS,
  "space-shooter": SPACE_SHOOTER_ACHIEVEMENTS,
  "tennis-breakout": TENNIS_BREAKOUT_ACHIEVEMENTS,
  "dot-hunter": DOT_HUNTER_ACHIEVEMENTS,
  sudoku: SUDOKU_ACHIEVEMENTS,
  "simon-says": SIMON_SAYS_ACHIEVEMENTS,
  pinball: PINBALL_ACHIEVEMENTS,
  "tower-defense": TOWER_DEFENSE_ACHIEVEMENTS,
};
