import { num, towards, type AchievementDefinition } from "../achievements.js";
import { SIMON_SCORING } from "./config.js";

/** Thresholds of the Simon Says medals, in one place so they can be tuned. */
export const SIMON_ACHIEVEMENT_RULES = {
  starterRounds: 5,
  masterRounds: 10,
  expertRounds: 20,
  unstoppableRounds: 25,
  /** Rounds in a row without a mistake. */
  perfectStreak: 10,
  /** Combo multiplier to reach (×5 = 20 rounds in a row). */
  comboMultiplier: 5,
  /** Average reaction at or below this, in a game with at least `speedMinRounds` rounds. */
  speedReactionMs: 450,
  speedMinRounds: 8,
  classicScore: 25_000,
  timeAttackScore: 8_000,
  sixButtons: 6,
} as const;

const R = SIMON_ACHIEVEMENT_RULES;
/** Rounds in a row needed for the combo multiplier of "Combo Master". */
const COMBO_STREAK = SIMON_SCORING.comboTiers.find((t) => t.multiplier >= R.comboMultiplier)?.rounds ?? 20;
const rounds = (game: Record<string, unknown>) => num(game.roundsCompleted);

/**
 * Conditions read the verified result (`game`, recomputed by the server from the replay) and the
 * player's lifetime totals — nothing here trusts the client.
 */
export const SIMON_SAYS_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    code: "first_sequence", rarity: "common",
    title: "First Sequence",
    description: "Успішно повторити першу послідовність",
    icon: "🎵",
    isUnlocked: ({ game, totals }) => rounds(game) >= 1 || num(totals.roundsCompleted) >= 1,
  },
  {
    code: "memory_starter", rarity: "common", progress: towards("maxRounds", R.starterRounds),
    title: "Memory Starter",
    description: `Пройти ${R.starterRounds} раундів за одну гру`,
    icon: "🧩",
    isUnlocked: ({ game }) => rounds(game) >= R.starterRounds,
  },
  {
    code: "memory_master", rarity: "rare", progress: towards("maxRounds", R.masterRounds),
    title: "Memory Master",
    description: `Пройти ${R.masterRounds} раундів за одну гру`,
    icon: "🧠",
    isUnlocked: ({ game }) => rounds(game) >= R.masterRounds,
  },
  {
    code: "memory_expert", rarity: "epic", progress: towards("maxRounds", R.expertRounds),
    title: "Memory Expert",
    description: `Пройти ${R.expertRounds} раундів за одну гру`,
    icon: "🎓",
    isUnlocked: ({ game }) => rounds(game) >= R.expertRounds,
  },
  {
    code: "perfect_memory", rarity: "rare", progress: towards("maxCombo", R.perfectStreak),
    title: "Perfect Memory",
    description: `Пройти ${R.perfectStreak} раундів поспіль без жодної помилки`,
    icon: "💎",
    isUnlocked: ({ game }) => num(game.maxCombo) >= R.perfectStreak,
  },
  {
    code: "combo_master", rarity: "epic", progress: towards("maxCombo", COMBO_STREAK),
    title: "Combo Master",
    description: `Отримати комбо ×${R.comboMultiplier} (${COMBO_STREAK} раундів поспіль)`,
    icon: "🔥",
    isUnlocked: ({ game }) => num(game.maxCombo) >= COMBO_STREAK,
  },
  {
    code: "speed_demon", rarity: "rare",
    title: "Speed Demon",
    description: `Середня реакція до ${R.speedReactionMs} мс у грі з ${R.speedMinRounds}+ раундами`,
    icon: "⚡",
    isUnlocked: ({ game }) =>
      rounds(game) >= R.speedMinRounds && num(game.avgReactionMs) > 0 && num(game.avgReactionMs) <= R.speedReactionMs,
  },
  {
    code: "unstoppable", rarity: "legendary", progress: towards("maxRounds", R.unstoppableRounds),
    title: "Unstoppable",
    description: `Пройти ${R.unstoppableRounds} раундів за одну гру`,
    icon: "🚀",
    isUnlocked: ({ game }) => rounds(game) >= R.unstoppableRounds,
  },
  {
    code: "simon_champion", rarity: "epic", progress: towards("bestClassicScore", R.classicScore),
    title: "Simon Champion",
    description: `Набрати ${R.classicScore.toLocaleString("uk-UA")} очок у Classic Mode`,
    icon: "🏆",
    isUnlocked: ({ game }) => game.mode === "classic" && num(game.score) >= R.classicScore,
  },
  {
    code: "time_attack_hero", rarity: "rare", progress: towards("bestTimeAttackScore", R.timeAttackScore),
    title: "Time Attack Hero",
    description: `Набрати ${R.timeAttackScore.toLocaleString("uk-UA")} очок у Time Attack`,
    icon: "⏱️",
    isUnlocked: ({ game }) => game.mode === "timeAttack" && num(game.score) >= R.timeAttackScore,
  },
  {
    code: "six_colors", rarity: "rare",
    title: "Six Colors",
    description: "Успішно пройти раунд у режимі із шістьма кнопками",
    icon: "🌈",
    isUnlocked: ({ game }) => num(game.buttons) >= R.sixButtons && rounds(game) >= 1,
  },
];
