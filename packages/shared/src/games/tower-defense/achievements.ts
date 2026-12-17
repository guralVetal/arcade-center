import { num, towards, type AchievementDefinition } from "../achievements.js";

/** Thresholds of the Tower Defense medals, in one place so they can be tuned. */
export const TD_ACHIEVEMENT_RULES = {
  firstBlood: 100,
  towerBuilder: 10,
  engineer: 25,
  bossSlayer: 10,
  perfectDefense: 10,
  survivor: 20,
  defender: 30,
  endlessGuardian: 50,
} as const;

const R = TD_ACHIEVEMENT_RULES;

/**
 * Conditions read only the server-verified result (`game`: recomputed from the replay) and the
 * player's lifetime totals (SQL over stored results). Each medal is stored once per player
 * (unique index), so re-submitting can never award it — or its XP — twice.
 */
export const TOWER_DEFENSE_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    code: "first_defense", rarity: "common",
    title: "First Defense", description: "Пройти першу хвилю",
    icon: "🛡️",
    isUnlocked: ({ game }) => num(game.wavesCompleted) >= 1,
  },
  {
    code: "first_blood", rarity: "common", progress: towards("enemiesKilled", R.firstBlood),
    title: "First Blood", description: `Знищити ${R.firstBlood} ворогів`,
    icon: "🗡️",
    isUnlocked: ({ totals }) => num(totals.enemiesKilled) >= R.firstBlood,
  },
  {
    code: "tower_builder", rarity: "common", progress: towards("towersBuilt", R.towerBuilder),
    title: "Tower Builder", description: `Побудувати ${R.towerBuilder} веж`,
    icon: "🏗️",
    isUnlocked: ({ totals }) => num(totals.towersBuilt) >= R.towerBuilder,
  },
  {
    code: "engineer", rarity: "rare", progress: towards("towersUpgraded", R.engineer),
    title: "Engineer", description: `Покращити вежі ${R.engineer} разів`,
    icon: "🔧",
    isUnlocked: ({ totals }) => num(totals.towersUpgraded) >= R.engineer,
  },
  {
    code: "boss_hunter", rarity: "rare",
    title: "Boss Hunter", description: "Знищити першого боса",
    icon: "👹",
    isUnlocked: ({ game, totals }) => num(game.bossesKilled) >= 1 || num(totals.bossesKilled) >= 1,
  },
  {
    code: "boss_slayer", rarity: "epic", progress: towards("bossesKilled", R.bossSlayer),
    title: "Boss Slayer", description: `Знищити ${R.bossSlayer} босів`,
    icon: "⚔️",
    isUnlocked: ({ totals }) => num(totals.bossesKilled) >= R.bossSlayer,
  },
  {
    code: "perfect_defense", rarity: "rare", progress: towards("maxPerfectStreak", R.perfectDefense),
    title: "Perfect Defense", description: `Пройти ${R.perfectDefense} хвиль поспіль без втрати життів бази`,
    icon: "💎",
    isUnlocked: ({ game }) => num(game.maxPerfectStreak) >= R.perfectDefense,
  },
  {
    code: "survivor", rarity: "rare", progress: towards("maxWave", R.survivor),
    title: "Survivor", description: `Пройти ${R.survivor} хвиль за одну гру`,
    icon: "🏰",
    isUnlocked: ({ game }) => num(game.wavesCompleted) >= R.survivor,
  },
  {
    code: "defender", rarity: "epic", progress: towards("maxWave", R.defender),
    title: "Defender", description: `Пройти ${R.defender} хвиль за одну гру`,
    icon: "🏆",
    isUnlocked: ({ game }) => num(game.wavesCompleted) >= R.defender,
  },
  {
    code: "master_strategist", rarity: "legendary",
    title: "Master Strategist", description: "Перемогти в Classic на складності Hard",
    icon: "🧠",
    isUnlocked: ({ game }) => game.victory === true && game.mode === "classic" && game.difficultyCode === "hard",
  },
  {
    code: "endless_guardian", rarity: "legendary", progress: towards("maxEndlessWave", R.endlessGuardian),
    title: "Endless Guardian", description: `Пройти ${R.endlessGuardian} хвиль в Endless`,
    icon: "♾️",
    isUnlocked: ({ game }) => game.mode === "endless" && num(game.wavesCompleted) >= R.endlessGuardian,
  },
  {
    code: "challenger", rarity: "epic",
    title: "Challenger", description: "Виконати будь-яке випробування Challenge Mode",
    icon: "🎖️",
    isUnlocked: ({ game }) => game.challengeCompleted === true,
  },
];
