/**
 * Arcade Center level curve. Going from level L to L+1 costs `100 × L` XP, so the total XP
 * needed to reach level L is `100 × L × (L − 1) / 2`:
 *
 *   L:   1    2    3    4     5     6    …  10
 *   XP:  0  100  300  600  1000  1500   … 4500
 */
export const XP_PER_LEVEL_STEP = 100;
export const MIN_PLAYER_LEVEL = 1;

/** Total XP required to reach `level`. */
export const xpForLevel = (level: number): number => {
  const l = Math.max(MIN_PLAYER_LEVEL, Math.floor(level));
  return (XP_PER_LEVEL_STEP * l * (l - 1)) / 2;
};

/** XP needed to go from `level` to `level + 1`. */
export const xpToNextLevel = (level: number): number => XP_PER_LEVEL_STEP * Math.max(MIN_PLAYER_LEVEL, Math.floor(level));

/** The level a player with `totalXp` XP has reached. */
export const levelForXp = (totalXp: number): number => {
  const xp = Math.max(0, Math.floor(Number.isFinite(totalXp) ? totalXp : 0));
  // Inverse of xpForLevel, then corrected for floating-point rounding at the boundaries.
  let level = Math.max(MIN_PLAYER_LEVEL, Math.floor((1 + Math.sqrt(1 + (8 * xp) / XP_PER_LEVEL_STEP)) / 2));
  while (xpForLevel(level + 1) <= xp) level += 1;
  while (level > MIN_PLAYER_LEVEL && xpForLevel(level) > xp) level -= 1;
  return level;
};

export interface LevelProgress {
  level: number;
  totalXp: number;
  /** Total XP at which the current level started. */
  currentLevelXp: number;
  /** Total XP at which the next level starts. */
  nextLevelXp: number;
  /** XP earned inside the current level. */
  xpIntoLevel: number;
  /** XP the current level spans (`100 × level`). */
  xpForNextLevel: number;
  /** XP still missing to the next level. */
  xpRemaining: number;
  /** Progress inside the current level, 0–100 with one decimal. */
  percent: number;
}

export const levelProgress = (totalXp: number): LevelProgress => {
  const xp = Math.max(0, Math.floor(totalXp));
  const level = levelForXp(xp);
  const currentLevelXp = xpForLevel(level);
  const nextLevelXp = xpForLevel(level + 1);
  const span = nextLevelXp - currentLevelXp;
  const into = xp - currentLevelXp;
  return {
    level,
    totalXp: xp,
    currentLevelXp,
    nextLevelXp,
    xpIntoLevel: into,
    xpForNextLevel: span,
    xpRemaining: nextLevelXp - xp,
    percent: Math.floor((into / span) * 1000) / 10,
  };
};
