import { num, towards, type AchievementDefinition } from "../achievements.js";
import { SPACE_WEAPONS } from "./config.js";

/** Number of set bits — weapons used, from the `weaponsMask` bit set. */
export const spaceWeaponCount = (mask: number): number => {
  let n = 0;
  for (let m = Math.trunc(mask) >>> 0; m; m &= m - 1) n++;
  return n;
};

export const SPACE_SHOOTER_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    code: "first_kill", rarity: "common",
    title: "First Kill",
    description: "Знищити першого ворога",
    icon: "🎯",
    isUnlocked: ({ game, totals }) => num(game.enemiesDestroyed) >= 1 || num(totals.enemiesDestroyed) >= 1,
  },
  {
    code: "asteroid_hunter", rarity: "rare", progress: towards("asteroidsDestroyed", 100),
    title: "Asteroid Hunter",
    description: "Знищити 100 астероїдів (сумарно)",
    icon: "☄️",
    isUnlocked: ({ totals }) => num(totals.asteroidsDestroyed) >= 100,
  },
  {
    code: "alien_hunter", rarity: "rare", progress: towards("aliensDestroyed", 100),
    title: "Alien Hunter",
    description: "Знищити 100 прибульців (сумарно)",
    icon: "👾",
    isUnlocked: ({ totals }) => num(totals.aliensDestroyed) >= 100,
  },
  {
    code: "boss_slayer", rarity: "rare",
    title: "Boss Slayer",
    description: "Перемогти першого боса",
    icon: "⚔️",
    isUnlocked: ({ game, totals }) => num(game.bossesDefeated) >= 1 || num(totals.bossesDefeated) >= 1,
  },
  {
    code: "boss_destroyer", rarity: "epic", progress: towards("bossesDefeated", 10),
    title: "Boss Destroyer",
    description: "Перемогти 10 босів (сумарно)",
    icon: "💀",
    isUnlocked: ({ totals }) => num(totals.bossesDefeated) >= 10,
  },
  {
    code: "survival_expert", rarity: "rare", progress: towards("maxWave", 10),
    title: "Survival Expert",
    description: "Досягти 10 хвилі",
    icon: "🛡️",
    isUnlocked: ({ game }) => num(game.maxWave) >= 10,
  },
  {
    code: "space_legend", rarity: "legendary", progress: towards("maxWave", 25),
    title: "Space Legend",
    description: "Досягти 25 хвилі",
    icon: "🌌",
    isUnlocked: ({ game }) => num(game.maxWave) >= 25,
  },
  {
    code: "perfect_pilot", rarity: "epic", progress: towards("maxPerfectWaves", 5),
    title: "Perfect Pilot",
    description: "Завершити 5 хвиль без пошкоджень за одну гру",
    icon: "✨",
    isUnlocked: ({ game }) => num(game.perfectWaves) >= 5,
  },
  {
    code: "weapon_master", rarity: "epic",
    progress: (totals) => ({ current: Math.min(spaceWeaponCount(num(totals.weaponsMask)), SPACE_WEAPONS.length), target: SPACE_WEAPONS.length }),
    title: "Weapon Master",
    description: "Використати всі 7 видів зброї",
    icon: "🔫",
    isUnlocked: ({ totals }) => spaceWeaponCount(num(totals.weaponsMask)) >= SPACE_WEAPONS.length,
  },
  {
    code: "combo_master", rarity: "rare", progress: towards("maxCombo", 5),
    title: "Combo Master",
    description: "Отримати Combo ×5",
    icon: "🔥",
    isUnlocked: ({ game }) => num(game.maxCombo) >= 5,
  },
  {
    code: "galactic_hero", rarity: "legendary", progress: towards("bestScore", 50_000),
    title: "Galactic Hero",
    description: "Набрати 50 000 очок за одну гру",
    icon: "🏆",
    isUnlocked: ({ game }) => game.score >= 50_000,
  },
];
