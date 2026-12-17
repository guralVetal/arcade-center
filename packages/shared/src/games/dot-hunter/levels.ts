/**
 * Level table: ten hand-tuned levels on four mazes, then an endless continuation that keeps
 * cycling the mazes while the ghosts get faster. Speeds are percent of `DH_SPEED_100`; the
 * difficulty then scales ghost speed and frightened time (`config.ts`).
 */
import { DH_BONUS_INFO, type DhBonusKind } from "./config.js";
import { DH_MAZE_IDS, type DhMazeId } from "./mazes.js";

export interface DhLevelDef {
  level: number;
  maze: DhMazeId;
  /** DotHunter speed, percent. */
  pacSpeed: number;
  /** Ghost speed, percent (before the difficulty multiplier). */
  ghostSpeed: number;
  /** Frightened mode length, ms (before the difficulty multiplier). */
  frightenedMs: number;
  /** Power pellets kept on the board (2 = only the bottom pair; the others become dots). */
  powerPellets: 2 | 4;
  bonus: DhBonusKind;
  /** A bonus item appears when this share of the level's dots has been eaten… */
  bonusAtDots: readonly number[];
  /** …or, for the first one, after this long in the level (whichever comes first). */
  bonusAtMs: number;
}

export const DH_LEVEL_COUNT = 10;

const L = (
  level: number, maze: DhMazeId, pacSpeed: number, ghostSpeed: number, frightenedMs: number,
  powerPellets: 2 | 4, bonus: DhBonusKind, bonusAtDots: readonly number[], bonusAtMs: number,
): DhLevelDef => ({ level, maze, pacSpeed, ghostSpeed, frightenedMs, powerPellets, bonus, bonusAtDots, bonusAtMs });

const TWO = [0.3, 0.7] as const;
const THREE = [0.25, 0.5, 0.75] as const;

export const DH_LEVELS: readonly DhLevelDef[] = [
  L(1, "circuit", 100, 85, 8000, 4, "cherry", TWO, 40_000),
  L(2, "crossroads", 100, 90, 7000, 4, "strawberry", TWO, 40_000),
  L(3, "labyrinth", 105, 95, 6000, 4, "orange", TWO, 35_000),
  L(4, "fortress", 105, 100, 5000, 4, "apple", TWO, 35_000),
  L(5, "circuit", 110, 105, 4000, 4, "melon", THREE, 30_000),
  L(6, "crossroads", 110, 110, 3000, 4, "star", THREE, 30_000),
  L(7, "labyrinth", 115, 115, 2500, 4, "bell", THREE, 30_000),
  L(8, "fortress", 115, 120, 2000, 2, "bell", THREE, 25_000),
  L(9, "circuit", 120, 125, 1500, 2, "key", THREE, 25_000),
  L(10, "crossroads", 120, 130, 1000, 2, "key", THREE, 25_000),
];

/** Level `n` (1-based). Past level 10 the mazes keep cycling and ghosts gain 2 % per level (max 140 %). */
export function dhLevel(n: number): DhLevelDef {
  if (n <= DH_LEVEL_COUNT) return DH_LEVELS[Math.max(1, n) - 1]!;
  const extra = n - DH_LEVEL_COUNT;
  return L(
    n, DH_MAZE_IDS[(n - 1) % DH_MAZE_IDS.length]!, 120, Math.min(140, 130 + extra * 2), 1000, 2, "key", THREE, 25_000,
  );
}

/** Points of the level's bonus item. */
export const dhBonusPoints = (def: DhLevelDef): number => DH_BONUS_INFO[def.bonus].points;
